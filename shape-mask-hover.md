# 図形マスクのホバー演出（素の CSS 実装）

カードにホバーすると、全面に表示されていた画像が図形（三角形・四角形・丸など）に縮み、背景に流れているマーキー文字が図形の周りに見えるようになる演出です。
JavaScript は使わず、HTML（インライン SVG）と CSS だけで実装しています。

参考元：therechabite.com.au のカード（Tailwind 実装・三角形）を素の CSS に置き換え、図形を差し替えられるようにしたもの。

---

## 仕組みの概要

| 状態 | マスク図形 | 見え方 |
| --- | --- | --- |
| 通常時 | `scale(var(--cover))` | 図形がカードより大きく、画像がカード全面に見える |
| ホバー時 | `scale(var(--hover))` | 図形に縮み、外側の背景とマーキー文字が見える |

図形が何であっても、仕組みは同じです。図形ごとに変わるのは **形のデータ** と **`--cover`（全面を覆う倍率）** だけです。

### レイヤー構成（下から順）

1. **カード背景**：水色の地。ホバー時に図形の外側として見える
2. **マーキー文字**：巨大な文字が左右交互に流れ続けている。普段は画像に隠れている
3. **画像（マスクあり）**：マスクの白い図形の範囲だけが表示される

---

## 図形ごとの値

viewBox は `-3.5 -3.5 407 407`（中心 `(200, 200)`、一辺 407）。ホバー時はどれも `0.9` 倍です。

| 図形 | 要素 | `--cover` | 計算上の最小値 |
| --- | --- | --- | --- |
| 三角形 | `<path d="M200 50 L400 350 L0 350 Z"/>` | `3.4` | 約 3.39 |
| 四角形 | `<rect x="60" y="60" width="280" height="280"/>` | `1.5` | 約 1.45 |
| 丸 | `<circle cx="200" cy="200" r="160"/>` | `1.85` | 約 1.80 |

`--cover` は計算上の最小値より少しだけ大きくしておきます。大きすぎると、ホバー直後に図形の縁がカードの外から入ってくるまでの「何も変わらない時間」が長くなり、動き出しが遅く見えます。

---

## コード

デモでは 3 つの図形を `:has()` で切り替えています。実案件で 1 種類だけ使う場合は、切り替え部分（`.switch` と `:has()` のルール）を消し、使う図形だけ残してください。

