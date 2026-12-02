/**
 * 記事ページの og:image を決める。
 *
 * R2 の og/{slug}.png のメタデータを1回だけ HEAD で読み、記事の今の内容から
 * 計算した `v` と一致したときだけ自動生成画像の URL を返す。一致しない
 * （生成待ち）ときは null を返し、呼び出し側でサイト共通の画像を使う。
 *
 * 生成待ちのあいだに `/og/{slug}.png?v=新` の URL を出してしまうと、
 * SNS がそのURLに共通画像や古い画像を覚えてしまい、本物ができても
 * 取り直されない。それを避けるために、ページ側で確かめてから URL を出す。
 *
 * HEAD は I/O 待ちなので CPU 時間はほとんど使わない。
 */
import { env } from "cloudflare:workers";
import {
	computeOgVersion,
	OG_META_VERSION_KEY,
	ogObjectKey,
	type OgInput,
} from "../../og/shared/og-version";

export const OG_IMAGE_WIDTH = 1200;
export const OG_IMAGE_HEIGHT = 630;

export async function resolveGeneratedOgImage(
	slug: string,
	input: OgInput,
	origin: string,
): Promise<string | null> {
	if (!input.title) return null;
	try {
		const [v, head] = await Promise.all([
			computeOgVersion(input),
			env.MEDIA.head(ogObjectKey(slug)),
		]);
		if (!head || head.customMetadata?.[OG_META_VERSION_KEY] !== v) return null;
		return `${origin}/og/${encodeURIComponent(slug)}.png?v=${v}`;
	} catch (error) {
		// R2 に届かなくても記事ページは出す（共通画像にする）
		console.error("[og-image] R2 の確認に失敗しました", error);
		return null;
	}
}
