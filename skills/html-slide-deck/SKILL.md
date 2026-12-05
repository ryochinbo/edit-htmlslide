---
name: html-slide-deck
description: 社内の HTML スライドエディター（edit-htmlslide）で編集・再生・PDF/PNG 書き出しできる 1280×720 の HTML スライド資料を作る。「スライドを作って」「資料を HTML スライドで」「構成図・説明資料を作って」「edit-htmlslide 用に」などの依頼、または slides/ フォルダの既存スライドを参考にした資料作成で使う。単体でブラウザで開いても矢印キーでページ送りできるようにする。
---

# HTML スライド資料（edit-htmlslide 対応）

## 手順

0. **保存場所**：基本は**作業ディレクトリ（今いるフォルダ）**に `<資料名>.html` で作る。ユーザーが場所を指定したときだけそこに作る。画像を使うときは、HTML と同じフォルダの `assets/` に置き、相対パスで読み込む
1. **中身を集める**：依頼の前提・元資料（docs など）を読み、ページ構成を決める。説明資料なら次の順が基本
   表紙 → 目次 → **なぜやるのか（前提）** → 方針 → 全体図 → 詳細 → 使い方・進め方 → 決めること → 詳しいページ → **用語集** → まとめ
   - 初心者向けなら用語集（1 ページ 12 語前後・2 列のカード）を付ける
   - 元資料にない例・推測で補った内容は、完了報告で「確認してほしい点」として伝える
2. **`template.html` をコピーして書く**（このスキルのフォルダにある）。`<style>` と末尾の `<script>` はそのまま使い、`<section class="slide">` を足していく
3. **確かめる**：このスキルのフォルダにある `check.py` を実行する
   - Mac / Linux：`python3 ~/.claude/skills/html-slide-deck/check.py <HTMLのパス>`
   - Windows：`py ~/.claude/skills/html-slide-deck/check.py <HTMLのパス>`（PowerShell なら `py "$HOME\.claude\skills\html-slide-deck\check.py" <HTMLのパス>`）。`py` がなければ `python` で実行する。`python3` は Windows では Microsoft Store の案内が開くだけのことがあるので使わない
   - Chrome / Edge が見つからないと言われたら、環境変数 `CHROME_PATH` に chrome.exe / msedge.exe の場所を入れて再実行
   - 静的チェック（絵文字・フォント・構造）、全ページのスクリーンショット、はみ出しの検出、**エディターと同じ条件での PDF 書き出し** を行う
   - スクリーンショット（出力先は表示される）を見て、重なり・余白の偏り・はみ出しを直す。直したら再実行
4. 完了報告：ファイルのパス、ページ構成、操作方法（← → / Space / Home / End、URL の `#5` で 5 枚目から）、確認してほしい点

## 必ず守ること（エディターの仕様から）

### 構造
- 1 ページ = `<body>` 直下の `<section class="slide">`。**入れ子にしない**（エディター・再生・書き出しは最上位の `.slide` だけをページとして数える）
- `.slide` の CSS は template のものを変えない：`position:absolute; left:50%; top:50%; width:1280px; height:720px; transform:translate(-50%,-50%) scale(var(--scale))`。エディターは `--scale` を自分で差し込んで拡大縮小する
- 印刷用 CSS（`@page{size:1280px 720px;margin:0}` と `@media print` で全ページ表示・`break-after:page`）を残す。PDF 書き出しはこれで 1 ページ = 1 スライドになる

### 編集できる形にする
- 動かしたい部品は **`position:absolute` ＋ インラインの `left/top/width/height`**（`.abs` `.box` `.card` `.chip` クラス＋`style="left:…;top:…"`）。エディターはインライン style を書き換えて移動・サイズ変更する
- 文字は要素の中に直接書く（ダブルクリックで編集できる）。JS で文字を作らない
- 矢印・線は、動かしたいものは **エディターと同じ形**（`.ed-arrow` / `.ed-line`：div ＋ 中に `<svg width="100%" height="100%">` の `<line>`、色は `color:` で `currentColor`）。marker の `id` はページ全体で重複させない。斜め・折れ線などの複雑な線は、全体に重ねた `<svg class="layer">` で描いてよい（エディターでは 1 つの塊として扱われる）
- 予約済みのクラス名を中身に使わない：`.nav` `.hint`（書き出し時に消される）、`ed-` で始まるクラス（エディターの図形）、`cur` `play-show` `play-force`（再生用）、`deck` `active`（template のページ送り用）
- エディターの「タイトル付きスライド追加」は `.section` `.title` `.rule` を使うので、template の CSS に定義してある（消さない）

### スクリプト
- **エディターでは全スクリプトが無効になる**。スクリプトなしで全ページが正しく見える HTML にする（ページ送りは表示の切り替えだけ）
- template の末尾スクリプトは 2 つだけ：画面に合わせた拡大縮小、単体で開いたときのページ送り（`html.deck` を付け、`.slide.active` だけ表示。カウンターは `class="nav"` なので書き出しでは消え、再生画面（iframe 内）では出さない）。再生画面は独自にキーを受け取るので二重送りにはならない
- 追加の JS 機能は入れない（ブラウザでの見た目と PDF が変わるため）

### PDF 書き出しで失敗しないために（実際に起きた不具合）
- **カラー絵文字を使わない**（📇💼🔒🖥 など）。PDF では 1 文字ずつ画像として埋め込まれ、ページが多いと Chrome の PDF 生成が失敗する（「PDFが作成されませんでした」）。飾りは色付きの箱・番号の丸（`.num`）・文字で表す。記号は ☐ ➜ ★ ◆ ※ ○ など普通のフォントにある文字だけ
- **等幅フォントの直後に日本語フォントを書く**：`font-family:Menlo,Consolas,"Hiragino Sans","Hiragino Kaku Gothic ProN","Yu Gothic UI","Meiryo",monospace`。`"SF Mono"` は書かない。日本語が Osaka-Mono に代替されると、ページごとに大きなフォントが埋め込まれて PDF が数十 MB になり失敗する
- 本文のフォントは template の指定（ヒラギノ → Yu Gothic → Meiryo → Noto Sans JP）を使う。Windows でも開かれる前提
- PDF の目安：1 ページあたり 200〜500KB。check.py で数 MB/ページ以上なら原因（フォント・画像）を探す

### 見た目
- 1280×720 の中に収める。本文 13〜16px、見出し 30px、タイトル下にアクセントの細い線。下端は 690px くらいまで
- 1 ページに詰め込みすぎない。表は `table.tb`（大きめは `tb lg`、詰めるときは `tb sm`）
- 色は template の変数（`--blue` `--teal` `--amber` `--rose` `--violet` と `-bg`）で役割ごとに使い分け、ページ間で意味を揃える
- 状態などは色だけで区別せず文字も付ける
