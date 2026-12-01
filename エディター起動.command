#!/bin/zsh
# HTMLスライドエディター起動用（Mac：Finderでダブルクリックで実行）
cd "$(dirname "$0")" || exit 1
printf '\e]0;HTMLスライドエディター\a'
URL="http://localhost:5180/editor/"

# Finderから起動するとPATHが最小限のため、よくあるNode.jsの場所を追加
export PATH="/opt/homebrew/bin:/usr/local/bin:$HOME/.volta/bin:$PATH"
[ -s "$HOME/.nvm/nvm.sh" ] && source "$HOME/.nvm/nvm.sh" >/dev/null 2>&1

if ! command -v node >/dev/null 2>&1; then
  echo "Node.js が見つかりません。https://nodejs.org/ からインストールしてください。"
  read -k 1 "?何かキーを押すと閉じます…"
  exit 1
fi

# すでに起動中ならブラウザだけ開く
if lsof -nP -iTCP:5180 -sTCP:LISTEN >/dev/null 2>&1; then
  echo "エディターは既に起動しています。ブラウザで開きます。"
  open "$URL"
  sleep 2
  exit 0
fi

echo "エディターを起動しています…"
echo "このウィンドウを閉じる（または Ctrl+C）とエディターは終了します。"
echo
# サーバー起動を少し待ってからブラウザを開く
( sleep 1; open "$URL" ) &
node server.js
echo
echo "サーバーが停止しました。"
read -k 1 "?何かキーを押すと閉じます…"