```html
<!DOCTYPE html>
<html lang="ja">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>図形マスク ホバー最小デモ</title>
<link href="https://fonts.googleapis.com/css2?family=Anton&display=swap" rel="stylesheet">
<style>
  body {
    margin: 0;
    min-height: 100vh;
    display: grid;
    place-items: center;
    background: #f4f5f7;
    font-family: system-ui, sans-serif;
  }

  .demo {
    display: grid;
    gap: 16px;
    justify-items: center;
  }

  /* ===== 図形の切り替え（デモ用 UI：:has() で CSS だけで切り替え） ===== */
  .switch {
    display: flex;
    gap: 8px;
  }
  .switch input { position: absolute; opacity: 0; }
  .switch label {
    padding: 6px 16px;
    border: 1px solid #d5d9e0;
    border-radius: 999px;
    background: #fff;
    cursor: pointer;
    font-size: 14px;
  }
  .switch input:checked + label { background: #14161c; color: #fff; border-color: #14161c; }
  .switch input:focus-visible + label { outline: 2px solid #1f43c9; outline-offset: 2px; }

  /* ===== カード ===== */
  .card {
    /* 図形ごとに変わる値 */
    --cover: 3.4;   /* 通常時：カード全面を覆う倍率 */
    --hover: 0.9;   /* ホバー時の倍率 */

    position: relative;
    width: min(80vw, 400px);
    aspect-ratio: 1;
    border-radius: 16px;
    overflow: hidden;
    background: #bfe2ff;          /* 図形の外に見える地 */
    color: #1f43c9;
    container-type: inline-size;  /* 30cqw の基準 = カードの幅 */
  }

  .demo:has(#sh-square:checked) .card { --cover: 1.5; }
  .demo:has(#sh-circle:checked) .card { --cover: 1.85; }

  /* ===== マーキー ===== */
  .marquee {
    position: absolute;
    top: 50%;
    left: 0;
    transform: translateY(-50%);
    display: flex;
    flex-direction: column;
    font-family: "Anton", Impact, sans-serif;
    font-size: 30cqw;
    line-height: 0.75;
    text-transform: uppercase;
  }

  .row {
    display: flex;
    width: max-content;
    animation: marquee var(--d) linear infinite;
    will-change: transform;
  }
  .row.rev { animation-direction: reverse; }

  .row span {
    flex-shrink: 0;
    padding-right: 0.3em;
    white-space: nowrap;
  }

  @keyframes marquee {
    to { transform: translateX(-50%); }
  }

  /* ===== SVG ===== */
  .card svg {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
  }

  /* マスク図形 */
  .shape {
    display: none;                /* 選択中の図形だけ表示 */
    transform-box: fill-box;      /* 図形自身のバウンディングボックスを基準に */
    transform-origin: center;     /* その中心から拡縮 */
    transform: scale(var(--cover));
    transition: transform 0.4s cubic-bezier(0.7, 0, 0.2, 1);
  }

  .card:hover .shape {
    transform: scale(var(--hover));
  }

  .demo:has(#sh-tri:checked)    .shape.tri,
  .demo:has(#sh-square:checked) .shape.square,
  .demo:has(#sh-circle:checked) .shape.circle { display: inline; }
</style>
</head>
<body>

<div class="demo">
  <div class="switch" role="radiogroup" aria-label="マスクの形">
    <input type="radio" name="shape" id="sh-tri" checked><label for="sh-tri">三角形</label>
    <input type="radio" name="shape" id="sh-square"><label for="sh-square">四角形</label>
    <input type="radio" name="shape" id="sh-circle"><label for="sh-circle">丸</label>
  </div>

  <div class="card">
    <!-- マーキー：SVG より先に置く＝下のレイヤー -->
    <div class="marquee" aria-hidden="true">
      <div class="row"     style="--d:38s"><span>Hello Rooftop</span><span>Hello Rooftop</span></div>
      <div class="row rev" style="--d:52s"><span>Hello Rooftop</span><span>Hello Rooftop</span></div>
      <div class="row"     style="--d:30s"><span>Hello Rooftop</span><span>Hello Rooftop</span></div>
      <div class="row rev" style="--d:44s"><span>Hello Rooftop</span><span>Hello Rooftop</span></div>
      <div class="row"     style="--d:34s"><span>Hello Rooftop</span><span>Hello Rooftop</span></div>
    </div>

    <svg viewBox="-3.5 -3.5 407 407" aria-hidden="true">
      <defs>
        <linearGradient id="g" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stop-color="#ff9a5a"/>
          <stop offset="1" stop-color="#3a2a6b"/>
        </linearGradient>

        <!-- マスク図形：白い部分だけ画像が見える -->
        <mask id="shape-mask" maskUnits="userSpaceOnUse" x="-3.5" y="-3.5" width="407" height="407">
          <g fill="#fff">
            <path   class="shape tri"    d="M200 50 L400 350 L0 350 Z"/>
            <rect   class="shape square" x="60" y="60" width="280" height="280"/>
            <circle class="shape circle" cx="200" cy="200" r="160"/>
          </g>
        </mask>
      </defs>

      <!-- 画像の代わり：マスクで切り抜かれる -->
      <rect x="-3.5" y="-3.5" width="407" height="407" fill="url(#g)" mask="url(#shape-mask)"/>
    </svg>
  </div>
</div>

</body>
</html>
```

### 1 種類だけ使う場合（例：丸）

