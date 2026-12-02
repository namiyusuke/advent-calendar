/**
 * OGP画像の描画。Satori で SVG を作り、resvg で PNG にする。
 *
 * 描画部分（buildOgTree）は Node.js の API に依存しないので、将来 Workers
 * の有料プランで「その場生成」（B案）に移すときもそのまま使える。
 * その場合は @resvg/resvg-js を @resvg/resvg-wasm に差し替え、
 * フォント・画像の読み込み（loadOgAssets）を fetch ベースに書き換える。
 */
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { Resvg } from "@resvg/resvg-js";
import satori from "satori";
import sharp from "sharp";
import { formatOgDate, type OgInput } from "../shared/og-version.ts";
import { resolveOgAuthor } from "./authors.ts";

export const OG_WIDTH = 1200;
export const OG_HEIGHT = 630;
/** 仕様の上限。超えたら減色して圧縮する */
export const OG_MAX_BYTES = 300 * 1024;

/**
 * 差し替え要素の配置（1200×630基準）。
 * 見本画像（image.png）と重ねて合わせた値。デザインデータの値が分かったら
 * ここを直し、OG_TEMPLATE_VERSION を上げる。
 */
export const LAYOUT = {
	title: { left: 185, top: 190, width: 840, fontSize: 52, lineHeight: 1.5, letterSpacing: 0.06 },
	icon: { centerX: 225, centerY: 457, size: 90 },
	name: { left: 292, top: 401, maxWidth: 480, fontSize: 37 },
	date: { left: 295, top: 455, fontSize: 40 },
} as const;

const FONT_FAMILY = "Zen Maru Gothic";

const assetPath = (name: string) => fileURLToPath(new URL(`../assets/${name}`, import.meta.url));
/**
 * 仕様書は Medium だが、見本画像と重ねると Bold のほうが太さが合うため Bold を使う。
 * Medium に戻すときは "Medium" / 500 にする。
 */
const FONT_FILE = "ZenMaruGothic-Bold.ttf";
const FONT_WEIGHT = 700;
const fontPath = fileURLToPath(new URL(`../fonts/${FONT_FILE}`, import.meta.url));

export interface OgAssets {
	font: Buffer;
	/** テンプレート画像（Data URL） */
	template: string;
	/** アイコン画像（ファイル名 → Data URL） */
	icons: Map<string, string>;
}

/** フォントとテンプレートを読み込む。ジョブの最初に1回だけ呼ぶ。 */
export async function loadOgAssets(): Promise<OgAssets> {
	const [font, templatePng] = await Promise.all([
		readFile(fontPath),
		// 原寸 2400×1260 を 1200×630 に縮小しておく（Data URLを小さくし、描画も速くする）
		sharp(assetPath("template.png")).resize(OG_WIDTH, OG_HEIGHT).png().toBuffer(),
	]);
	return { font, template: toDataUrl(templatePng), icons: new Map() };
}

async function loadIcon(assets: OgAssets, file: string): Promise<string> {
	const cached = assets.icons.get(file);
	if (cached) return cached;
	// 正方形にトリミングし、表示サイズの2倍に縮小する（円形の切り抜きは Satori 側）
	const size = LAYOUT.icon.size * 2;
	const png = await sharp(assetPath(file)).resize(size, size, { fit: "cover" }).png().toBuffer();
	const url = toDataUrl(png);
	assets.icons.set(file, url);
	return url;
}

function toDataUrl(png: Buffer): string {
	return `data:image/png;base64,${png.toString("base64")}`;
}

/**
 * Zen Maru Gothic にない絵文字を取り除く。
 * 異体字セレクタ・ZWJ・肌色修飾・国旗の地域指示子も一緒に消す。
 */
export function stripEmoji(text: string): string {
	return text
		.replace(/\p{Extended_Pictographic}|\p{Regional_Indicator}|\p{Emoji_Modifier}|[‍︎️⃣]/gu, "")
		.replace(/\s{2,}/g, " ")
		.trim();
}

type Node = { type: string; props: Record<string, unknown> };
const h = (type: string, style: Record<string, unknown>, children?: unknown, extra?: Record<string, unknown>): Node => ({
	type,
	props: { style, children, ...extra },
});

/** Satori に渡す要素ツリー（JSX を使わずに書いたもの） */
export function buildOgTree(params: {
	template: string;
	icon: string;
	title: string;
	name: string;
	date: string | null;
}): Node {
	const { title, icon, name, date } = LAYOUT;
	return h(
		"div",
		{
			width: OG_WIDTH,
			height: OG_HEIGHT,
			display: "flex",
			position: "relative",
			fontFamily: FONT_FAMILY,
			fontWeight: FONT_WEIGHT,
			color: "#ffffff",
		},
		[
			h("img", { position: "absolute", left: 0, top: 0, width: OG_WIDTH, height: OG_HEIGHT }, undefined, {
				src: params.template,
				width: OG_WIDTH,
				height: OG_HEIGHT,
			}),
			// タイトル：最大2行。あふれた分は「…」
			h(
				"div",
				{
					position: "absolute",
					left: title.left,
					top: title.top,
					width: title.width,
					display: "block",
					fontSize: title.fontSize,
					lineHeight: title.lineHeight,
					letterSpacing: `${title.letterSpacing}em`,
					lineClamp: 2,
					// 英単語の途中では折り返さない。ただし長いURLなどは途中で折る
					overflowWrap: "break-word",
				},
				params.title,
			),
			// 著者アイコン：円形に切り抜く
			h(
				"img",
				{
					position: "absolute",
					left: icon.centerX - icon.size / 2,
					top: icon.centerY - icon.size / 2,
					width: icon.size,
					height: icon.size,
					borderRadius: icon.size / 2,
					objectFit: "cover",
				},
				undefined,
				{ src: params.icon, width: icon.size, height: icon.size },
			),
			// 著者名：1行。あふれた分は「…」
			h(
				"div",
				{
					position: "absolute",
					left: name.left,
					top: name.top,
					maxWidth: name.maxWidth,
					display: "block",
					fontSize: name.fontSize,
					lineHeight: 1.2,
					whiteSpace: "nowrap",
					overflow: "hidden",
					textOverflow: "ellipsis",
				},
				params.name,
			),
			...(params.date
				? [
						h(
							"div",
							{
								position: "absolute",
								left: date.left,
								top: date.top,
								display: "flex",
								fontSize: date.fontSize,
								lineHeight: 1.2,
							},
							params.date,
						),
					]
				: []),
		],
	);
}

/** 記事1件分の PNG を作る */
export async function renderOgImage(assets: OgAssets, input: OgInput): Promise<Buffer> {
	const author = resolveOgAuthor(input.assignee);
	const tree = buildOgTree({
		template: assets.template,
		icon: await loadIcon(assets, author.icon),
		title: stripEmoji(input.title),
		name: author.name,
		date: formatOgDate(input.publishedAt),
	});

	const svg = await satori(tree as never, {
		width: OG_WIDTH,
		height: OG_HEIGHT,
		fonts: [{ name: FONT_FAMILY, data: assets.font, weight: FONT_WEIGHT, style: "normal" }],
	});

	const png = new Resvg(svg, { fitTo: { mode: "width", value: OG_WIDTH } }).render().asPng();
	if (png.length <= OG_MAX_BYTES) return png;
	// 300KBを超えたら減色して圧縮する
	return sharp(png).png({ palette: true, quality: 90, compressionLevel: 9 }).toBuffer();
}
