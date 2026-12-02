/**
 * 見た目の確認用。テストケースの画像と、見本画像との重ね合わせを書き出す。
 *
 *   npm run preview -- [出力先ディレクトリ] [見本画像]
 *
 * 出力先の既定は og/.preview/（.gitignore 済み）。
 */
import { mkdir, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import sharp from "sharp";
import type { OgInput } from "../shared/og-version.ts";
import { loadOgAssets, OG_HEIGHT, OG_WIDTH, renderOgImage } from "./render.ts";

const outDir = resolve(process.argv[2] || new URL("../.preview", import.meta.url).pathname);
const samplePath = process.argv[3] ? resolve(process.argv[3]) : null;

const cases: Record<string, OgInput> = {
	sample: { title: "アドベントカレンダーはじめるってよ！", assignee: "nami", publishedAt: "2026-11-30T15:00:00Z" },
	"len-05": { title: "はじめに！", assignee: "くうみん", publishedAt: "2026-12-02T15:00:00Z" },
	"len-15": { title: "あいうえおかきくけこさしすせそ", assignee: "nami", publishedAt: "2026-12-03T15:00:00Z" },
	"len-30": { title: "あいうえおかきくけこさしすせそたちつてとなにぬねのはひふへほ", assignee: "nami", publishedAt: "2026-12-04T15:00:00Z" },
	"len-40": { title: "あいうえおかきくけこさしすせそたちつてとなにぬねのはひふへほまみむめもやゆよらり", assignee: "nami", publishedAt: "2026-12-05T15:00:00Z" },
	ascii: { title: "Astro x EmDash: Building OGP images with Satori and resvg on GitHub Actions", assignee: "nami", publishedAt: "2026-12-06T15:00:00Z" },
	symbols: { title: "「記号」！？・〜（かっこ）…ぜんぶ入り", assignee: "くうみん", publishedAt: "2026-12-07T15:00:00Z" },
	emoji: { title: "🎄クリスマス🎅の準備👨‍👩‍👧と🇯🇵", assignee: "nami", publishedAt: "2026-12-08T15:00:00Z" },
	"no-author-no-date": { title: "担当者も公開日もない記事", assignee: null, publishedAt: null },
};

await mkdir(outDir, { recursive: true });
const assets = await loadOgAssets();

for (const [name, input] of Object.entries(cases)) {
	const started = performance.now();
	const png = await renderOgImage(assets, input);
	await writeFile(join(outDir, `${name}.png`), png);
	console.log(`${name}.png  ${(png.length / 1024).toFixed(0)}KB  ${(performance.now() - started).toFixed(0)}ms`);
}

// 見本と同じ内容で作った画像を、見本に半透明で重ねる（位置とサイズのズレの確認）
if (samplePath) {
	// 見本は 2400×1266 なので、テンプレートと同じく上3px・下3pxを落としてから縮小する
	const meta = await sharp(samplePath).metadata();
	const extraY = Math.max(0, Math.round(((meta.height ?? 1260) - 1260) / 2));
	const sample = await sharp(samplePath)
		.extract({ left: 0, top: extraY, width: meta.width ?? 2400, height: (meta.height ?? 1260) - extraY * 2 })
		.resize(OG_WIDTH, OG_HEIGHT, { fit: "fill" })
		.png()
		.toBuffer();
	const generated = await sharp(join(outDir, "sample.png")).ensureAlpha(0.5).png().toBuffer();
	await sharp(sample).composite([{ input: generated, blend: "difference" }]).toFile(join(outDir, "diff.png"));
	console.log("diff.png  （見本との差分。ズレている部分だけが明るく残る）");
}