```html
<style>
  .card { --cover: 1.85; --hover: 0.9; }
  .shape {
    transform-box: fill-box;
    transform-origin: center;
    transform: scale(var(--cover));
    transition: transform 0.4s cubic-bezier(0.7, 0, 0.2, 1);
  }
  .card:hover .shape { transform: scale(var(--hover)); }
</style>

<mask id="shape-mask" maskUnits="userSpaceOnUse" x="-3.5" y="-3.5" width="407" height="407">
  <circle class="shape" cx="200" cy="200" r="160" fill="#fff"/>
</mask>
```

### 実際の画像を使う場合

`<rect fill="url(#g)">` を `<image>` に置き換えます。

```html
<image href="photo.webp" x="-3.5" y="-3.5" width="407" height="407"
       preserveAspectRatio="xMidYMid slice" mask="url(#shape-mask)"/>
```

---

## 実装のポイント

### 1. マスクの白い図形を拡縮している

SVG の `<mask>` は、白い部分だけ中身が見え、黒（または何もない）部分は見えなくなります。
図形そのものを `scale(var(--cover))` ⇄ `scale(var(--hover))` で拡縮することで、画像の「見える範囲」を変えています。
`<path>` `<rect>` `<circle>` `<polygon>` など、塗りのある SVG 図形ならどれでも同じ仕組みで動きます。

### 2. `transform-box: fill-box` と `transform-origin: center`

SVG 内の要素は、何も指定しないと viewBox の原点 `(0, 0)` を基準に拡縮します。そのままだと図形が左上に向かって縮んでしまいます。
`transform-box: fill-box` で「図形自身のバウンディングボックス」を基準にし、`transform-origin: center` でその中心から拡縮させています。

**図形のバウンディングボックスの中心を、カードの中心 `(200, 200)` に合わせて描く** のが前提です。ずれていると、縮んだときに図形が片寄ります。

### 3. `--cover`（全面を覆う倍率）の求め方

通常時に画像がカード全面に見えるには、拡大した図形がカードの **四隅** をすべて覆っている必要があります。
カードの中心から角までの距離は `203.5 × √2 ≈ 287.8` です。

**丸（半径 r）**

角までの距離を半径で割るだけです。

```
--cover ≥ 287.8 / r
r = 160 → 約 1.80 → 1.85 を採用
```

**正方形（中心から辺までの距離 h）**

辺が角を越えればよいので、半辺同士の比になります。

```
--cover ≥ 203.5 / h
h = 140（280 × 280）→ 約 1.45 → 1.5 を採用
```

角丸の正方形（角丸半径 rx）の場合は、角の円弧が角を越える必要があるので大きくなります。

```
--cover ≥ 287.8 / ((h − rx) × √2 + rx)
```

**三角形**

角の方向に「辺」があるため、ほかの図形より大きな倍率が必要です。

- 3.4 倍にすると、頂点は `(200, -310)`、底辺の両端は `(-480, 710)` と `(880, 710)` になる
- 左辺が y = -3.5（viewBox の上端）を通る位置は x ≈ -4.3 で、左上の角 `(-3.5, -3.5)` をぎりぎり覆う

つまり、四隅を覆える最小の倍率が約 3.4 です。3.3 にすると、通常時に上の 2 つの角が欠けます。

### 4. 任意の図形の `--cover` を調べる（開発時の補助スクリプト）

図形を差し替えるたびに計算するのが面倒な場合は、ブラウザのコンソールで次を実行すると、四隅を覆う最小倍率が分かります。
`isPointInFill()` は図形自身の座標系で判定するので、CSS の transform がかかっていても結果は変わりません。

