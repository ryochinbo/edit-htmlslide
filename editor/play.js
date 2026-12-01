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

function onKey(e) {
  if (e.ctrlKey || e.metaKey || e.altKey) return;
  if (e.key === 'l' || e.key === 'L') { e.preventDefault(); setLaser(!laserOn); return; }
  if (e.key === 'Escape' && laserOn) { e.preventDefault(); e.stopPropagation(); setLaser(false); }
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
  d.documentElement.addEventListener('pointerleave', () => laser.classList.remove('inside'));
  applyCursor();
  w.focus();
});
addEventListener('keydown', onKey, true);
addEventListener('pointermove', onMove, true);

if (file) {
  deck.src = fsUrl(file) + '?t=' + Date.now();
  setTimeout(() => showToast('L キーでレーザーポインター'), 600);
} else {
  document.body.innerHTML = '<p style="color:#fff;font:16px sans-serif;padding:24px">再生するファイルが指定されていません。エディターの「再生」から開いてください。</p>';
}
