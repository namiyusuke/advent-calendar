# OGP画像の自動生成

記事（`posts`）ごとのOGP画像（1200×630）を GitHub Actions で作って R2 に置き、サイトの Worker から配信する。仕様は `../OGP画像自動生成 仕様書（Astro × EmDash）.md`。

## ファイル

| パス | 役割 |
| --- | --- |
| `og/shared/og-version.ts` | `v` の計算。ジョブと記事ページの両方が使う。**ここ以外で `v` を計算しない** |
| `og/src/render.ts` | 描画（Satori → resvg）。配置は `LAYOUT` |
| `og/src/authors.ts` | 担当者（`assignee`）ごとの表示名とアイコン |
| `og/src/generate.ts` | 生成ジョブ本体 |
| `og/src/preview.ts` | 見た目確認用（テストケースと見本との差分を書き出す） |
| `og/assets/` | テンプレート（2400×1260）・アイコン |
| `og/fonts/` | Zen Maru Gothic（OFL） |
| `.github/workflows/og-images.yml` | ワークフロー |
| `src/pages/og/[slug].png.ts` | 配信（R2から読んで返すだけ） |
| `src/utils/og-image.ts` | 記事ページの og:image の決定 |
| `src/plugins/og-dispatch.ts` | 保存時に `repository_dispatch` でジョブを起動するプラグイン |

## 見た目の確認

```sh
cd og
npm ci
npm run preview -- "" ../image.png   # og/.preview/ に書き出す
```

`diff.png` は見本画像との差分で、ズレている部分だけが明るく残る。

テンプレート・フォント・`LAYOUT`・アイコン・表示名を変えたら、`og/shared/og-version.ts` の `OG_TEMPLATE_VERSION` を上げる（全記事が作り直される）。

## セットアップ

### 1. EmDash の APIトークン

管理画面（`/_emdash/admin`）→ Settings → API Tokens（`/_emdash/admin/settings/api-tokens`）でトークン（`ec_pat_...`）を発行する。管理者でログインしている必要がある。

- スコープ：**Content Read**（Read content entries）だけにチェックする。これが `content:read`
- 有効期限：No expiry / 7 days / 30 days / 90 days / 1 year から選ぶ。期限付きにした場合は、切れる前に作り直して GitHub の Secret を差し替える
- トークンは作成時に一度しか表示されないので、すぐ GitHub の Secret（`EMDASH_API_TOKEN`）に登録する

### 2. R2 の APIトークン

Cloudflare ダッシュボード → R2 → API トークンで、対象バケットに「オブジェクトの読み取りと書き込み」のトークンを作る（Access Key ID / Secret Access Key が出る）。

### 3. GitHub リポジトリ

Settings → Secrets and variables → Actions:

| 種類 | 名前 | 値 |
| --- | --- | --- |
| Secret | `EMDASH_API_TOKEN` | 1 のトークン |
| Secret | `R2_ACCOUNT_ID` | Cloudflare のアカウントID |
| Secret | `R2_ACCESS_KEY_ID` | 2 の Access Key ID |
| Secret | `R2_SECRET_ACCESS_KEY` | 2 の Secret Access Key |
| Variable | `EMDASH_URL` | `https://attcraft.com` |
| Variable | `R2_BUCKET` | `my-emdash-media`（省略可） |

設定したら Actions → 「OGP images」→ Run workflow で1回手動実行し、全記事分を作る。

### 4. 保存時フック（Worker の Secret）

GitHub で fine-grained PAT を作る（対象はこのリポジトリだけ、権限は Contents: Read and write だけ）。

```sh
npx wrangler secret put GITHUB_DISPATCH_TOKEN   # 上の PAT
npx wrangler secret put GITHUB_REPOSITORY       # owner/repo
```

未設定の間はフックは何もしない（30分ごとの定期実行だけで動く）。

## 手元でジョブを試す

```sh
cd og
EMDASH_URL=https://attcraft.com EMDASH_API_TOKEN=ec_pat_... OG_DRY_RUN=.preview/job npm run generate
```

`OG_DRY_RUN` を付けると R2 を読み書きせず、PNG をそのディレクトリに書き出すだけになる。
