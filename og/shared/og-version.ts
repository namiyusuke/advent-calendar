/**
 * OGP画像の版（URLの `?v=`）を計算する共通モジュール。
 *
 * 生成ジョブ（GitHub Actions / Node.js）と記事ページ（Cloudflare Workers）の
 * 両方から import する。両者で結果がずれると、記事ページがいつまでも
 * 共通画像を出し続けるので、ここ以外で `v` を計算しないこと。
 *
 * 依存ライブラリなし（Web Crypto と Intl だけ）で、Node.js 22 と Workers の
 * どちらでも同じ値になる。
 */

/**
 * テンプレートの版。テンプレート画像・フォント・レイアウト・著者アイコンを
 * 変えたら上げる。全記事の `v` が変わり、すべて作り直される。
 */
export const OG_TEMPLATE_VERSION = "2026-12-03.1";

/** 画像に描く値。`v` はこの値だけから決まる。 */
export interface OgInput {
	/** 記事タイトル（公開中の版） */
	title: string;
	/** 担当者（posts の assignee フィールド）。未設定なら null */
	assignee: string | null;
	/** 公開日時。未設定なら null */
	publishedAt: Date | string | null;
}

/** 公開日時を日本時間の `YYYY.MM.DD` にする。値がなければ null。 */
export function formatOgDate(value: Date | string | null): string | null {
	if (!value) return null;
	const date = value instanceof Date ? value : new Date(value);
	if (Number.isNaN(date.getTime())) return null;
	const parts = new Intl.DateTimeFormat("en-US", {
		timeZone: "Asia/Tokyo",
		year: "numeric",
		month: "2-digit",
		day: "2-digit",
	}).formatToParts(date);
	const get = (type: string) => parts.find((p) => p.type === type)?.value ?? "";
	return `${get("year")}.${get("month")}.${get("day")}`;
}

/**
 * `v` を計算する。画像に描く値（タイトル・担当者・日付）とテンプレートの版を
 * SHA-256 にかけ、先頭8桁を返す。
 *
 * 仕様書では「更新日時」から作る案だったが、描く値そのものから作ることにした。
 * 本文だけの更新や下書き保存では作り直さずに済み、記事ページとジョブが
 * 別々の更新日時を見てずれる心配もない。
 */
export async function computeOgVersion(input: OgInput): Promise<string> {
	const payload = JSON.stringify([
		OG_TEMPLATE_VERSION,
		input.title,
		input.assignee ?? "",
		formatOgDate(input.publishedAt) ?? "",
	]);
	const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(payload));
	return Array.from(new Uint8Array(digest).slice(0, 4), (b) => b.toString(16).padStart(2, "0")).join(
		"",
	);
}

/** R2 上のオブジェクトキー */
export function ogObjectKey(slug: string): string {
	return `og/${slug}.png`;
}

/** R2 のカスタムメタデータで `v` を入れるキー（S3 API では x-amz-meta-v） */
export const OG_META_VERSION_KEY = "v";
