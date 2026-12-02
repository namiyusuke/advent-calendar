/**
 * 記事の公開・更新・非公開・削除のたびに、GitHub Actions の OGP 画像生成
 * ジョブを起動する（repository_dispatch）。
 *
 * Workers 無料プランでは sandboxed プラグイン（Worker Loader）が使えないので、
 * サイトに組み込むネイティブプラグインとして作る。astro.config.mjs で登録する。
 *
 * 必要な Secret（`wrangler secret put` で設定）:
 *   GITHUB_DISPATCH_TOKEN  fine-grained PAT。対象はこのリポジトリだけ、
 *                          権限は Contents: Read and write だけにする
 *   GITHUB_REPOSITORY      "owner/repo"（Secretでなく vars でもよい）
 * どちらかが未設定なら何もしない（ローカル開発で GitHub を叩かないように）。
 *
 * 呼び出しに失敗しても保存は止めない。取りこぼしは30分ごとの定期実行で拾う。
 */
import { env } from "cloudflare:workers";
import { definePlugin } from "emdash";

const TARGET_COLLECTION = "posts";
const EVENT_TYPE = "og-images";

type Ctx = {
	http?: { fetch(url: string, init?: RequestInit): Promise<Response> };
	log: { info(msg: string, data?: unknown): void; warn(msg: string, data?: unknown): void };
};

async function dispatch(ctx: Ctx, reason: string, collection: string): Promise<void> {
	if (collection !== TARGET_COLLECTION) return;

	const vars = env as unknown as Record<string, string | undefined>;
	const token = vars.GITHUB_DISPATCH_TOKEN;
	const repo = vars.GITHUB_REPOSITORY;
	if (!token || !repo) return;
	if (!/^[\w.-]+\/[\w.-]+$/.test(repo)) {
		ctx.log.warn("[og-dispatch] GITHUB_REPOSITORY の形式が不正です（owner/repo）");
		return;
	}
	if (!ctx.http) {
		ctx.log.warn("[og-dispatch] network:request が許可されていません");
		return;
	}

	try {
		const res = await ctx.http.fetch(`https://api.github.com/repos/${repo}/dispatches`, {
			method: "POST",
			headers: {
				Accept: "application/vnd.github+json",
				Authorization: `Bearer ${token}`,
				"X-GitHub-Api-Version": "2022-11-28",
				"Content-Type": "application/json",
				"User-Agent": "emdash-og-dispatch",
			},
			body: JSON.stringify({ event_type: EVENT_TYPE, client_payload: { reason } }),
		});
		if (res.status !== 204) {
			ctx.log.warn(`[og-dispatch] GitHub が ${res.status} を返しました`);
		}
	} catch (error) {
		ctx.log.warn("[og-dispatch] GitHub の呼び出しに失敗しました", String(error));
	}
}

export function createPlugin() {
	return definePlugin({
		id: "og-dispatch",
		version: "0.1.0",
		// content:read がないとフックが登録されない（中身は読まないが必要）
		capabilities: ["content:read", "network:request"],
		allowedHosts: ["api.github.com"],
		hooks: {
			"content:afterPublish": {
				timeout: 5000,
				handler: async (event, ctx) => dispatch(ctx, "publish", event.collection),
			},
			"content:afterUnpublish": {
				timeout: 5000,
				handler: async (event, ctx) => dispatch(ctx, "unpublish", event.collection),
			},
			"content:afterDelete": {
				timeout: 5000,
				handler: async (event, ctx) => dispatch(ctx, "delete", event.collection),
			},
			// 公開中の記事を直接編集した場合（下書きを経由しない保存）
			"content:afterSave": {
				timeout: 5000,
				handler: async (event, ctx) => {
					if (event.content.status !== "published") return;
					await dispatch(ctx, "update", event.collection);
				},
			},
		},
	});
}