```js
function coverScale(shape, { step = 0.01, max = 10 } = {}) {
  const svg = shape.ownerSVGElement;
  const vb = svg.viewBox.baseVal;
  const bb = shape.getBBox();
  const cx = bb.x + bb.width / 2;
  const cy = bb.y + bb.height / 2;
  const corners = [
    [vb.x, vb.y],
    [vb.x + vb.width, vb.y],
    [vb.x, vb.y + vb.height],
    [vb.x + vb.width, vb.y + vb.height],
  ];

  for (let s = 1; s <= max; s += step) {
    // 図形を s 倍にする代わりに、角の座標を 1/s 倍して判定する
    const covered = corners.every(([x, y]) =>
      shape.isPointInFill(new DOMPoint(cx + (x - cx) / s, cy + (y - cy) / s))
    );
    if (covered) return Math.ceil(s * 100) / 100;
  }
  return null;
}

// 例：マスク内の丸
coverScale(document.querySelector('#shape-mask .shape.circle')); // → 1.8
```

- 星形のような **凹んだ図形** は、四隅を覆っていても辺の途中が欠けることがあります。その場合は目視で確認するか、四隅に加えて辺上の点もチェックしてください

### 5. マーキーのループ

- 1 行の中に同じ文字列を 2 つ並べ、行全体を `translateX(-50%)` まで動かす
- 終わった瞬間の見た目が開始時と同じになるので、`infinite` で繰り返しても継ぎ目が見えない
- 1 グループの幅がカード幅より狭いと途中で隙間が見えるので、そのときは 1 グループ内の文字列を増やす（元サイトは 3 つ）
- 行ごとに `--d` で速さを変え、`.rev` で向きを交互にして、機械的に見えないようにしている

### 6. `container-type: inline-size` と `cqw`

カードを container にして、文字サイズを `30cqw`（カード幅の 30%）にしています。
カードの大きさが変わっても、文字とカードの比率が保たれます。

### 7. 重なり順

マーキーと SVG はどちらも `position: absolute` です。HTML で SVG が後にあるため、SVG が上に描かれます。
普段は画像がマーキーを隠し、図形が縮んだときだけマーキーが見えます。

---

## 注意点

- **mask の id は一意にする**：カードを一覧で複数並べる場合、id が重複すると全カードが最初のマスクを参照します。元サイトは `link-tease-mask-814253` のように乱数を付けています
- **カードごとに図形を変える場合**：`.card` に `data-shape="circle"` などを付け、`.card[data-shape="circle"] { --cover: 1.85; }` のように値を切り替え、SVG には使う図形だけを出力します
- **イージング**：元サイトの `ease-fancy` は独自定義で値は不明です。ここでは `cubic-bezier(0.7, 0, 0.2, 1)` を仮に使っています
- **`:has()`**：デモの図形切り替えにだけ使っています。演出本体は `:has()` なしで動きます
- **タッチ端末**：`:hover` に頼っているので、タップ時の挙動は端末依存です。必要なら `:focus-visible` や JS でクラスを付ける対応を追加します
- **動きを減らす設定への配慮**：必要に応じて以下を追加します

```css
@media (prefers-reduced-motion: reduce) {
  .row { animation: none; }
  .shape { transition: none; }
}
```

---

## 元サイト（Tailwind）との対応

| Tailwind クラス | 素の CSS |
| --- | --- |
| `origin-center` | `transform-origin: center` |
| `[transform-box:fill-box]` | `transform-box: fill-box` |
| `[transform:scale(3.4)]` | `transform: scale(var(--cover))` |
| `group-hover:[transform:scale(0.9)]` | `.card:hover .shape { transform: scale(var(--hover)) }` |
| `transition-transform duration-400 ease-fancy` | `transition: transform 0.4s <イージング>` |
| `[container-type:inline-size]` | `container-type: inline-size` |
| `text-[30cqw] leading-[0.75]` | `font-size: 30cqw; line-height: 0.75` |
| `animate-marquee [animation-duration:38s]` | `animation: marquee 38s linear infinite` |
| `[animation-direction:reverse]` | `animation-direction: reverse` |
