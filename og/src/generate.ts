/**
 * OGP画像の生成ジョブ（GitHub Actions から実行）。
 *
 * 1. EmDash の REST API から公開中の記事を全件取得する
 * 2. 記事ごとに `v` を計算し、R2 の og/{slug}.png のメタデータと比べる
 * 3. 違う記事と、画像がまだない記事だけを描画して R2 に保存する
 * 4. 公開中の一覧にない og/*.png を削除する
 *
 * 環境変数:
 *   EMDASH_URL            サイトのURL（例: https://attcraft.com）
 *   EMDASH_API_TOKEN      EmDash の APIトークン（ec_pat_...、content:read）
 *   R2_ACCOUNT_ID         Cloudflare のアカウントID
 *   R2_ACCESS_KEY_ID      R2 の S3 互換アクセスキー
 *   R2_SECRET_ACCESS_KEY  同シークレット
 *   R2_BUCKET             バケット名（既定: my-emdash-media）
 *   OG_FORCE=true         `v` が一致していても全件作り直す
 *   OG_DRY_RUN=<dir>      R2 を読み書きせず、<dir> に PNG を書き出すだけにする
 */
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import {
	DeleteObjectsCommand,
	HeadObjectCommand,
	ListObjectsV2Command,
	PutObjectCommand,
	S3Client,
	S3ServiceException,
} from "@aws-sdk/client-s3";
import { computeOgVersion, OG_META_VERSION_KEY, ogObjectKey, type OgInput } from "../shared/og-version.ts";
import { loadOgAssets, renderOgImage } from "./render.ts";

const COLLECTION = "posts";
const PAGE_SIZE = 100; // API の上限
const MAX_PAGES = 50; // 念のための打ち切り（5,000件）

interface Post extends OgInput {
	slug: string;
	/** SEOパネルで画像が手動設定されている */
	hasManualImage: boolean;
}

// ---------------------------------------------------------------------------
// 設定

function env(name: string, fallback?: string): string {
	const value = process.env[name]?.trim() || fallback;
	if (!value) throw new Error(`環境変数 ${name} が設定されていません`);
	return value;
}

const dryRunDir = process.env.OG_DRY_RUN?.trim() || null;
const force = process.env.OG_FORCE === "true";

// ---------------------------------------------------------------------------
// EmDash から公開中の記事を取得する

interface ApiItem {
	slug: string | null;
	status: string;
	publishedAt: string | null;
	data: Record<string, unknown>;
	/** 下書きがある場合、公開中の値はこちらに入る */
	liveData?: Record<string, unknown>;
	seo?: { image: string | null } | null;
}

async function fetchPublishedPosts(): Promise<Post[]> {
	const base = env("EMDASH_URL").replace(/\/$/, "");
	const token = env("EMDASH_API_TOKEN");
	const posts: Post[] = [];
	let cursor: string | undefined;

	for (let page = 0; page < MAX_PAGES; page++) {
		const url = new URL(`${base}/_emdash/api/content/${COLLECTION}`);
		url.searchParams.set("status", "published");
		url.searchParams.set("limit", String(PAGE_SIZE));
		if (cursor) url.searchParams.set("cursor", cursor);

		const res = await fetch(url, {
			headers: { Authorization: `Bearer ${token}`, Accept: "application/json" },
		});
		if (!res.ok) {
			throw new Error(`記事一覧の取得に失敗しました: ${res.status} ${await res.text().catch(() => "")}`);
		}
		const body = (await res.json()) as {
			success?: boolean;
			data?: { items?: ApiItem[]; nextCursor?: string };
		};
		const items = body.data?.items;
		if (!body.success || !Array.isArray(items)) {
			throw new Error("記事一覧のレスポンスの形式が想定と違います");
		}

		for (const item of items) {
			if (item.status !== "published" || !item.slug) continue;
			const data = item.liveData ?? item.data;
			const title = typeof data.title === "string" ? data.title.trim() : "";
			posts.push({
				slug: item.slug,
				title,
				assignee: typeof data.assignee === "string" && data.assignee ? data.assignee : null,
				publishedAt: item.publishedAt,
				hasManualImage: Boolean(item.seo?.image),
			});
		}

		cursor = body.data?.nextCursor;
		if (!cursor) return posts;
	}
	throw new Error(`記事が多すぎます（${MAX_PAGES}ページで打ち切り）`);
}

// ---------------------------------------------------------------------------
// R2（S3互換API）

