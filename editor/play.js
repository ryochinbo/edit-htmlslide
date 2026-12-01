// スライドショー再生（エディターの「再生」から開く）
// スライドのHTMLをそのまま iframe で表示し、L キーでマウスをレーザーポインターに切り替える。
// ページ送りなどはスライド側のスクリプトがそのまま動く。
'use strict';

const deck = document.getElementById('deck');
const laser = document.getElementById('laser');
const toast = document.getElementById('toast');
const file = new URLSearchParams(location.search).get('file');
let laserOn = false, toastTimer = null;

// 絶対パス → このサーバーで配信するURL（editor.js の fsUrl と同じ）
const fsUrl = p => '/fs/' + p.replace(/\\/g, '/').replace(/^\/+/, '').split('/').map(encodeURIComponent).join('/');

function showToast(msg) {
  toast.textContent = msg;
  toast.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toast.classList.remove('show'), 1800);
}

// スライド側のカーソルを消す／戻す
function applyCursor() {
  const d = deck.contentDocument;
  if (!d?.head) return;
  let st = d.getElementById('play-laser-style');
  if (laserOn && !st) {
    st = d.createElement('style');
    st.id = 'play-laser-style';
    st.textContent = '*,*::before,*::after{cursor:none!important}';
    d.head.append(st);
  } else if (!laserOn && st) st.remove();
}

function setLaser(on) {
  laserOn = on;
  document.body.classList.toggle('laser', on);
  applyCursor();
  showToast(on ? 'レーザーポインター：オン（L でオフ）' : 'レーザーポインター：オフ');
}

// ---------------------------------------------------------------- ページ送り
// スライド（class="slide"）を1枚ずつ表示する。スライド側にページ送りの仕組みがなくても動くよう、
// 再生側で表示を切り替え、キー操作もこちらで受け取る（スライド側の操作と二重に動かないようにする）
let slides = [], cur = 0;
const PLAY_CSS = '.slide:not(.play-show){display:none!important}.slide.play-show.play-force{display:block!important}';

function setupSlides() {
  const d = deck.contentDocument;
  slides = [...d.querySelectorAll('.slide')].filter(s => !s.parentElement.closest('.slide'));
  if (slides.length < 2) { slides = []; return; }
  const st = d.createElement('style');
  st.id = 'play-nav-style';
  st.textContent = PLAY_CSS;
  d.head.append(st);
  const start = slides.findIndex(s => s.classList.contains('cur'));
  go(start < 0 ? 0 : start, false);
}
function go(i, notify = true) {
  if (!slides.length) return;
  const n = Math.max(0, Math.min(slides.length - 1, i));
  if (n === cur && notify && slides[n].classList.contains('play-show')) {
    if (i >= slides.length) showToast('最後のスライドです');
    else if (i < 0) showToast('最初のスライドです');
    return;
  }
  cur = n;
  slides.forEach((s, k) => {
    const on = k === cur;
    s.classList.toggle('play-show', on);
    s.classList.toggle('cur', on);        // cur で表示を切り替える形式のスライドにも合わせる
    s.classList.remove('play-force');
  });
  // スライド側のCSSで隠れたままなら、強制的に表示する
  if (deck.contentWindow.getComputedStyle(slides[cur]).display === 'none') slides[cur].classList.add('play-force');
  if (notify) showToast(`${cur + 1} / ${slides.length}`);
}
const NEXT = ['ArrowRight', 'ArrowDown', 'PageDown', ' ', 'Enter'], PREV = ['ArrowLeft', 'ArrowUp', 'PageUp', 'Backspace'];

function onKey(e) {
  if (e.ctrlKey || e.metaKey || e.altKey) return;
  const stop = () => { e.preventDefault(); e.stopImmediatePropagation(); };
  if (e.key === 'l' || e.key === 'L') { stop(); setLaser(!laserOn); return; }
  if (e.key === 'Escape' && laserOn) { stop(); setLaser(false); return; }
  if (!slides.length) return;
  if (NEXT.includes(e.key)) { stop(); go(cur + 1); }
  else if (PREV.includes(e.key)) { stop(); go(cur - 1); }
  else if (e.key === 'Home') { stop(); go(0); }
  else if (e.key === 'End') { stop(); go(slides.length - 1); }
}
// クリックで次へ（リンクやボタンの上は除く）
function onClick(e) {
  if (!slides.length || e.button !== 0 || e.target.closest?.('a,button,input,select,textarea,video,audio')) return;
  e.preventDefault(); e.stopImmediatePropagation();
  go(cur + 1);
}
// ホイールでも送る（連続して送りすぎないよう間隔をあける）
let wheelAt = 0;
function onWheel(e) {
  if (!slides.length || Math.abs(e.deltaY) < 20 || Date.now() - wheelAt < 500) return;
  wheelAt = Date.now();
  go(cur + Math.sign(e.deltaY));
}

function onMove(e) {
  // iframe は画面全体に置いているので、iframe 内の座標がそのまま画面の座標になる
  laser.style.transform = `translate(${e.clientX}px, ${e.clientY}px)`;
  laser.classList.add('inside');
}

deck.addEventListener('load', () => {
  const w = deck.contentWindow, d = deck.contentDocument;
  if (!d) return;
  if (d.title) document.title = d.title + ' - スライドショー';
  // キャプチャ段階で受け取り、スライド側のキー操作より先に L / Esc を処理する
  w.addEventListener('keydown', onKey, true);
  w.addEventListener('pointermove', onMove, true);
  w.addEventListener('click', onClick, true);
  w.addEventListener('wheel', onWheel, { capture: true, passive: true });
  d.documentElement.addEventListener('pointerleave', () => laser.classList.remove('inside'));
  setupSlides();
  applyCursor();
  w.focus();
});
addEventListener('keydown', onKey, true);
addEventListener('pointermove', onMove, true);

if (file) {
  deck.src = fsUrl(file) + '?t=' + Date.now();
  setTimeout(() => showToast(slides.length ? `${cur + 1} / ${slides.length}　← → でページ送り・L でレーザーポインター` : 'L キーでレーザーポインター'), 600);
} else {
  document.body.innerHTML = '<p style="color:#fff;font:16px sans-serif;padding:24px">再生するファイルが指定されていません。エディターの「再生」から開いてください。</p>';
}
