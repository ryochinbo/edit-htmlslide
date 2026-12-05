#!/usr/bin/env python3
"""edit-htmlslide 用 HTML スライドの点検。

使い方: python3 check.py（Windows は py check.py） <スライド.html> [--out 出力フォルダ] [--pages 3,5-7] [--no-shots]

1. 静的チェック : カラー絵文字・等幅フォントの指定・構造・予約クラス
2. はみ出し検出 : 全ページを表示して、枠からはみ出した要素を探す
3. スクリーンショット : 1 ページずつ PNG（<out>/s01.png …）。目で見て確かめる
4. PDF 書き出し : エディター（server.js）と同じ Chrome の設定で印刷し、ページ数とサイズを確認

外部ライブラリは不要（Chrome / Edge を使う）。Mac・Windows・Linux で動く。
"""
from __future__ import annotations

import argparse
import html as htmlmod
import os
import re
import shutil
import subprocess
import sys
import tempfile
from pathlib import Path

_PF = os.environ.get("ProgramFiles", r"C:\Program Files")
_PF86 = os.environ.get("ProgramFiles(x86)", r"C:\Program Files (x86)")
_LOCAL = os.environ.get("LOCALAPPDATA", "")
CHROME_CANDIDATES = [
    os.environ.get("CHROME_PATH", ""),
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
    "/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge",
    os.path.join(_PF, r"Google\Chrome\Application\chrome.exe"),
    os.path.join(_PF86, r"Google\Chrome\Application\chrome.exe"),
    os.path.join(_LOCAL, r"Google\Chrome\Application\chrome.exe") if _LOCAL else "",
    os.path.join(_PF86, r"Microsoft\Edge\Application\msedge.exe"),
    os.path.join(_PF, r"Microsoft\Edge\Application\msedge.exe"),
    "/usr/bin/google-chrome", "/usr/bin/chromium", "/usr/bin/chromium-browser",
]
# PDF で画像として埋め込まれるカラー絵文字（☐ ➜ ★ ◆ などの普通の記号は対象外）
EMOJI_RE = re.compile("[\U0001F000-\U0001FAFF\u2705\u26D4\u2709\u2728\u2328\u23F0-\u23FA\u2600-\u26FF]\ufe0f?")
ALLOWED_SYMBOLS = set("☐☑★☆◆◇○●△▲▼※")
EXPORT_CSS = '<style id="ed-export">.nav,.hint{display:none!important}*{-webkit-print-color-adjust:exact!important;print-color-adjust:exact!important}</style>'


def find_chrome() -> str | None:
    found = next((p for p in CHROME_CANDIDATES if p and Path(p).exists()), None)
    if found:
        return found
    for name in ("google-chrome", "chromium", "chrome", "msedge"):
        if shutil.which(name):
            return shutil.which(name)
    return None


def run_chrome(chrome: str, args: list[str], timeout: int = 180) -> subprocess.CompletedProcess:
    profile = tempfile.mkdtemp(prefix="slide-check-")
    base = ["--headless=new", "--disable-gpu", "--hide-scrollbars", "--no-first-run",
            "--no-default-browser-check", "--disable-extensions", f"--user-data-dir={profile}"]
    try:
        return subprocess.run([chrome, *base, *args], capture_output=True, text=True,
                              encoding="utf-8", errors="replace", timeout=timeout)
    finally:
        shutil.rmtree(profile, ignore_errors=True)


def file_url(p: Path) -> str:
    # Windows の C:\... も正しい file:///C:/... になる
    return p.resolve().as_uri()