function createR2(): { client: S3Client; bucket: string } {
	const accountId = env("R2_ACCOUNT_ID");
	return {
		client: new S3Client({
			region: "auto",
			endpoint: `https://${accountId}.r2.cloudflarestorage.com`,
			credentials: {
				accessKeyId: env("R2_ACCESS_KEY_ID"),
				secretAccessKey: env("R2_SECRET_ACCESS_KEY"),
			},
		}),
		bucket: env("R2_BUCKET", "my-emdash-media"),
	};
}

/** 保存済み画像の `v`。画像がなければ null */
async function readStoredVersion(r2: ReturnType<typeof createR2>, key: string): Promise<string | null> {
	try {
		const head = await r2.client.send(new HeadObjectCommand({ Bucket: r2.bucket, Key: key }));
		return head.Metadata?.[OG_META_VERSION_KEY] ?? null;
	} catch (error) {
		if (error instanceof S3ServiceException && error.$metadata.httpStatusCode === 404) return null;
		throw error;
	}
}

async function listStoredKeys(r2: ReturnType<typeof createR2>): Promise<string[]> {
	const keys: string[] = [];
	let token: string | undefined;
	do {
		const res = await r2.client.send(
			new ListObjectsV2Command({ Bucket: r2.bucket, Prefix: "og/", ContinuationToken: token }),
		);
		for (const obj of res.Contents ?? []) if (obj.Key?.endsWith(".png")) keys.push(obj.Key);
		token = res.IsTruncated ? res.NextContinuationToken : undefined;
	} while (token);
	return keys;
}

// ---------------------------------------------------------------------------

async function main(): Promise<void> {
	const posts = await fetchPublishedPosts();
	console.log(`公開中の記事: ${posts.length}件`);

	const r2 = dryRunDir ? null : createR2();
	if (dryRunDir) await mkdir(dryRunDir, { recursive: true });
	const assets = await loadOgAssets();

	let rendered = 0;
	let skipped = 0;
	const failures: string[] = [];

	for (const post of posts) {
		const key = ogObjectKey(post.slug);
		try {
			if (post.hasManualImage) {
				console.log(`- ${post.slug}: SEOパネルで画像が設定済みのため生成しない`);
				skipped++;
				continue;
			}
			if (!post.title) {
				console.log(`- ${post.slug}: タイトルがないため生成しない`);
				skipped++;
				continue;
			}

			const v = await computeOgVersion(post);
			if (r2 && !force && (await readStoredVersion(r2, key)) === v) {
				skipped++;
				continue;
			}

			const png = await renderOgImage(assets, post);
			if (dryRunDir) {
				await writeFile(join(dryRunDir, `${encodeURIComponent(post.slug)}.png`), png);
			} else if (r2) {
				await r2.client.send(
					new PutObjectCommand({
						Bucket: r2.bucket,
						Key: key,
						Body: png,
						ContentType: "image/png",
						Metadata: { [OG_META_VERSION_KEY]: v },
					}),
				);
			}
			rendered++;
			console.log(`✓ ${post.slug}: v=${v} (${(png.length / 1024).toFixed(0)}KB)`);
		} catch (error) {
			failures.push(post.slug);
			console.error(`✗ ${post.slug}:`, error);
		}
	}

	// 後片付け：公開中の一覧にない画像を消す（非公開・削除・slug変更）。
	// 一覧が空のときは、取得の不具合で全件消してしまわないよう何もしない。
	let deleted = 0;
	if (r2 && posts.length > 0) {
		const keep = new Set(posts.map((p) => ogObjectKey(p.slug)));
		const stale = (await listStoredKeys(r2)).filter((key) => !keep.has(key));
		for (let i = 0; i < stale.length; i += 1000) {
			const batch = stale.slice(i, i + 1000);
			await r2.client.send(
				new DeleteObjectsCommand({
					Bucket: r2.bucket,
					Delete: { Objects: batch.map((Key) => ({ Key })), Quiet: true },
				}),
			);
		}
		deleted = stale.length;
		for (const key of stale) console.log(`🗑 ${key}`);
	} else if (r2) {
		console.warn("公開中の記事が0件だったため、削除は行わない");
	}

	console.log(`生成 ${rendered}件 / 変更なし・対象外 ${skipped}件 / 削除 ${deleted}件 / 失敗 ${failures.length}件`);
	if (failures.length > 0) {
		throw new Error(`失敗した記事: ${failures.join(", ")}`);
	}
}

main().catch((error) => {
	console.error(error);
	process.exitCode = 1;
});
