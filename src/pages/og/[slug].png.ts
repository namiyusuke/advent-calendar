/**
 * 自動生成した OGP 画像の配信。
 *
 * R2 の og/{slug}.png を読んで返すだけ。画像の生成も D1 への問い合わせも
 * しないので、Workers 無料プランの CPU 10ms に収まる。
 * 画像は GitHub Actions のジョブ（og/src/generate.ts）が作る。
 *
 * 入力は slug と v だけ。任意のテキストや URL は受け取らない。
 */
import type { APIRoute } from "astro";
import { env } from "cloudflare:workers";
import { OG_META_VERSION_KEY, ogObjectKey } from "../../../og/shared/og-version";

export const prerender = false;

const FALLBACK_PATH = "/ogp.png";
const VERSION_PATTERN = /^[0-9a-f]{8}$/;

export const GET: APIRoute = async ({ params, url }) => {
	const slug = params.slug;
	// slug にパス区切りや制御文字が入っていたら弾く（R2 のキーにそのまま使うため）
	if (!slug || slug.length > 200 || /[/\\\u0000-\u001f]/.test(slug) || slug.startsWith(".")) {
		return new Response("Not Found", { status: 404 });
	}
	const requested = url.searchParams.get("v");
	const v = requested && VERSION_PATTERN.test(requested) ? requested : null;

	const object = await env.MEDIA.get(ogObjectKey(slug));

	// 画像がない（公開直後で生成待ち、または非公開・削除済み）→ 共通画像へ
	if (!object) {
		return new Response(null, {
			status: 302,
			headers: { Location: FALLBACK_PATH, "Cache-Control": "no-store" },
		});
	}

	// URL の v と保存済みの v が一致すれば内容は変わらないので長くキャッシュする。
	// 一致しない（更新後で再生成待ち）なら古い画像を短いキャッシュで返す。
	const fresh = v !== null && object.customMetadata?.[OG_META_VERSION_KEY] === v;
	return new Response(object.body, {
		headers: {
			"Content-Type": "image/png",
			"Content-Length": String(object.size),
			ETag: object.httpEtag,
			"Cache-Control": fresh ? "public, max-age=31536000, immutable" : "public, max-age=300",
			"X-Content-Type-Options": "nosniff",
		},
	});
};