def static_checks(src: str) -> list[str]:
    msgs = []
    body = re.sub(r"<script.*?</script>", "", src, flags=re.S)
    emo = [m for m in EMOJI_RE.findall(body) if m[0] not in ALLOWED_SYMBOLS]
    if emo:
        uniq = "".join(sorted(set(e[0] for e in emo)))
        lv = "NG" if len(emo) > 5 else "WARN"
        msgs.append(f"{lv} カラー絵文字が {len(emo)} 個（{uniq}）。PDF では画像として埋め込まれ、数が多いと書き出しが失敗する。色付きの箱・番号・普通の記号に置き換える")
    for m in re.finditer(r"font-family:([^;}\"]*(?:\"[^\"]*\"[^;}\"]*)*)", src):
        fam = m.group(1)
        if "SF Mono" in fam:
            msgs.append("NG font-family に \"SF Mono\" がある。Menlo,Consolas,\"Hiragino Sans\",… にする")
        if re.search(r"monospace|Menlo|Consolas", fam) and not re.search(r"Hiragino|Yu Gothic|Meiryo|Noto Sans JP", fam):
            msgs.append(f"NG 等幅フォントの指定に日本語フォントがない（Osaka-Mono に代替され PDF が巨大化）: {fam.strip()[:80]}")
    n_slides = len(re.findall(r'<section[^>]*class="[^"]*\bslide\b', src))
    if n_slides == 0:
        msgs.append('NG <section class="slide"> が 1 つもない（エディターで開けない）')
    if re.search(r"\.slide\s*\{[^}]*\}", src) and "scale(var(--scale))" not in src:
        msgs.append("NG .slide の transform に scale(var(--scale)) がない（エディターの拡大縮小が効かない）")
    if "@page" not in src or "@media print" not in src:
        msgs.append("NG @page / @media print がない（PDF が 1 ページ = 1 スライドにならない）")
    if re.search(r'class="[^"]*\b(nav|hint)\b[^"]*"', body):
        msgs.append("WARN 中身に class=\"nav\"/\"hint\" がある（書き出し時に消される）")
    if re.search(r'class="[^"]*\b(cur|play-show|play-force|active)\b', body):
        msgs.append("WARN 中身に予約クラス（cur / play-show / play-force / active）がある")
    ids = re.findall(r'<marker[^>]*\bid="([^"]+)"', src)
    dup = sorted({i for i in ids if ids.count(i) > 1})
    if dup:
        msgs.append(f"NG marker の id が重複: {', '.join(dup)}（矢印の先が別の色・形になる）")
    if "<script" in src and "classList.add('deck')" not in src and 'classList.add("deck")' not in src:
        msgs.append("WARN ページ送りスクリプトが template と違う（単体で開いたときの矢印キー送りを確認）")
    msgs.append(f"OK スライド {n_slides} 枚")
    return msgs


OVERFLOW_JS = r"""<script>
window.addEventListener('load',function(){setTimeout(function(){
 var out=[];document.documentElement.classList.remove('deck');
 var ss=[].slice.call(document.querySelectorAll('section.slide')).filter(function(s){return !s.parentElement.closest('.slide')});
 ss.forEach(function(sl){sl.style.display='block';sl.style.position='relative';sl.style.transform='none';sl.style.left='0';sl.style.top='0';});
 ss.forEach(function(sl,i){
  var R=sl.getBoundingClientRect();
  sl.querySelectorAll('*').forEach(function(el){
    if(el.closest('svg')&&el.tagName.toLowerCase()!=='svg')return;
    var cs=getComputedStyle(el); if(cs.display==='none'||cs.visibility==='hidden')return;
    var r=el.getBoundingClientRect(); if(!r.width||!r.height)return;
    var t=(el.textContent||'').trim().replace(/\s+/g,' ').slice(0,30);
    if(r.bottom>R.bottom+1||r.right>R.right+1) out.push((i+1)+'\tスライドの外\t'+el.tagName+'.'+el.className+'\t'+t);
    else if(el.style.height&&cs.overflow==='visible'&&el.scrollHeight>el.clientHeight+3&&el.querySelector('*,br')&&!(el.children.length===1&&el.children[0].tagName.toLowerCase()==='svg')&&!/ed-(line|arrow)/.test(el.className))
      out.push((i+1)+'\t箱から下にはみ出し '+el.scrollHeight+'>'+el.clientHeight+'px\t'+el.tagName+'.'+el.className+'\t'+t);
  });
 });
 var pre=document.createElement('pre');pre.id='CHECK_RESULT';pre.textContent=out.join('\n');document.body.appendChild(pre);
},300)});
</script></body>"""


def overflow_check(chrome: str, src: str, folder: Path) -> list[str]:
    tmp = folder / f".~check_{os.getpid()}.html"
    tmp.write_text(re.sub(r"</body>", lambda _m: OVERFLOW_JS, src, count=1, flags=re.I), encoding="utf-8")
    try:
        r = run_chrome(chrome, ["--window-size=1280,720", "--virtual-time-budget=3000", "--dump-dom", file_url(tmp)])
    finally:
        tmp.unlink(missing_ok=True)
    m = re.search(r'<pre id="CHECK_RESULT">(.*?)</pre>', r.stdout, re.S)
    if not m:
        return ["WARN はみ出し検出を実行できなかった"]
    lines = [l for l in htmlmod.unescape(m.group(1)).splitlines() if l.strip()]
    # 子要素の報告は親と重複しやすいので、ページ＋テキストでまとめる
    seen, out = set(), []
    for l in lines:
        key = l.split("\t")[0] + l.split("\t")[-1][:12]
        if key not in seen:
            seen.add(key)
            out.append("NG p." + l.replace("\t", "  "))
    return out or ["OK はみ出しなし"]


def parse_pages(spec: str | None, n: int) -> list[int]:
    if not spec:
        return list(range(1, n + 1))
    out = []
    for part in spec.split(","):
        a, _, b = part.partition("-")
        out += list(range(int(a), int(b or a) + 1))
    return [p for p in out if 1 <= p <= n]


def main() -> int:
    # Windows のコンソール（cp932）でも絵文字などで落ちないようにする
    for stream in (sys.stdout, sys.stderr):
        try:
            stream.reconfigure(encoding="utf-8", errors="replace")
        except (AttributeError, ValueError):
            pass
    ap = argparse.ArgumentParser()
    ap.add_argument("html")
    ap.add_argument("--out", help="スクリーンショットの出力先（既定：一時フォルダ）")
    ap.add_argument("--pages", help="スクリーンショットを撮るページ（例 3,5-7）")
    ap.add_argument("--no-shots", action="store_true")
    a = ap.parse_args()

    path = Path(a.html).expanduser().resolve()
    src = path.read_text(encoding="utf-8")
    print(f"== 点検: {path}")
    print("\n[1] 静的チェック")
    for m in static_checks(src):
        print("  " + m)

    chrome = find_chrome()
    if not chrome:
        print("\nChrome / Edge が見つからないので描画のチェックは省略（CHROME_PATH で指定できる）")
        return 1
    n = len(re.findall(r'<section[^>]*class="[^"]*\bslide\b', src))

    print("\n[2] はみ出し")
    for m in overflow_check(chrome, src, path.parent):
        print("  " + m)

    if not a.no_shots:
        out = Path(a.out).expanduser() if a.out else Path(tempfile.mkdtemp(prefix="slide-shots-"))
        out.mkdir(parents=True, exist_ok=True)
        pages = parse_pages(a.pages, n)
        for p in pages:
            run_chrome(chrome, ["--window-size=1280,720", "--virtual-time-budget=2000",
                                f"--screenshot={out / f's{p:02d}.png'}", file_url(path) + f"#{p}"])
        print(f"\n[3] スクリーンショット {len(pages)} 枚 → {out / 'sNN.png'}（Read で開いて目視確認）")

    print("\n[4] PDF 書き出し（エディターと同じ設定）")
    tmp = path.parent / f".~export_check_{os.getpid()}.html"
    tmp.write_text(re.sub(r"</head>", lambda _m: EXPORT_CSS + "</head>", src, count=1, flags=re.I), encoding="utf-8")
    pdf = Path(tempfile.mkdtemp(prefix="slide-pdf-")) / (path.stem + ".pdf")
    try:
        run_chrome(chrome, ["--virtual-time-budget=3000", "--no-pdf-header-footer", f"--print-to-pdf={pdf}", file_url(tmp)])
    finally:
        tmp.unlink(missing_ok=True)
    if not pdf.exists():
        print("  NG PDF が作成されなかった（エディターでも「PDFが作成されませんでした」になる）")
        print("     → カラー絵文字・等幅フォントの日本語代替・巨大な画像を疑う。ページを半分ずつに分けて原因のページを探す")
        return 1
    data = pdf.read_bytes()
    pages_pdf = len(re.findall(rb"/Type\s*/Page[^s]", data))
    size = len(data) / 1024 / 1024
    per = size / max(pages_pdf, 1)
    mark = "OK" if pages_pdf == n and per < 1.5 else "WARN"
    print(f"  {mark} {pages_pdf} ページ（スライド {n} 枚）・{size:.1f}MB（1 ページあたり {per*1024:.0f}KB）→ {pdf}")
    if per >= 1.5:
        print("     → 1 ページが重い。フォントの代替（Osaka-Mono など）・絵文字・画像を確認")
    return 0


if __name__ == "__main__":
    sys.exit(main())
