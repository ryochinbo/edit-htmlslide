// HTMLスライドエディター本体
// スライドHTMLをiframe(srcdoc)に読み込み、DOMを直接編集して書き戻す。
// 元のスクリプトは編集中だけ無効化し、保存時に元へ戻す。
'use strict';

const $ = s => document.querySelector(s);
const $$ = s => [...document.querySelectorAll(s)];
const SW = 1280, SH = 720;        // スライドの論理サイズ
const THUMB_W = 192;              // サムネイル幅
const stage = $('#stage'), hit = $('#hitLayer'), selBox = $('#selBox'), hoverBox = $('#hoverBox'), shield = $('#dragShield');

// S.sel は主に操作する要素（最後にクリックした要素）、S.sels は選択中の要素すべて（S.sel を含む）
const S = {
  file: null, doc: null, win: null, slides: [], cur: 0,
  sel: null, sels: [], editing: null, savedRange: null, scale: 1,
  undo: [], redo: [], coalesce: { key: null, t: 0 },
  dirty: false, clipboard: null, imageMode: 'insert',
};

// 編集中だけiframeに差し込むCSS（保存時に除去）
const EDITOR_CSS = `
html,body{background:#e4e4e7!important;overflow:hidden!important}
.slide{display:none!important}
.slide.ed-show{display:block!important;box-shadow:0 4px 24px rgba(0,0,0,.18)}
.nav,.hint{display:none!important}
[contenteditable="true"]{outline:none;cursor:text}
`;
const THUMB_CSS = `
html,body{overflow:hidden!important;background:#fff!important}
.slide{display:none!important}
.slide.ed-show{display:block!important}
:root{--scale:${THUMB_W / SW}}
.nav,.hint{display:none!important}
`;

// リボンのアイコン（20×20、線は currentColor）
const ICONS = {
  open: '<path d="M2.5 5.5v9a1 1 0 0 0 1 1h13a1 1 0 0 0 1-1v-7a1 1 0 0 0-1-1h-7L8 4.5H3.5a1 1 0 0 0-1 1z"/>',
  save: '<path d="M4 3h9.5L17 6.5V16a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1z"/><path d="M6.5 3v4h6V3"/><rect x="6" y="11" width="8" height="6"/>',
  saveAs: '<path d="M10 17H4a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1h9.5L17 6.5V9"/><path d="M6.5 3v4h6V3"/><path d="M12 18.5l.5-2.5 4.5-4.5 2 2-4.5 4.5z"/>',
  export: '<path d="M10 12.5V3"/><path d="M6.5 6.5 10 3l3.5 3.5"/><path d="M4 10.5V16a1 1 0 0 0 1 1h10a1 1 0 0 0 1-1v-5.5"/>',
  play: '<path d="M6.5 4.5 15.5 10l-9 5.5z" fill="currentColor"/>',
  undo: '<path d="M7.5 4.5 4 8l3.5 3.5"/><path d="M4 8h8a4 4 0 0 1 0 8H9"/>',
  redo: '<path d="M12.5 4.5 16 8l-3.5 3.5"/><path d="M16 8H8a4 4 0 0 0 0 8h3"/>',
  paste: '<rect x="4" y="4" width="12" height="13.5" rx="1"/><rect x="7" y="2.5" width="6" height="3" rx="1" fill="white"/><path d="M7 10h6M7 13h4"/>',
  cut: '<circle cx="6" cy="14.5" r="2.5"/><circle cx="14" cy="14.5" r="2.5"/><path d="M7.5 12.5 14 3M12.5 12.5 6 3"/>',
  copy: '<rect x="7" y="7" width="10" height="10" rx="1"/><path d="M13 7V4a1 1 0 0 0-1-1H4a1 1 0 0 0-1 1v8a1 1 0 0 0 1 1h3"/>',
  dup: '<rect x="3" y="3" width="10" height="10" rx="1"/><rect x="7" y="7" width="10" height="10" rx="1" fill="white"/><path d="M12 9.5v5M9.5 12h5"/>',
  trash: '<path d="M3.5 5.5h13"/><path d="M8 5.5v-2h4v2"/><path d="M5 5.5l.8 11a1 1 0 0 0 1 .9h6.4a1 1 0 0 0 1-.9l.8-11"/><path d="M8.5 8.5v6M11.5 8.5v6"/>',
  selectAll: '<rect x="2.5" y="2.5" width="15" height="15" rx="1" stroke-dasharray="2 2"/><rect x="6" y="6" width="8" height="8" fill="currentColor" fill-opacity=".2"/>',
  sizeUp: '<path d="M2.5 16 7 4h1l4.5 12M4.2 12h6.6"/><path d="M14 7.5l2.5-2.5L19 7.5"/>',
  sizeDown: '<path d="M2.5 16 7 4h1l4.5 12M4.2 12h6.6"/><path d="M14 5l2.5 2.5L19 5"/>',
  textColor: '<path d="M5.5 14 9.5 3.5h1l4 10.5M7 10.5h6"/>',
  fill: '<path d="M4 8.5 9 3.5l5.5 5.5-5 5a1 1 0 0 1-1.4 0L4 9.9a1 1 0 0 1 0-1.4z"/><path d="M4.3 9h10"/><path d="M16.5 10.5s1.5 1.7 1.5 2.7a1.5 1.5 0 0 1-3 0c0-1 1.5-2.7 1.5-2.7z" fill="currentColor"/>',
  lineColor: '<path d="M4.5 14l.8-3.3L13 3l2.5 2.5-7.7 7.7z"/><path d="M11.5 4.5 14 7"/>',
  lineWidth: '<path d="M3 4.5h14" stroke-width="1"/><path d="M3 9.5h14" stroke-width="2"/><path d="M3 15h14" stroke-width="3.4"/>',
  lineHeight: '<path d="M9 4.5h8M9 8.5h8M9 12.5h8M9 16.5h8"/><path d="M4.5 3v14M2.5 5l2-2 2 2M2.5 15l2 2 2-2"/>',
  tLeft: '<path d="M3 4.5h14M3 8.5h9M3 12.5h14M3 16.5h9"/>',
  tCenter: '<path d="M3 4.5h14M5.5 8.5h9M3 12.5h14M5.5 16.5h9"/>',
  tRight: '<path d="M3 4.5h14M8 8.5h9M3 12.5h14M8 16.5h9"/>',
  tJustify: '<path d="M3 4.5h14M3 8.5h14M3 12.5h14M3 16.5h14"/>',
  zFront: '<rect x="2.5" y="2.5" width="8" height="8" rx="1"/><rect x="9.5" y="9.5" width="8" height="8" rx="1"/><rect x="6" y="6" width="8" height="8" rx="1" fill="currentColor"/>',
  zBack: '<rect x="6" y="6" width="8" height="8" rx="1" fill="currentColor"/><rect x="2.5" y="2.5" width="8" height="8" rx="1" fill="white"/><rect x="9.5" y="9.5" width="8" height="8" rx="1" fill="white"/>',
  zForward: '<rect x="3" y="3" width="9" height="9" rx="1"/><rect x="8" y="8" width="9" height="9" rx="1" fill="currentColor"/>',
  zBackward: '<rect x="3" y="3" width="9" height="9" rx="1" fill="currentColor"/><rect x="8" y="8" width="9" height="9" rx="1" fill="white"/>',
  aLeft: '<path d="M3 2.5v15"/><rect x="5.5" y="4.5" width="10" height="4" rx=".5" fill="currentColor" fill-opacity=".2"/><rect x="5.5" y="11.5" width="6" height="4" rx=".5" fill="currentColor" fill-opacity=".2"/>',
  aCenter: '<path d="M10 2v16"/><rect x="4" y="4.5" width="12" height="4" rx=".5" fill="currentColor" fill-opacity=".2"/><rect x="6.5" y="11.5" width="7" height="4" rx=".5" fill="currentColor" fill-opacity=".2"/>',
  aRight: '<path d="M17 2.5v15"/><rect x="4.5" y="4.5" width="10" height="4" rx=".5" fill="currentColor" fill-opacity=".2"/><rect x="8.5" y="11.5" width="6" height="4" rx=".5" fill="currentColor" fill-opacity=".2"/>',
  aTop: '<path d="M2.5 3h15"/><rect x="4.5" y="5.5" width="4" height="10" rx=".5" fill="currentColor" fill-opacity=".2"/><rect x="11.5" y="5.5" width="4" height="6" rx=".5" fill="currentColor" fill-opacity=".2"/>',
  aMiddle: '<path d="M2 10h16"/><rect x="4.5" y="4" width="4" height="12" rx=".5" fill="currentColor" fill-opacity=".2"/><rect x="11.5" y="6.5" width="4" height="7" rx=".5" fill="currentColor" fill-opacity=".2"/>',
  aBottom: '<path d="M2.5 17h15"/><rect x="4.5" y="4.5" width="4" height="10" rx=".5" fill="currentColor" fill-opacity=".2"/><rect x="11.5" y="8.5" width="4" height="6" rx=".5" fill="currentColor" fill-opacity=".2"/>',
  distH: '<path d="M2.5 2.5v15M17.5 2.5v15"/><rect x="5" y="6" width="3" height="8" rx=".5" fill="currentColor" fill-opacity=".2"/><rect x="12" y="4" width="3" height="12" rx=".5" fill="currentColor" fill-opacity=".2"/>',
  distV: '<path d="M2.5 2.5h15M2.5 17.5h15"/><rect x="6" y="5" width="8" height="3" rx=".5" fill="currentColor" fill-opacity=".2"/><rect x="4" y="12" width="12" height="3" rx=".5" fill="currentColor" fill-opacity=".2"/>',
  attachR: '<rect x="2" y="6" width="8" height="11" rx=".5" fill="currentColor" fill-opacity=".35"/><rect x="10" y="6" width="8" height="7" rx=".5"/><path d="M17.5 3h-5M14 1.5 12.5 3 14 4.5"/>',
  attachL: '<rect x="10" y="6" width="8" height="11" rx=".5" fill="currentColor" fill-opacity=".35"/><rect x="2" y="6" width="8" height="7" rx=".5"/><path d="M2.5 3h5M6 1.5 7.5 3 6 4.5"/>',
  attachB: '<rect x="6" y="2" width="11" height="8" rx=".5" fill="currentColor" fill-opacity=".35"/><rect x="6" y="10" width="7" height="8" rx=".5"/><path d="M3 17.5v-5M1.5 14 3 12.5 4.5 14"/>',
  attachT: '<rect x="6" y="10" width="11" height="8" rx=".5" fill="currentColor" fill-opacity=".35"/><rect x="6" y="2" width="7" height="8" rx=".5"/><path d="M3 2.5v5M1.5 6 3 7.5 4.5 6"/>',
  rotR: '<path d="M16 10.5a6 6 0 1 1-2.2-4.7"/><path d="M14.5 2v4h-4"/>',
  rotL: '<path d="M4 10.5a6 6 0 1 0 2.2-4.7"/><path d="M5.5 2v4h4"/>',
  flipH: '<path d="M10 2v16" stroke-dasharray="2 1.6"/><path d="M8 5 3 15h5z"/><path d="M12 5l5 10h-5z" fill="currentColor"/>',
  flipV: '<path d="M2 10h16" stroke-dasharray="2 1.6"/><path d="M5 8l10-5v5z"/><path d="M5 12l10 5v-5z" fill="currentColor"/>',
  group: '<rect x="2" y="2" width="16" height="16" rx="1" stroke-dasharray="2 1.6"/><rect x="5" y="5" width="6" height="6" fill="currentColor" fill-opacity=".2"/><rect x="9" y="9" width="6" height="6" fill="white"/>',
  ungroup: '<rect x="2.5" y="2.5" width="7" height="7" fill="currentColor" fill-opacity=".2"/><rect x="10.5" y="10.5" width="7" height="7"/><path d="M12 2.5h5.5V8M2.5 12v5.5H8" stroke-dasharray="1.6 1.6"/>',
  parent: '<rect x="2.5" y="2.5" width="15" height="15" rx="1"/><rect x="7" y="7" width="6" height="6" stroke-dasharray="1.6 1.6"/><path d="M5 5l2 2"/>',
  editText: '<path d="M3.5 17h13"/><path d="M6 14l.6-2.8L13.5 4.3l2.2 2.2-6.9 6.9z"/>',
  eraser: '<path d="M8.5 16.5 3.6 11.6a1 1 0 0 1 0-1.4l6.6-6.6a1 1 0 0 1 1.4 0l4.8 4.8a1 1 0 0 1 0 1.4l-7 6.7zM8.5 16.5h8"/><path d="M6.5 8.5l5 5"/>',
  insText: '<rect x="2.5" y="3.5" width="15" height="13" rx="1" stroke-dasharray="2 1.6"/><path d="M6.5 7h7M10 7v6.5"/>',
  rect: '<rect x="3" y="5" width="14" height="10"/>',
  round: '<rect x="3" y="5" width="14" height="10" rx="3"/>',
  ellipse: '<ellipse cx="10" cy="10" rx="7.5" ry="5.5"/>',
  tri: '<path d="M10 3.5 17.5 16h-15z"/>',
  line: '<path d="M3.5 16.5 16.5 3.5"/>',
  arrow: '<path d="M3.5 16.5 15.5 4.5M9.5 4h6.5v6.5"/>',
  image: '<rect x="2.5" y="3.5" width="15" height="13" rx="1"/><circle cx="7" cy="8" r="1.6"/><path d="M2.5 14.5 7.5 10l3.5 3 2.5-2 4 3.5"/>',
  slideAdd: '<rect x="2.5" y="4" width="15" height="11" rx="1"/><path d="M10 7v5M7.5 9.5h5"/>',
  slideTitle: '<rect x="2.5" y="4" width="15" height="11" rx="1"/><path d="M5.5 7.5h9" stroke-width="2.2"/><path d="M5.5 11h6"/>',
  slideDup: '<rect x="2.5" y="6.5" width="12" height="9" rx="1"/><path d="M5.5 4h11a1 1 0 0 1 1 1v7.5"/>',
  slideDel: '<rect x="2.5" y="4" width="15" height="11" rx="1"/><path d="M8 7.5l4 4M12 7.5l-4 4"/>',
  slideBg: '<rect x="2.5" y="3" width="15" height="10" rx="1" fill="currentColor" fill-opacity=".18"/>',
  up: '<path d="M10 16V4M5.5 8.5 10 4l4.5 4.5"/>',
  down: '<path d="M10 4v12M5.5 11.5 10 16l4.5-4.5"/>',
};
const iconSvg = name => `<svg viewBox="0 0 20 20" aria-hidden="true">${ICONS[name] || ''}</svg>`;
const IS_MAC = /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent);

// ---------------------------------------------------------------- ユーティリティ
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const cs = el => S.win.getComputedStyle(el);
const curSlide = () => S.slides[S.cur];
const round1 = v => Math.round(v * 10) / 10;

function toHex(color) {
  const m = String(color).match(/rgba?\(([^)]+)\)/);
  if (!m) return /^#[0-9a-f]{6}$/i.test(color) ? color : '#000000';
  const [r, g, b] = m[1].split(/[ ,/]+/).map(Number);
  return '#' + [r, g, b].map(v => clamp(Math.round(v) || 0, 0, 255).toString(16).padStart(2, '0')).join('');
}
const isTransparent = c => /rgba\(.*,\s*0\)$/.test(c) || c === 'transparent';

function setStatus(msg, kind = '') {
  const el = $('#status');
  el.textContent = msg; el.className = kind; el.title = msg;
}

function markDirty() {
  if (!S.dirty) { S.dirty = true; document.title = '● ' + document.title.replace(/^● /, ''); }
  setStatus('未保存の変更があります', 'dirty');
}

// ---------------------------------------------------------------- 読み込み
// 絶対パス → このサーバーで配信するURL（/fs/C%3A/Users/...）
function fsUrl(p) {
  return '/fs/' + p.replace(/\\/g, '/').replace(/^\/+/, '').split('/').map(encodeURIComponent).join('/');
}
const baseName = p => p.split(/[\\/]/).pop();
const dirName = p => p.replace(/[\\/][^\\/]*$/, '');

// 最近使ったファイル（このブラウザにだけ保存）
function getRecent() {
  try { return JSON.parse(localStorage.getItem('ed-recent') || '[]'); } catch { return []; }
}
function addRecent(p) {
  const list = [p, ...getRecent().filter(x => x.toLowerCase() !== p.toLowerCase())].slice(0, 12);
  try { localStorage.setItem('ed-recent', JSON.stringify(list)); } catch { /* 保存できなくても動作に支障なし */ }
}
function removeRecent(p) {
  try { localStorage.setItem('ed-recent', JSON.stringify(getRecent().filter(x => x !== p))); } catch { /* 同上 */ }
}

async function fileExists(p) {
  try { return (await (await fetch('/api/exists?path=' + encodeURIComponent(p))).json()); } catch { return { exists: false }; }
}

async function init() {
  bindUI();
  try {
    S.info = await (await fetch('/api/info')).json();
  } catch {
    setStatus('サーバーに接続できません。エディター起動.bat から起動してください', 'err');
    return;
  }
  // 開くファイル：URL指定 → 最近使ったファイル → ファイル選択画面
  const candidates = [new URLSearchParams(location.search).get('file'), ...getRecent()].filter(Boolean);
  for (const c of candidates) {
    const r = await fileExists(c);
    if (r.exists) { await loadFile(r.path); return; }
  }
  setStatus('「開く」から編集するHTMLを選んでください');
  openFileDialog();
}

async function loadFile(file) {
  setStatus('読み込み中…');
  let res;
  try { res = await fetch(fsUrl(file) + '?t=' + Date.now()); } catch { res = null; }
  if (!res || !res.ok) { setStatus('読み込みに失敗しました: ' + file, 'err'); removeRecent(file); return false; }
  const d = new DOMParser().parseFromString(await res.text(), 'text/html');
  if (!d.querySelector('.slide')) {
    if (!confirm(`「${baseName(file)}」には class="slide" のページが見つかりません。\nこのエディターで編集できない形式の可能性があります。開きますか？`)) {
      setStatus(S.file ? '読み込み完了' : '「開く」から編集するHTMLを選んでください');
      return false;
    }
  }

  // 元のスクリプトを無効化（ページ送り等が編集操作と衝突するため）
  d.querySelectorAll('script').forEach(s => {
    s.setAttribute('data-ed-type', s.hasAttribute('type') ? s.getAttribute('type') : '__none__');
    s.setAttribute('type', 'text/x-ed-disabled');
  });
  // 「書式をリセット」で戻せるよう、元のインラインスタイルを控えておく
  d.querySelectorAll('[style]').forEach(el => el.setAttribute('data-ed-orig-style', el.getAttribute('style')));
  const base = d.createElement('base'); base.id = 'ed-base'; base.href = new URL(fsUrl(file), location.origin).href;
  d.head.prepend(base);
  const st = d.createElement('style'); st.id = 'ed-style'; st.textContent = EDITOR_CSS; d.head.append(st);
  const sc = d.createElement('style'); sc.id = 'ed-scale'; d.head.append(sc);

  await new Promise(resolve => { stage.onload = resolve; stage.srcdoc = '<!doctype html>\n' + d.documentElement.outerHTML; });
  Object.assign(S, { file, doc: stage.contentDocument, win: stage.contentWindow, undo: [], redo: [], sel: null, sels: [], editing: null, dirty: false });
  bindFrame();
  collectSlides();
  fitStage();
  showSlide(0);
  renderThumbs();
  document.title = 'HTMLスライドエディター - ' + baseName(file);
  history.replaceState(null, '', '?file=' + encodeURIComponent(file));
  $('#fileName').textContent = baseName(file);
  $('#fileName').title = file;
  addRecent(file);
  setStatus('読み込み完了');
  // 画像の読み込み後に枠を合わせ直す
  S.win.addEventListener('load', updateOverlay);
  return true;
}

// ---------------------------------------------------------------- ファイルを開く画面
const OD = { dir: null, parent: null, selected: null };

function sideItem(label, sub, onClick) {
  const b = document.createElement('button');
  b.type = 'button';
  b.className = 'side-item';
  b.textContent = label;
  if (sub) { const s = document.createElement('small'); s.textContent = sub; b.append(s); }
  b.title = sub || label;
  b.onclick = onClick;
  return b;
}

// mode: 'open'（ファイルを開く）/ 'save'（名前を付けて保存）
async function openFileDialog(mode = 'open') {
  if (mode === 'save' && !S.doc) return;
  if (mode === 'save') exitEdit();
  const dlg = $('#openDlg');
  const save = mode === 'save';
  OD.mode = mode;
  OD.selected = null;
  $('#openTitle').textContent = save ? '名前を付けて保存' : 'ファイルを開く';
  $('#openOk').textContent = save ? '保存' : '開く';
  $('#openNote').textContent = save
    ? '保存先のフォルダを選び、ファイル名を入力してください。別のフォルダに保存すると、使っている画像なども一緒にコピーします。'
    : 'HTMLファイルとフォルダのみ表示。ダブルクリックで開きます。';
  $('#saveRow').hidden = !save;
  if (save) $('#saveNameInput').value = baseName(S.file);
  updateOkButton();
  // 最近使ったファイル（保存時はそのフォルダへ移動）
  const recent = $('#openRecent');
  recent.innerHTML = '';
  const list = getRecent();
  if (!list.length) recent.innerHTML = '<div class="note" style="padding:4px 8px">まだありません</div>';
  list.forEach(p => recent.append(sideItem(baseName(p), dirName(p), () => (OD.mode === 'save' ? browse(dirName(p)) : tryOpen(p)))));
  // 場所とドライブ
  try {
    const { places, drives } = await (await fetch('/api/places')).json();
    $('#openPlaces').replaceChildren(...places.map(pl => sideItem(pl.name, null, () => browse(pl.path))));
    $('#openDrives').replaceChildren(...drives.map(d => sideItem(d, null, () => browse(d))));
    $('#drivesTitle').hidden = !drives.length;
  } catch { /* 場所が取れなくても一覧からたどれる */ }
  $('#openNative').hidden = S.info && !S.info.isWin;
  if (!dlg.open) dlg.showModal();
  await browse(S.file ? dirName(S.file) : (OD.dir ?? S.info?.defaultDir ?? ''));
  if (save) { const inp = $('#saveNameInput'); inp.focus(); inp.setSelectionRange(0, inp.value.replace(/\.html?$/i, '').length); }
}

function updateOkButton() {
  $('#openOk').disabled = OD.mode === 'save'
    ? !OD.dir || !$('#saveNameInput').value.trim()
    : !OD.selected;
}

// 保存ダイアログの「保存」：入力された名前で現在のフォルダに保存
function saveTargetPath() {
  let name = $('#saveNameInput').value.trim().replace(/^"|"$/g, '');
  if (!name) return null;
  if (!/\.html?$/i.test(name)) name += '.html';
  if (/^[A-Za-z]:[\\/]|^[\\/]/.test(name)) return name;          // フルパスが入力された場合
  const sep = S.info?.sep || '/';
  return OD.dir.replace(/[\\/]+$/, '') + sep + name;
}

async function doSaveAs(target, overwrite = false) {
  if (!target) return false;
  if (!/\.html?$/i.test(target)) target += '.html';
  exitEdit();
  setStatus('保存中…');
  let r;
  try {
    r = await (await fetch('/api/saveas', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ from: S.file, to: target, html: exportHtml(), overwrite }),
    })).json();
    if (r.exists) {
      if (!confirm(`「${baseName(r.path)}」は既にあります。上書きしますか？`)) { setStatus('保存を中止しました'); return false; }
      return doSaveAs(target, true);
    }
    if (!r.ok) throw new Error(r.error);
  } catch (err) {
    setStatus('保存に失敗しました: ' + err.message, 'err');
    alert('保存に失敗しました: ' + err.message);
    return false;
  }
  $('#openDlg').close();
  if (r.rewritten > 0) {
    // 画像などの参照パスを書き換えたので、保存したファイルを開き直す
    S.dirty = false;
    await loadFile(r.path);
  } else {
    S.file = r.path;
    S.dirty = false;
    S.doc.getElementById('ed-base').href = new URL(fsUrl(r.path), location.origin).href;
    document.title = 'HTMLスライドエディター - ' + baseName(r.path);
    history.replaceState(null, '', '?file=' + encodeURIComponent(r.path));
    $('#fileName').textContent = baseName(r.path);
    $('#fileName').title = r.path;
    addRecent(r.path);
  }
  const notes = [];
  if (r.copied) notes.push(`画像など${r.copied}件をコピー`);
  if (r.rewritten) notes.push(`参照パス${r.rewritten}件を調整`);
  setStatus(`「${baseName(r.path)}」に保存しました` + (notes.length ? `（${notes.join('、')}）` : ''), 'ok');
  if (r.missing?.length) alert('次のファイルは見つからない、またはコピーできませんでした。保存先で表示されない可能性があります:\n' + r.missing.slice(0, 15).join('\n'));
  return true;
}

async function browse(dir) {
  const box = $('#openList');
  box.innerHTML = '<div class="fs-empty">読み込み中…</div>';
  let r;
  try {
    r = await (await fetch('/api/ls?dir=' + encodeURIComponent(dir || ''))).json();
    if (r.error) throw new Error(r.error);
  } catch (err) {
    box.innerHTML = '';
    const msg = document.createElement('div'); msg.className = 'fs-empty';
    msg.textContent = 'フォルダを開けません: ' + err.message;
    box.append(msg);
    return;
  }
  Object.assign(OD, { dir: r.dir, parent: r.parent, selected: null });
  updateOkButton();
  $('#openPathInput').value = r.dir || 'PC（ドライブ一覧）';
  $('#openUp').disabled = r.parent == null;
  box.innerHTML = '';
  if (!r.entries.length) box.innerHTML = '<div class="fs-empty">HTMLファイルもフォルダもありません</div>';
  for (const e of r.entries) {
    const row = document.createElement('div');
    row.className = 'fs-row ' + e.type;
    row.innerHTML = `<span class="ic">${e.type === 'dir' ? '📁' : '📄'}</span><span class="nm"></span><span class="dt"></span>`;
    row.querySelector('.nm').textContent = e.name;
    if (e.mtime) row.querySelector('.dt').textContent = new Date(e.mtime).toLocaleString();
    row.onclick = () => {
      box.querySelectorAll('.sel').forEach(n => n.classList.remove('sel'));
      row.classList.add('sel');
      OD.selected = e;
      if (OD.mode === 'save' && e.type === 'html') $('#saveNameInput').value = e.name;
      updateOkButton();
    };
    row.ondblclick = () => {
      if (e.type === 'dir') browse(e.path);
      else if (OD.mode === 'save') doSaveAs(e.path);
      else tryOpen(e.path);
    };
    box.append(row);
  }
}

async function tryOpen(p) {
  if (S.dirty && !confirm('未保存の変更があります。破棄して別のファイルを開きますか？')) return;
  const r = await fileExists(p);
  if (!r.exists) { alert('ファイルが見つかりません:\n' + p); removeRecent(p); openFileDialog(); return; }
  if (await loadFile(r.path)) $('#openDlg').close();
}

async function pickNative() {
  const btn = $('#openNative');
  btn.disabled = true;
  btn.textContent = 'ダイアログを表示中…（タスクバーも確認してください）';
  try {
    const save = OD.mode === 'save';
    const r = await (await fetch('/api/pick', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ initialDir: OD.dir || '', mode: OD.mode, fileName: save ? $('#saveNameInput').value : '' }),
    })).json();
    if (r.error) throw new Error(r.error);
    // Windowsの保存ダイアログは上書き確認済み
    if (r.path) await (save ? doSaveAs(r.path, true) : tryOpen(r.path));
  } catch (err) {
    alert(err.message);
  } finally {
    btn.disabled = false;
    btn.textContent = 'Windowsのダイアログで選ぶ…';
  }
}

function collectSlides() {
  S.slides = [...S.doc.querySelectorAll('.slide')].filter(s => !s.parentElement.closest('.slide'));
}

function fitStage() {
  if (!S.doc) return;
  const r = $('#stageWrap').getBoundingClientRect();
  S.scale = Math.max(0.1, Math.min((r.width - 48) / SW, (r.height - 60) / SH));
  S.doc.getElementById('ed-scale').textContent = `:root{--scale:${S.scale}}`;
  requestAnimationFrame(updateOverlay);
}

function showSlide(i) {
  if (!S.slides.length) return;
  exitEdit();
  S.cur = clamp(i, 0, S.slides.length - 1);
  S.slides.forEach((s, k) => s.classList.toggle('ed-show', k === S.cur));
  $$('.thumb').forEach((t, k) => t.classList.toggle('active', k === S.cur));
  $$('.thumb')[S.cur]?.scrollIntoView({ block: 'nearest' });
  select(null);
}

// ---------------------------------------------------------------- 書き出し用HTML
// opts.thumb: サムネイル用（指定スライドのみ表示、スクリプト除去）
// opts.only : 1始まりのページ番号配列。これ以外のスライドを削除する
function exportHtml(opts = {}) {
  const thumb = opts.thumb ?? null;
  const root = S.doc.documentElement.cloneNode(true);
  root.querySelector('#ed-style')?.remove();
  root.querySelector('#ed-scale')?.remove();
  if (thumb === null) root.querySelector('#ed-base')?.remove();
  root.querySelectorAll('[contenteditable]').forEach(n => { n.removeAttribute('contenteditable'); n.removeAttribute('spellcheck'); });
  root.querySelectorAll('[data-ed-orig-style]').forEach(n => n.removeAttribute('data-ed-orig-style'));
  root.querySelectorAll('script[data-ed-type]').forEach(s => {
    if (thumb !== null) { s.remove(); return; }
    const t = s.getAttribute('data-ed-type');
    s.removeAttribute('data-ed-type');
    if (t === '__none__') s.removeAttribute('type'); else s.setAttribute('type', t);
  });
  let slides = [...root.querySelectorAll('.slide')].filter(s => !s.parentElement.closest('.slide'));
  const usesCur = slides.some(s => s.classList.contains('cur'));
  slides.forEach(s => s.classList.remove('ed-show', 'cur'));
  if (opts.only) {
    slides = slides.filter((s, i) => opts.only.includes(i + 1) || (s.remove(), false));
  }
  // 最初のスライドだけを表示中(cur)にする（元のスクリプトの前提に合わせる）
  if (usesCur && slides[0]) slides[0].classList.add('cur');
  if (thumb !== null) {
    const st = root.ownerDocument.createElement('style');
    st.textContent = THUMB_CSS;
    root.querySelector('head').append(st);
    slides[thumb]?.classList.add('ed-show');
  }
  root.querySelectorAll('[class=""]').forEach(n => n.removeAttribute('class'));
  root.querySelectorAll('[style=""]').forEach(n => n.removeAttribute('style'));
  return '<!doctype html>\n' + root.outerHTML + '\n';
}

// ---------------------------------------------------------------- サムネイル
function renderThumbs() {
  const box = $('#thumbs');
  box.innerHTML = '';
  S.slides.forEach((_, i) => {
    const t = document.createElement('div');
    t.className = 'thumb' + (i === S.cur ? ' active' : '');
    t.innerHTML = `<div class="num">${i + 1}</div><div class="frame"><iframe tabindex="-1" loading="lazy"></iframe></div>`;
    t.onclick = () => showSlide(i);
    box.append(t);
    updateThumb(i);
  });
}
function updateThumb(i) {
  const f = $$('.thumb iframe')[i];
  if (f) f.srcdoc = exportHtml({ thumb: i });
}
let thumbTimer = null;
function scheduleThumb() {
  clearTimeout(thumbTimer);
  const i = S.cur;
  thumbTimer = setTimeout(() => updateThumb(i), 500);
}

// 変更があったときの共通処理
function changed() {
  markDirty();
  scheduleThumb();
  updateOverlay();
}

// ---------------------------------------------------------------- 履歴（元に戻す）
function snapshot() {
  return { html: S.doc.body.innerHTML, cur: S.cur, paths: S.sels.map(pathOf), primary: S.sels.indexOf(S.sel) };
}
function pathOf(el) {
  if (!el) return null;
  const p = [];
  while (el && el !== S.doc.body) { p.unshift([...el.parentElement.children].indexOf(el)); el = el.parentElement; }
  return p;
}
function fromPath(p) {
  if (!p) return null;
  let el = S.doc.body;
  for (const i of p) { el = el?.children[i]; }
  return el || null;
}
// key が同じ操作が1秒以内に続く場合は1つの履歴にまとめる（色のドラッグ等）
function pushHistory(key = null) {
  const now = Date.now();
  if (key && S.coalesce.key === key && now - S.coalesce.t < 1000) { S.coalesce.t = now; return; }
  S.coalesce = { key, t: now };
  S.undo.push(snapshot());
  if (S.undo.length > 200) S.undo.shift();
  S.redo = [];
}
function restore(snap) {
  S.editing = null; S.savedRange = null;
  hit.style.pointerEvents = '';
  S.doc.body.innerHTML = snap.html;
  S.doc.querySelectorAll('[contenteditable]').forEach(n => { n.removeAttribute('contenteditable'); n.removeAttribute('spellcheck'); });
  collectSlides();
  S.cur = clamp(snap.cur, 0, S.slides.length - 1);
  S.slides.forEach((s, k) => s.classList.toggle('ed-show', k === S.cur));
  renderThumbs();
  S.coalesce = { key: null, t: 0 };
  const els = (snap.paths || []).map(fromPath);
  setSelection(els.filter(Boolean), els[snap.primary]);
  markDirty();
}
function undo() {
  exitEdit();
  if (!S.undo.length) return;
  S.redo.push(snapshot());
  restore(S.undo.pop());
}
function redo() {
  exitEdit();
  if (!S.redo.length) return;
  S.undo.push(snapshot());
  restore(S.redo.pop());
}

// ---------------------------------------------------------------- 選択と枠表示
function select(el) { setSelection(el ? [el] : []); }
// 複数選択。primary を省略すると最後の要素が主になる
function setSelection(list, primary) {
  S.sels = [...new Set(list.filter(Boolean))];
  S.sel = primary && S.sels.includes(primary) ? primary : S.sels[S.sels.length - 1] || null;
  hoverBox.hidden = true;
  updateOverlay();
  updatePanel();
}
function toggleSelect(el) {
  if (S.sels.includes(el)) setSelection(S.sels.filter(x => x !== el));
  else setSelection([...S.sels, el], el);
}
// 文書内の順番に並べる
const ordered = list => [...list].sort((a, b) => (a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1));
// 選択対象にできる要素か（表示されていて大きさがあるもの）
function selectable(el) {
  if (el.matches('script,style,template,link,meta')) return false;
  const r = el.getBoundingClientRect();
  return r.width > 0 && r.height > 0 && cs(el).visibility !== 'hidden';
}
function unionCoords(list) {
  const cs_ = list.map(slideCoords);
  const x = Math.min(...cs_.map(c => c.x)), y = Math.min(...cs_.map(c => c.y));
  return { x, y, w: Math.max(...cs_.map(c => c.x + c.w)) - x, h: Math.max(...cs_.map(c => c.y + c.h)) - y };
}

function frameRect() { return stage.getBoundingClientRect(); }
function screenRect(el) {
  const r = el.getBoundingClientRect(), f = frameRect();
  return { x: r.left + f.left, y: r.top + f.top, w: r.width, h: r.height };
}
// スライド左上を原点とした論理座標（px）
function slideCoords(el) {
  const r = el.getBoundingClientRect(), s = curSlide().getBoundingClientRect();
  return { x: (r.left - s.left) / S.scale, y: (r.top - s.top) / S.scale, w: r.width / S.scale, h: r.height / S.scale };
}
function placeBox(box, r) {
  Object.assign(box.style, { left: r.x + 'px', top: r.y + 'px', width: r.w + 'px', height: r.h + 'px' });
  box.hidden = false;
}

function describe(el) {
  if (el.classList.contains('ed-group')) return 'グループ';
  if (el.classList.contains('ed-shape')) {
    const kind = [...el.classList].find(c => c.startsWith('ed-') && c !== 'ed-shape')?.slice(3);
    return { text: 'テキスト', rect: '四角形', round: '角丸四角形', ellipse: '楕円', triangle: '三角形', line: '直線', arrow: '矢印' }[kind] || '図形';
  }
  if (el.tagName === 'IMG') return '画像';
  const cls = [...el.classList].filter(c => !c.startsWith('ed-'))[0];
  return el.tagName.toLowerCase() + (cls ? '.' + cls : '');
}

function updateOverlay() {
  S.sels = S.sels.filter(e => e.isConnected);
  if (S.sel && !S.sel.isConnected) S.sel = S.sels[S.sels.length - 1] || null;
  const mb = $('#multiBoxes');
  const multi = S.sels.length > 1;
  if (!S.sel || !S.doc) { selBox.hidden = true; mb.replaceChildren(); return; }
  selBox.classList.toggle('editing', !!S.editing);
  selBox.classList.toggle('multi', multi);
  if (multi) {
    const rs = S.sels.map(screenRect);
    const x = Math.min(...rs.map(r => r.x)), y = Math.min(...rs.map(r => r.y));
    placeBox(selBox, { x, y, w: Math.max(...rs.map(r => r.x + r.w)) - x, h: Math.max(...rs.map(r => r.y + r.h)) - y });
    while (mb.children.length < rs.length) { const d = document.createElement('div'); d.className = 'mbox'; mb.append(d); }
    while (mb.children.length > rs.length) mb.lastChild.remove();
    rs.forEach((r, i) => { placeBox(mb.children[i], r); mb.children[i].classList.toggle('anchor', i === 0); });
    $('#selLabel').textContent = `${S.sels.length}個を選択（太枠＝最初に選んだ図形）`;
    return;
  }
  mb.replaceChildren();
  placeBox(selBox, screenRect(S.sel));
  const c = slideCoords(S.sel);
  $('#selLabel').textContent = `${describe(S.sel)}  ${Math.round(c.w)}×${Math.round(c.h)}`;
}

// 座標からスライド内の要素を取得（SVG内部や改行は外側の要素に寄せる）
function pick(clientX, clientY) {
  if (!S.doc) return null;
  const f = frameRect();
  let el = S.doc.elementFromPoint(clientX - f.left, clientY - f.top);
  const slide = curSlide();
  if (!el || !slide || el === slide || !slide.contains(el)) return null;
  const shape = el.closest('.ed-shape');
  if (shape && (shape.classList.contains('ed-line') || shape.classList.contains('ed-arrow'))) return shape;
  let svg = el.closest('svg');
  while (svg && svg.parentElement?.closest('svg')) svg = svg.parentElement.closest('svg');
  if (svg) el = svg;
  if (el.tagName === 'BR') el = el.parentElement;
  return el === slide ? null : el;
}
// anc の直下の子のうち、t を含むもの
function childToward(anc, t) {
  while (t && t.parentElement !== anc) t = t.parentElement;
  return t;
}
// クリックで選択される要素（PowerPoint同様、同じ階層を維持する）
function clickTarget(t) {
  const sel = S.sel, slide = curSlide();
  if (sel && (sel === t || sel.contains(t))) return sel;
  if (sel && sel.parentElement && sel.parentElement !== slide && sel.parentElement.contains(t)) return childToward(sel.parentElement, t);
  return childToward(slide, t);
}

// Shift/Ctrl＋クリックで追加する要素（今の選択と同じ階層の要素）
function addTarget(t) {
  if (!S.sel) return childToward(curSlide(), t);
  const level = S.sel.parentElement;
  if (level && level !== t && level.contains(t)) return childToward(level, t);
  return null;
}

// 範囲選択（空白からドラッグ）
function startMarquee(e, additive) {
  const sx = e.clientX, sy = e.clientY, box = $('#marquee');
  const before = additive ? [...S.sels] : [];
  let active = false;
  const rectOf = ev => ({ x: Math.min(sx, ev.clientX), y: Math.min(sy, ev.clientY), w: Math.abs(ev.clientX - sx), h: Math.abs(ev.clientY - sy) });
  dragSession('crosshair', ev => {
    if (!active && Math.hypot(ev.clientX - sx, ev.clientY - sy) < 4) return;
    active = true;
    placeBox(box, rectOf(ev));
  }, ev => {
    box.hidden = true;
    if (!active) { if (!additive) select(null); return; }
    const m = rectOf(ev);
    // 選択中の要素と同じ階層（なければスライド直下）の要素から、範囲に完全に入るものを選ぶ
    const level = before[0]?.parentElement || curSlide();
    const hits = [...level.children].filter(c => {
      if (!selectable(c)) return false;
      const r = screenRect(c);
      return r.x >= m.x && r.y >= m.y && r.x + r.w <= m.x + m.w && r.y + r.h <= m.y + m.h;
    });
    setSelection([...before, ...hits]);
  });
}

function selectAll() {
  if (!S.doc) return;
  exitEdit();
  const level = S.sel?.parentElement && S.sel.parentElement !== curSlide() ? S.sel.parentElement : curSlide();
  setSelection([...level.children].filter(selectable));
}

// ---------------------------------------------------------------- 移動・リサイズ
// 要素を left/top で動かせる状態にし、現在の left/top を返す
function prepareMove(el) {
  const c = cs(el);
  if (c.position === 'absolute' || c.position === 'fixed') {
    const left = el.offsetLeft - (parseFloat(c.marginLeft) || 0);
    const top = el.offsetTop - (parseFloat(c.marginTop) || 0);
    const w = el.offsetWidth, h = el.offsetHeight;
    if (!el.style.width) el.style.width = w + 'px';      // 位置を変えても折り返しが変わらないよう固定
    Object.assign(el.style, { left: left + 'px', top: top + 'px', right: 'auto', bottom: 'auto' });
    // top と bottom の両方で高さが決まっていた要素（inset:0 など）だけ高さを固定する
    if (el.offsetHeight !== h && !el.style.height) el.style.height = h + 'px';
    return { left, top };
  }
  if (c.position === 'static') el.style.position = 'relative';
  return { left: parseFloat(c.left) || 0, top: parseFloat(c.top) || 0 };
}

function snapCandidates(els) {
  const xs = [0, SW / 2, SW], ys = [0, SH / 2, SH];
  const others = new Set([...curSlide().children, ...(els[0].parentElement ? els[0].parentElement.children : [])]);
  for (const o of others) {
    if (els.some(el => o === el || o.contains(el) || el.contains(o))) continue;
    const c = slideCoords(o);
    if (!c.w || !c.h) continue;
    xs.push(c.x, c.x + c.w / 2, c.x + c.w);
    ys.push(c.y, c.y + c.h / 2, c.y + c.h);
  }
  return { xs, ys };
}
function snapDelta(base, dx, dy, C) {
  const th = 6 / S.scale;
  const best = (vals, cands) => {
    let b = null;
    for (const v of vals) for (const c of cands) {
      const d = c - v;
      if (Math.abs(d) < th && (!b || Math.abs(d) < Math.abs(b.d))) b = { d, c };
    }
    return b;
  };
  const bx = best([base.x + dx, base.x + dx + base.w / 2, base.x + dx + base.w], C.xs);
  const by = best([base.y + dy, base.y + dy + base.h / 2, base.y + dy + base.h], C.ys);
  return { dx: dx + (bx ? bx.d : 0), dy: dy + (by ? by.d : 0), gx: bx?.c, gy: by?.c };
}
function showGuides(gx, gy) {
  const s = curSlide().getBoundingClientRect(), f = frameRect();
  const gv = $('#guideV'), gh = $('#guideH');
  if (gx != null) Object.assign(gv.style, { left: f.left + s.left + gx * S.scale + 'px', top: f.top + s.top + 'px', height: s.height + 'px' });
  if (gy != null) Object.assign(gh.style, { top: f.top + s.top + gy * S.scale + 'px', left: f.left + s.left + 'px', width: s.width + 'px' });
  gv.hidden = gx == null; gh.hidden = gy == null;
}
function hideGuides() { $('#guideV').hidden = true; $('#guideH').hidden = true; }

function dragSession(cursor, onMove, onUp) {
  shield.hidden = false; shield.style.cursor = cursor;
  const move = ev => onMove(ev);
  const up = ev => {
    shield.hidden = true;
    removeEventListener('pointermove', move);
    removeEventListener('pointerup', up);
    hideGuides();
    onUp(ev);
  };
  addEventListener('pointermove', move);
  addEventListener('pointerup', up);
}

// els: 一緒に動かす要素の配列
function startMove(e, els, onClick) {
  const sx = e.clientX, sy = e.clientY;
  let moved = false, preps, base, cands;
  dragSession('move', ev => {
    if (!moved) {
      if (Math.hypot(ev.clientX - sx, ev.clientY - sy) < 3) return;
      moved = true;
      pushHistory();
      preps = els.map(prepareMove); base = unionCoords(els); cands = snapCandidates(els);
    }
    let dx = (ev.clientX - sx) / S.scale, dy = (ev.clientY - sy) / S.scale;
    if (ev.shiftKey) { if (Math.abs(dx) > Math.abs(dy)) dy = 0; else dx = 0; }
    if (!ev.altKey) {
      const s = snapDelta(base, dx, dy, cands);
      if (!ev.shiftKey || dx) dx = s.dx;
      if (!ev.shiftKey || dy) dy = s.dy;
      showGuides(s.gx, s.gy);
    } else hideGuides();
    els.forEach((el, i) => {
      el.style.left = Math.round(preps[i].left + dx) + 'px';
      el.style.top = Math.round(preps[i].top + dy) + 'px';
    });
    updateOverlay();
  }, () => {
    if (!moved) onClick?.();
    else { changed(); updatePanel(); }
  });
}

function startResize(e, dir) {
  const el = S.sel;
  if (!el || S.sels.length > 1) return;
  e.stopPropagation(); e.preventDefault();
  pushHistory();
  const prep = prepareMove(el);
  const c0 = slideCoords(el);
  const w0 = el.offsetWidth || c0.w, h0 = el.offsetHeight || c0.h, ratio = w0 / h0;
  const keepRatio = el.tagName === 'IMG';
  const sx = e.clientX, sy = e.clientY;
  dragSession(getComputedStyle(e.target).cursor, ev => {
    const dx = (ev.clientX - sx) / S.scale, dy = (ev.clientY - sy) / S.scale;
    let w = w0, h = h0;
    if (dir.includes('e')) w = w0 + dx;
    if (dir.includes('w')) w = w0 - dx;
    if (dir.includes('s')) h = h0 + dy;
    if (dir.includes('n')) h = h0 - dy;
    w = Math.max(8, w); h = Math.max(8, h);
    if (keepRatio || ev.shiftKey) {
      if (dir.length === 2) { if (w / h > ratio) h = w / ratio; else w = h * ratio; }
      else if (dir === 'e' || dir === 'w') h = w / ratio;
      else w = h * ratio;
    }
    const setW = dir !== 'n' && dir !== 's' || keepRatio || ev.shiftKey;
    const setH = dir !== 'e' && dir !== 'w' || keepRatio || ev.shiftKey;
    if (setW) el.style.width = Math.round(w) + 'px';
    if (setH) el.style.height = Math.round(h) + 'px';
    el.style.left = Math.round(dir.includes('w') ? prep.left + (w0 - w) : prep.left) + 'px';
    el.style.top = Math.round(dir.includes('n') ? prep.top + (h0 - h) : prep.top) + 'px';
    updateOverlay();
  }, () => { changed(); updatePanel(); });
}

// ---------------------------------------------------------------- 文字の直接編集
function canEditText(el) {
  return el && !el.matches('img,svg,hr,iframe,video,canvas') && !el.classList.contains('ed-line') && !el.classList.contains('ed-arrow');
}
function enterEdit(el, x, y) {
  if (!canEditText(el)) return;
  exitEdit();
  pushHistory();
  S.editing = el;
  el.setAttribute('contenteditable', 'true');
  el.setAttribute('spellcheck', 'false');
  hit.style.pointerEvents = 'none';
  hoverBox.hidden = true;
  stage.focus();
  el.focus();
  const sel = S.win.getSelection();
  let r = null;
  if (x != null) { const f = frameRect(); r = S.doc.caretRangeFromPoint(x - f.left, y - f.top); }
  if (!r || !el.contains(r.startContainer)) { r = S.doc.createRange(); r.selectNodeContents(el); }
  sel.removeAllRanges(); sel.addRange(r);
  S.sel = el; S.sels = [el];
  updateOverlay(); updatePanel();
}
function exitEdit() {
  const el = S.editing;
  if (!el) return;
  el.removeAttribute('contenteditable');
  el.removeAttribute('spellcheck');
  S.editing = null; S.savedRange = null;
  hit.style.pointerEvents = '';
  S.win.getSelection().removeAllRanges();
  changed(); updatePanel();
}
// 編集中に選択している文字範囲（パネル操作でフォーカスが外れても保持）
function editRange() {
  if (!S.editing) return null;
  const ok = r => r && !r.collapsed && S.editing.contains(r.commonAncestorContainer);
  const sel = S.win.getSelection();
  const r = sel.rangeCount ? sel.getRangeAt(0) : null;
  if (ok(r)) return r;
  return ok(S.savedRange) ? S.savedRange : null;
}
// 選択範囲を span で囲んでスタイルを付ける
function styleRange(r, styles) {
  const sc = r.startContainer;
  let span;
  // すでにこの範囲を囲む span があれば、それを書き換える（入れ子が増えないように）
  if (sc === r.endContainer && sc.nodeType === 1 && sc.tagName === 'SPAN' && r.startOffset === 0 && r.endOffset === sc.childNodes.length) {
    span = sc;
  } else {
    const frag = r.extractContents();
    frag.querySelectorAll('*').forEach(n => { for (const k in styles) n.style[k] = ''; if (!n.getAttribute('style')) n.removeAttribute('style'); });
    span = S.doc.createElement('span');
    span.append(frag);
    r.insertNode(span);
  }
  Object.assign(span.style, styles);
  const nr = S.doc.createRange();
  nr.selectNodeContents(span);
  S.savedRange = nr;
  const sel = S.win.getSelection();
  sel.removeAllRanges(); sel.addRange(nr);
  changed();
}
function rangeStyle(r) {
  const n = r.startContainer.nodeType === 1 ? r.startContainer : r.startContainer.parentElement;
  return cs(n);
}

// ---------------------------------------------------------------- プロパティパネル
function setVal(sel, v) {
  const el = $(sel);
  if (document.activeElement === el) return;
  if (el.type === 'checkbox') el.checked = !!v; else el.value = v;
}
function updatePanel() {
  const el = S.sel;
  $('#propsEmpty').hidden = !!el;
  $('#propsElem').hidden = !el;
  updateRibbon();
  if (!S.doc) return;
  if (!el) {
    if (curSlide()) setVal('#slideBg', toHex(cs(curSlide()).backgroundColor));
    return;
  }
  const c = cs(el), r = slideCoords(el);
  $('#elemTitle').textContent = S.sels.length > 1 ? `${S.sels.length}個の要素（値は「${describe(el)}」、変更は全部に適用）` : describe(el);
  setVal('#pX', Math.round(r.x)); setVal('#pY', Math.round(r.y));
  setVal('#pW', Math.round(r.w)); setVal('#pH', Math.round(r.h));
  setVal('#pRot', parseFloat(el.style.rotate) || 0);
  const fs = parseFloat(c.fontSize);
  setVal('#pFontSize', round1(fs));
  setVal('#rFontSize', round1(fs));
  const lh = c.lineHeight === 'normal' ? '' : (Math.round(parseFloat(c.lineHeight) / fs * 10) / 10).toFixed(1);
  setVal('#rLineHeight', [...$('#rLineHeight').options].some(o => o.value === lh) ? lh : '');
  setVal('#pColor', toHex(c.color));
  setVal('#pLineHeight', c.lineHeight === 'normal' ? '' : round1(parseFloat(c.lineHeight) / fs * 10) / 10);
  const noBg = isTransparent(c.backgroundColor) && c.backgroundImage === 'none';
  setVal('#pBgNone', noBg);
  setVal('#pBg', noBg ? '#ffffff' : toHex(c.backgroundColor));
  const isLine = el.classList.contains('ed-line') || el.classList.contains('ed-arrow');
  setVal('#pBorderColor', toHex(isLine ? c.color : c.borderTopColor));
  setVal('#pBorderWidth', isLine ? parseFloat(el.querySelector('line')?.getAttribute('stroke-width')) || 0 : parseFloat(c.borderTopWidth) || 0);
  setVal('#pRadius', parseFloat(c.borderTopLeftRadius) || 0);
  setVal('#pOpacity', c.opacity);
  $('#pOpacityVal').textContent = Math.round(c.opacity * 100) + '%';
  $('#imgFs').hidden = el.tagName !== 'IMG';
  $('#textScope').textContent = S.editing ? '（選択した文字に適用）' : (el.children.length ? '（内側の要素にも適用）' : '');
  const states = { bold: parseInt(c.fontWeight) >= 600, italic: c.fontStyle === 'italic', underline: c.textDecorationLine.includes('underline') };
  $('#bBold').classList.toggle('on', states.bold);
  $('#bItalic').classList.toggle('on', states.italic);
  $('#bUnderline').classList.toggle('on', states.underline);
  $$('[data-state]').forEach(b => b.classList.toggle('on', !!states[b.dataset.state]));
  $$('[data-align]').forEach(b => b.classList.toggle('on', c.textAlign === b.dataset.align || (b.dataset.align === 'left' && c.textAlign === 'start')));
  $('#bParent').disabled = !el.parentElement || el.parentElement === curSlide();
  $('#bEditText').disabled = !canEditText(el) || S.sels.length > 1;
  $('#bResetStyle').disabled = el.classList.contains('ed-shape') || el.tagName === 'IMG' && el.classList.contains('ed-image');
}

// 文字系のスタイルは、選択要素の内側の要素にもまとめて適用する
const textTargets = el => [el, ...el.querySelectorAll('*')].filter(n => n === el || !n.closest('svg'));

// 選択中の要素すべてに fn を適用（履歴は1回分）
function applyToSel(key, fn) {
  if (!S.sels.length) return;
  pushHistory(key);
  S.sels.forEach(el => fn(el));
  changed();
  updatePanel();
}

function scaleFont(el, size) {
  const ratio = size / parseFloat(cs(el).fontSize);
  const nodes = textTargets(el);
  const sizes = nodes.map(n => parseFloat(cs(n).fontSize));
  nodes.forEach((n, i) => { n.style.fontSize = round1(sizes[i] * ratio) + 'px'; });
}
function setFontSize(size) {
  size = clamp(Number(size) || 0, 4, 400);
  const r = editRange();
  if (r) { pushHistory('fs-range'); styleRange(r, { fontSize: size + 'px' }); return; }
  applyToSel('fs', el => scaleFont(el, size));
}
// 各要素の今のサイズから増減（複数選択でも大小関係を保つ）
function stepFont(delta) {
  const r = editRange();
  if (r) { pushHistory('fs-range'); styleRange(r, { fontSize: clamp(parseFloat(rangeStyle(r).fontSize) + delta, 4, 400) + 'px' }); return; }
  applyToSel('fs', el => scaleFont(el, clamp(parseFloat(cs(el).fontSize) + delta, 4, 400)));
}
function toggleTextStyle(prop, onVal, offVal, isOn) {
  const r = editRange();
  if (r) { pushHistory(); styleRange(r, { [prop]: isOn(rangeStyle(r)) ? offVal : onVal }); updatePanel(); return; }
  if (!S.sel) return;
  const v = isOn(cs(S.sel)) ? offVal : onVal;    // 主に選択した要素に合わせて、全部を同じ状態にする
  applyToSel(null, el => {
    if (prop === 'textDecoration') el.style.textDecoration = v;
    else textTargets(el).forEach(n => { n.style[prop] = v; });
  });
}
const toggleBold = () => toggleTextStyle('fontWeight', '700', '400', c => parseInt(c.fontWeight) >= 600);
const toggleItalic = () => toggleTextStyle('fontStyle', 'italic', 'normal', c => c.fontStyle === 'italic');
const toggleUnderline = () => toggleTextStyle('textDecoration', 'underline', 'none', c => c.textDecorationLine.includes('underline'));
function setTextColor(v) {
  const r = editRange();
  if (r) { pushHistory('color-range'); styleRange(r, { color: v }); return; }
  applyToSel('color', el => textTargets(el).forEach(n => { n.style.color = v; }));
}
const isLineShape = el => el.classList.contains('ed-line') || el.classList.contains('ed-arrow');
// v が null なら塗りなし
function setFill(v) {
  applyToSel('bg', el => { el.style.background = v || 'transparent'; });
}
function setBorderColor(v) {
  applyToSel('bc', el => {
    if (isLineShape(el)) { el.style.color = v; return; }
    if (!parseFloat(cs(el).borderTopWidth)) el.style.border = `2px solid ${v}`;
    else el.style.borderColor = v;
  });
}
function setBorderWidth(w) {
  w = Math.max(0, Number(w) || 0);
  applyToSel(null, el => {
    if (isLineShape(el)) { el.querySelector('line')?.setAttribute('stroke-width', w); return; }
    const color = parseFloat(cs(el).borderTopWidth) ? toHex(cs(el).borderTopColor) : PAL.last.line;
    el.style.border = w ? `${w}px solid ${color}` : 'none';
  });
}
function setLineHeight(v) {
  v = Number(v);
  if (v > 0) applyToSel(null, el => textTargets(el).forEach(n => { n.style.lineHeight = String(v); }));
}
function setFont(v) {
  if (v) applyToSel(null, el => textTargets(el).forEach(n => { n.style.fontFamily = v; }));
}
function setSlideBg(v) {
  if (!curSlide()) return;
  pushHistory('slidebg');
  curSlide().style.background = v || '';
  changed(); updatePanel();
}

// ---------------------------------------------------------------- 挿入
function newId() { return 'ed' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6); }
function lineSvg(arrow) {
  const id = newId();
  return `<svg width="100%" height="100%" style="display:block;overflow:visible">` +
    (arrow ? `<defs><marker id="${id}" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="5" markerHeight="5" orient="auto"><path d="M0 0L10 5L0 10z" fill="currentColor"></path></marker></defs>` : '') +
    `<line x1="0" y1="50%" x2="100%" y2="50%" stroke="currentColor" stroke-width="3"${arrow ? ` marker-end="url(#${id})"` : ''}></line></svg>`;
}
// 複製時に矢印マーカーのIDが重複しないよう振り直す
function fixIds(root) {
  root.querySelectorAll('marker[id]').forEach(m => {
    const old = m.id, id = newId();
    m.id = id;
    root.querySelectorAll(`[marker-end="url(#${old})"]`).forEach(l => l.setAttribute('marker-end', `url(#${id})`));
  });
}

// text を渡すと、その文字を入れたテキストボックスを作る（貼り付け用）
function insertShape(kind, text) {
  if (!S.doc) return;
  exitEdit();
  if (kind === 'image') { S.imageMode = 'insert'; $('#imageInput').click(); return; }
  const el = S.doc.createElement('div');
  el.className = `ed-shape ed-${kind}`;
  const shapeText = { display: 'flex', alignItems: 'center', justifyContent: 'center', textAlign: 'center', color: '#ffffff', fontSize: '20px', lineHeight: '1.4', padding: '8px' };
  const presets = {
    text: { width: 400, style: { fontSize: '28px', lineHeight: '1.4', color: '#202020' }, html: 'テキストを入力' },
    rect: { width: 240, height: 140, style: { ...shapeText, background: '#2f5fd0' } },
    round: { width: 240, height: 140, style: { ...shapeText, background: '#2f5fd0', borderRadius: '18px' } },
    ellipse: { width: 200, height: 160, style: { ...shapeText, background: '#2f5fd0', borderRadius: '50%' } },
    triangle: { width: 200, height: 170, style: { ...shapeText, background: '#2f5fd0', clipPath: 'polygon(50% 0,100% 100%,0 100%)', paddingTop: '50px' } },
    line: { width: 300, height: 24, style: { color: '#202020' }, html: lineSvg(false) },
    arrow: { width: 300, height: 24, style: { color: '#202020' }, html: lineSvg(true) },
  };
  const p = presets[kind];
  Object.assign(el.style, { position: 'absolute', left: Math.round((SW - p.width) / 2) + 'px', top: Math.round((SH - (p.height || 40)) / 2) + 'px', width: p.width + 'px', boxSizing: 'border-box' });
  if (p.height) el.style.height = p.height + 'px';
  Object.assign(el.style, p.style);
  el.innerHTML = p.html || '';
  if (text != null) { el.textContent = text; el.style.whiteSpace = 'pre-wrap'; el.style.width = '600px'; el.style.left = Math.round((SW - 600) / 2) + 'px'; }
  pushHistory();
  curSlide().append(el);
  select(el);
  changed();
  if (kind === 'text' && text == null) enterEdit(el);
}

async function onImageFile(file) {
  if (!file) return;
  let src;
  try {
    const r = await fetch(`/api/upload?file=${encodeURIComponent(S.file)}&name=${encodeURIComponent(file.name)}`, { method: 'POST', body: file });
    const j = await r.json();
    if (!j.src) throw new Error(j.error);
    src = j.src;
  } catch (err) {
    // アップロードできない場合はHTMLに埋め込む
    src = await new Promise(res => { const fr = new FileReader(); fr.onload = () => res(fr.result); fr.readAsDataURL(file); });
  }
  if (S.imageMode === 'replace' && S.sel?.tagName === 'IMG') {
    applyToSel(null, el => { el.src = src; });
    return;
  }
  const img = S.doc.createElement('img');
  img.className = 'ed-image';
  img.alt = '';
  img.onload = () => {
    const k = Math.min(1, 640 / img.naturalWidth, 400 / img.naturalHeight);
    const w = Math.round(img.naturalWidth * k), h = Math.round(img.naturalHeight * k);
    Object.assign(img.style, { position: 'absolute', left: Math.round((SW - w) / 2) + 'px', top: Math.round((SH - h) / 2) + 'px', width: w + 'px', height: h + 'px', objectFit: 'contain' });
    img.onload = null;
    select(img); changed();
  };
  pushHistory();
  img.src = src;
  curSlide().append(img);
}

// ---------------------------------------------------------------- 要素操作
function duplicate() {
  const list = ordered(S.sels);
  if (!list.length) return;
  exitEdit();
  pushHistory();
  const clones = list.map(el => {
    const c = el.cloneNode(true);
    fixIds(c);
    el.after(c);
    const p = prepareMove(c);
    c.style.left = p.left + 20 + 'px';
    c.style.top = p.top + 20 + 'px';
    return c;
  });
  setSelection(clones); changed();
}
function removeSel() {
  if (!S.sels.length) return;
  exitEdit();
  pushHistory();
  S.sels.forEach(el => el.remove());
  select(null); changed();
}
// コピー：要素はエディター内に保持し、OSのクリップボードには中の文字を入れる
// （貼り付け時、OSのクリップボードの文字が同じなら「エディターでコピーした要素」と判断する）
// cd: copy / cut イベントの clipboardData（ボタンから呼ぶときは省略）
function copySel(cd) {
  if (!S.sels.length) return;
  const list = ordered(S.sels);
  S.clipboard = list.map(el => el.outerHTML);
  S.clipText = list.map(el => el.innerText.trim()).filter(Boolean).join('\n') || `［図形 ${list.length}個］`;
  if (cd) cd.setData('text/plain', S.clipText);
  else navigator.clipboard?.writeText(S.clipText).catch(() => { /* 書き込めなくてもエディター内では貼り付けられる */ });
  updateRibbon();
  setStatus(`${list.length}個の要素をコピーしました`);
}
function cutSel(cd) { copySel(cd); removeSel(); }

const isFormField = t => t?.nodeType === 1 && t.ownerDocument === document && t.matches('input,select,textarea');
// OSのクリップボードの内容を貼り付ける（画像 → 画像として挿入、エディターでコピーした要素 → 要素、文字 → テキストボックス）
function pasteData({ image, text }) {
  if (!S.doc) return;
  exitEdit();
  if (S.clipboard && text && text === S.clipText) { paste(); return; }
  if (image) { S.imageMode = 'insert'; onImageFile(image); setStatus('画像を貼り付けました', 'ok'); return; }
  if (text && text.trim()) { insertShape('text', text); return; }
  if (S.clipboard) paste();
}
function onPasteEvent(e) {
  if (isFormField(e.target)) return;
  const cd = e.clipboardData;
  // 文字の編集中は書式なしテキストとして入れる
  if (S.editing) { e.preventDefault(); S.doc.execCommand('insertText', false, cd.getData('text/plain')); return; }
  if (!S.doc) return;
  e.preventDefault();
  const item = [...cd.items].find(i => i.kind === 'file' && i.type.startsWith('image/'));
  pasteData({ image: item ? clipImageFile(item.getAsFile(), item.type) : null, text: cd.getData('text/plain') });
}
function onCopyEvent(e, cut) {
  if (S.editing || isFormField(e.target) || !S.sels.length || $('#openDlg').open || $('#exportDlg').open) return;
  e.preventDefault();
  cut ? cutSel(e.clipboardData) : copySel(e.clipboardData);
}
// クリップボードの画像はファイル名がないことが多いので付ける
function clipImageFile(blob, type) {
  const ext = (type.split('/')[1] || 'png').replace('jpeg', 'jpg').replace(/\+.*/, '');
  const d = new Date(), pad = v => String(v).padStart(2, '0');
  return new File([blob], `clipboard_${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}_${pad(d.getHours())}${pad(d.getMinutes())}${pad(d.getSeconds())}.${ext}`, { type });
}
// リボンの「貼り付け」ボタン：ブラウザのクリップボード読み取りを使う（初回は許可を求められる）
async function pasteFromButton() {
  if (!S.doc) return;
  try {
    const items = await navigator.clipboard.read();
    for (const it of items) {
      const t = it.types.find(x => x.startsWith('image/'));
      if (t) { pasteData({ image: clipImageFile(await it.getType(t), t) }); return; }
    }
    pasteData({ text: await navigator.clipboard.readText() });
  } catch {
    if (S.clipboard) paste();
    else setStatus('クリップボードを読み取れませんでした。⌘V（Ctrl+V）で貼り付けてください', 'err');
  }
}
function paste() {
  if (!S.clipboard || !S.doc) return;
  exitEdit();
  pushHistory();
  const t = S.doc.createElement('template');
  t.innerHTML = [].concat(S.clipboard).join('');
  const els = [...t.content.children];
  if (!els.length) return;
  els.forEach(el => {
    fixIds(el);
    curSlide().append(el);
    const p = prepareMove(el);
    el.style.left = p.left + 20 + 'px';
    el.style.top = p.top + 20 + 'px';
  });
  S.clipboard = els.map(el => el.outerHTML);    // 続けて貼るとさらにずらす
  setSelection(els); changed();
}

// 重ね順。mode: front（最前面）/ forward（一段上）/ backward（一段下）/ back（最背面）
// 同じ階層の配置済み要素に z-index を振り直して順番を入れ替える
function zOrder(mode) {
  if (!S.sels.length) return;
  const parent = S.sel.parentElement;
  const sel = new Set(S.sels.filter(el => el.parentElement === parent));
  pushHistory();
  sel.forEach(el => { if (cs(el).position === 'static') el.style.position = 'relative'; });
  const zOf = n => parseInt(cs(n).zIndex) || 0;
  const sibs = [...parent.children].filter(n => !n.matches('script,style,template') && cs(n).position !== 'static');
  const base = Math.min(1, ...sibs.map(zOf));
  let order = sibs.map((n, i) => ({ n, i, z: zOf(n) })).sort((a, b) => a.z - b.z || a.i - b.i).map(o => o.n);
  if (mode === 'front') order = [...order.filter(n => !sel.has(n)), ...order.filter(n => sel.has(n))];
  else if (mode === 'back') order = [...order.filter(n => sel.has(n)), ...order.filter(n => !sel.has(n))];
  else if (mode === 'forward') {
    for (let i = order.length - 2; i >= 0; i--) if (sel.has(order[i]) && !sel.has(order[i + 1])) [order[i], order[i + 1]] = [order[i + 1], order[i]];
  } else {
    for (let i = 1; i < order.length; i++) if (sel.has(order[i]) && !sel.has(order[i - 1])) [order[i - 1], order[i]] = [order[i], order[i - 1]];
  }
  order.forEach((n, i) => { n.style.zIndex = String(base + i); });
  changed(); updatePanel();
}

function nudge(dx, dy) {
  applyToSel('nudge', el => moveBy(el, dx, dy));
}
function moveBy(el, dx, dy) {
  const p = prepareMove(el);
  el.style.left = Math.round(p.left + dx) + 'px';
  el.style.top = Math.round(p.top + dy) + 'px';
}

// ---------------------------------------------------------------- 配置（揃え・整列・付ける）
// 揃えの基準：2つ以上なら選択範囲、1つなら外枠（スライド直下ならスライド）
function alignRef(list) {
  if (list.length > 1) return unionCoords(list);
  const p = list[0].parentElement;
  const r = slideCoords(p);
  return { x: r.x + p.clientLeft, y: r.y + p.clientTop, w: p.clientWidth, h: p.clientHeight };
}
function align(kind) {
  const list = [...S.sels];
  if (!list.length) return;
  exitEdit();
  const ref = alignRef(list);
  const coords = list.map(slideCoords);
  pushHistory();
  list.forEach((el, i) => {
    const c = coords[i];
    let dx = 0, dy = 0;
    if (kind === 'left') dx = ref.x - c.x;
    if (kind === 'center') dx = ref.x + ref.w / 2 - (c.x + c.w / 2);
    if (kind === 'right') dx = ref.x + ref.w - (c.x + c.w);
    if (kind === 'top') dy = ref.y - c.y;
    if (kind === 'middle') dy = ref.y + ref.h / 2 - (c.y + c.h / 2);
    if (kind === 'bottom') dy = ref.y + ref.h - (c.y + c.h);
    if (Math.round(dx) || Math.round(dy)) moveBy(el, dx, dy);
  });
  changed(); updatePanel();
}
// 要素を並び順（左→右／上→下）にした配列と座標
function sortedByAxis(axis) {
  const k = axis === 'h' ? 'x' : 'y';
  return S.sels.map(el => ({ el, c: slideCoords(el) })).sort((a, b) => a.c[k] - b.c[k]);
}
// 左右（上下）に整列：両端の要素はそのままで、間隔を均等にする
function distribute(axis) {
  if (S.sels.length < 3) return;
  exitEdit();
  const items = sortedByAxis(axis);
  const k = axis === 'h' ? 'x' : 'y', d = axis === 'h' ? 'w' : 'h';
  const first = items[0].c, last = items[items.length - 1].c;
  const span = last[k] + last[d] - first[k];
  const gap = (span - items.reduce((a, it) => a + it.c[d], 0)) / (items.length - 1);
  pushHistory();
  let pos = first[k] + first[d] + gap;
  items.slice(1, -1).forEach(({ el, c }) => {
    const delta = pos - c[k];
    if (Math.round(delta)) moveBy(el, axis === 'h' ? delta : 0, axis === 'h' ? 0 : delta);
    pos += c[d] + gap;
  });
  changed(); updatePanel();
}
// ぴったり付ける：最初に選んだ要素（太枠）は動かさず、残りを選んだ順にその右／左／下／上へ隙間なく並べる。
// 右・左に付けるときは上端を、下・上に付けるときは左端をそろえる
function attach(dir) {
  if (S.sels.length < 2) return;
  exitEdit();
  const gap = Number($('#attachGap').value) || 0;
  const [anchor, ...rest] = S.sels;
  pushHistory();
  let prev = slideCoords(anchor);
  rest.forEach(el => {
    const c = slideCoords(el);
    let x = prev.x, y = prev.y;
    if (dir === 'r') x = prev.x + prev.w + gap;
    if (dir === 'l') x = prev.x - gap - c.w;
    if (dir === 'b') y = prev.y + prev.h + gap;
    if (dir === 't') y = prev.y - gap - c.h;
    if (Math.round(x - c.x) || Math.round(y - c.y)) moveBy(el, x - c.x, y - c.y);
    prev = { x, y, w: c.w, h: c.h };
  });
  changed(); updatePanel();
}

// ---------------------------------------------------------------- 回転・反転
function rotateBy(deg) {
  applyToSel(null, el => {
    let v = ((parseFloat(el.style.rotate) || 0) + deg) % 360;
    if (v > 180) v -= 360;
    if (v <= -180) v += 360;
    el.style.rotate = v ? v + 'deg' : '';
  });
}
function flip(axis) {
  applyToSel(null, el => {
    const [sx = 1, sy = sx] = (el.style.scale || '1').split(/\s+/).map(Number);
    const nx = axis === 'h' ? -sx : sx, ny = axis === 'v' ? -sy : sy;
    el.style.scale = nx === 1 && ny === 1 ? '' : `${nx} ${ny}`;
  });
}

// ---------------------------------------------------------------- グループ化
function group() {
  const list = ordered(S.sels);
  if (list.length < 2) return;
  exitEdit();
  const parent = list[0].parentElement;
  if (list.some(el => el.parentElement !== parent)) { setStatus('同じ階層の要素だけグループ化できます', 'err'); return; }
  if (list.some(el => cs(el).position !== 'absolute')) {
    setStatus('自由配置されていない要素（文章の流れで並んでいる要素）が含まれているため、グループ化できません', 'err');
    return;
  }
  pushHistory();
  const boxes = list.map(el => {
    const p = prepareMove(el);
    return { el, l: p.left, t: p.top, r: p.left + el.offsetWidth, b: p.top + el.offsetHeight };
  });
  const L = Math.min(...boxes.map(b => b.l)), T = Math.min(...boxes.map(b => b.t));
  const R = Math.max(...boxes.map(b => b.r)), B = Math.max(...boxes.map(b => b.b));
  const g = S.doc.createElement('div');
  g.className = 'ed-group';
  Object.assign(g.style, { position: 'absolute', left: L + 'px', top: T + 'px', width: (R - L) + 'px', height: (B - T) + 'px' });
  list[list.length - 1].after(g);
  boxes.forEach(({ el, l, t }) => {
    g.append(el);
    el.style.left = (l - L) + 'px';
    el.style.top = (t - T) + 'px';
  });
  select(g); changed();
  setStatus(`${list.length}個の要素をグループ化しました`);
}
function ungroup() {
  const g = S.sel;
  if (!g || !g.classList.contains('ed-group')) return;
  exitEdit();
  pushHistory();
  const p = prepareMove(g);
  const kids = [...g.children];
  kids.forEach(el => {
    const c = cs(el);
    if (c.position === 'absolute') {
      el.style.left = (el.offsetLeft - (parseFloat(c.marginLeft) || 0) + p.left) + 'px';
      el.style.top = (el.offsetTop - (parseFloat(c.marginTop) || 0) + p.top) + 'px';
      el.style.right = 'auto'; el.style.bottom = 'auto';
    }
    g.before(el);
  });
  g.remove();
  setSelection(kids); changed();
  if (g.style.rotate || g.style.scale) setStatus('グループの回転・反転は解除時に元に戻ります', 'dirty');
}
function selectParent() {
  if (S.editing) { exitEdit(); return; }
  if (!S.sel) return;
  const p = S.sel.parentElement;
  select(p && p !== curSlide() && curSlide().contains(p) ? p : null);
}

// ---------------------------------------------------------------- スライド操作
function slideOp(fn) {
  exitEdit();
  pushHistory();
  const idx = fn();
  collectSlides();
  renderThumbs();
  showSlide(idx);
  markDirty();
}
function addSlide(withTitle) {
  slideOp(() => {
    const s = S.doc.createElement('section');
    s.className = 'slide';
    s.innerHTML = withTitle
      ? '\n  <div class="section">セクション名</div><h1 class="title">タイトルを入力</h1><div class="rule"></div>\n'
      : '\n';
    curSlide().after(S.doc.createTextNode('\n\n'), s);
    return S.cur + 1;
  });
}
function dupSlide() {
  slideOp(() => {
    const c = curSlide().cloneNode(true);
    fixIds(c);
    c.classList.remove('cur');
    curSlide().after(S.doc.createTextNode('\n\n'), c);
    return S.cur + 1;
  });
}
function delSlide() {
  if (S.slides.length <= 1) return;
  if (!confirm(`スライド ${S.cur + 1} を削除しますか？（元に戻すで復元できます）`)) return;
  slideOp(() => { curSlide().remove(); return Math.min(S.cur, S.slides.length - 2); });
}
function moveSlide(dir) {
  const j = S.cur + dir;
  if (j < 0 || j >= S.slides.length) return;
  slideOp(() => {
    const a = curSlide(), b = S.slides[j];
    if (dir < 0) b.before(a); else b.after(a);
    return j;
  });
}

// ---------------------------------------------------------------- 保存・エクスポート
async function save() {
  if (!S.doc) return false;
  exitEdit();
  setStatus('保存中…');
  try {
    const r = await fetch('/api/save', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ file: S.file, html: exportHtml() }) });
    const j = await r.json();
    if (!j.ok) throw new Error(j.error);
    S.dirty = false;
    document.title = document.title.replace(/^● /, '');
    setStatus('保存しました（' + new Date().toLocaleTimeString() + '）', 'ok');
    return true;
  } catch (err) {
    setStatus('保存に失敗しました: ' + err.message, 'err');
    return false;
  }
}

// "1,3-5" → [1,3,4,5]
function parsePages(text, max) {
  const set = new Set();
  for (const part of String(text).split(/[,、\s]+/).filter(Boolean)) {
    const m = part.match(/^(\d+)(?:[-~〜](\d+))?$/);
    if (!m) throw new Error(`ページ指定を読み取れません: "${part}"`);
    const a = Number(m[1]), b = Number(m[2] || m[1]);
    for (let i = Math.min(a, b); i <= Math.max(a, b); i++) {
      if (i < 1 || i > max) throw new Error(`ページ ${i} はありません（1〜${max}）`);
      set.add(i);
    }
  }
  if (!set.size) throw new Error('ページを指定してください');
  return [...set].sort((a, b) => a - b);
}

function exportDest() {
  const type = $('input[name=etype]:checked').value;
  const all = $('input[name=escope]:checked').value === 'all';
  const dir = dirName(S.file), sep = S.info?.sep || '/';
  const name = baseName(S.file).replace(/\.html?$/i, '');
  $('#pageFs').hidden = type === 'html' || type === 'saveas';
  $('#sheetRow').hidden = type !== 'png';
  if (type === 'saveas') { $('#eDest').textContent = '「書き出し」を押すと保存先とファイル名を選ぶ画面が開きます。'; return; }
  $('#eDest').textContent = '出力先: ' + (type === 'html' ? S.file
    : type === 'pdf' ? `${dir}${sep}${all ? name : name + '_p(ページ)'}.pdf`
      : `${dir}${sep}review${sep}slide-NN.png` + (all ? '（既存の slide-*.png は置き換え）' : ''));
}
function openExport() {
  if (!S.doc) return;
  exitEdit();
  $('#eResult').textContent = ''; $('#eResult').className = '';
  exportDest();
  $('#exportDlg').showModal();
}
async function runExport() {
  const type = $('input[name=etype]:checked').value;
  const all = $('input[name=escope]:checked').value === 'all';
  const out = $('#eResult');
  const btn = $('#eRun');
  out.className = '';
  if (type === 'saveas') {
    $('#exportDlg').close();
    openFileDialog('save');
    return;
  }
  if (type === 'html') {
    const ok = await save();
    out.className = ok ? 'ok' : 'err';
    out.textContent = ok ? '上書き保存しました: ' + S.file : $('#status').textContent;
    return;
  }
  let pages;
  try {
    pages = all ? S.slides.map((_, i) => i + 1) : parsePages($('#ePages').value, S.slides.length);
  } catch (err) { out.className = 'err'; out.textContent = err.message; return; }
  const body = { file: S.file, type, all, pages, contactSheet: $('#eSheet').checked };
  if (type === 'pdf') body.html = exportHtml({ only: all ? null : pages });
  else body.htmlPages = pages.map(n => ({ n, html: exportHtml({ only: [n] }) }));
  btn.disabled = true;
  out.textContent = '書き出し中…（Chromeで描画しています）';
  setStatus('書き出し中…');
  try {
    const r = await fetch('/api/export', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    const j = await r.json();
    if (!j.ok) throw new Error(j.error);
    out.className = 'ok';
    out.textContent = '書き出しました:\n' + j.outputs.join('\n');
    setStatus(`${type.toUpperCase()} を書き出しました（${j.outputs.length}件）`, 'ok');
  } catch (err) {
    out.className = 'err';
    out.textContent = '失敗しました: ' + err.message;
    setStatus('書き出しに失敗しました', 'err');
  } finally {
    btn.disabled = false;
  }
}

// ---------------------------------------------------------------- カラーパレット
// テーマの色は palette.js（DEFAULT_PALETTE）が初期値。読み込んだパレットとマイカラーはブラウザに保存する
const PAL_KEY = 'ed-palette', PAL_RECENT_KEY = 'ed-palette-recent', PAL_LAST_KEY = 'ed-palette-last';
const isHex = c => /^#[0-9a-f]{6}$/i.test(c);
const clonePal = p => JSON.parse(JSON.stringify(p));
const FALLBACK_PALETTE = { theme: [{ name: '基本', colors: ['#000000', '#6b7280', '#ffffff', '#2563eb', '#f97316'] }], custom: [] };
// 読み込んだJSONをパレットとして使える形に整える（不正なら null）
function normalizePalette(p) {
  if (!p || !Array.isArray(p.theme)) return null;
  const theme = p.theme
    .filter(r => r && Array.isArray(r.colors))
    .map(r => ({ name: String(r.name || ''), colors: r.colors.map(c => String(c).toLowerCase()).filter(isHex) }))
    .filter(r => r.colors.length);
  if (!theme.length) return null;
  return { theme, custom: (Array.isArray(p.custom) ? p.custom : []).map(c => String(c).toLowerCase()).filter(isHex) };
}
const defaultPalette = () => normalizePalette(clonePal(window.DEFAULT_PALETTE || FALLBACK_PALETTE)) || clonePal(FALLBACK_PALETTE);
const readLS = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } };
const writeLS = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* 保存できなくても動作に支障なし */ } };
const PAL = {
  data: normalizePalette(readLS(PAL_KEY, null)) || defaultPalette(),
  recent: readLS(PAL_RECENT_KEY, []).filter(isHex),
  last: { text: '#dc2626', fill: '#2563eb', line: '#374151', slide: '#ffffff', ...readLS(PAL_LAST_KEY, {}) },
  kind: null,
};
const savePal = () => writeLS(PAL_KEY, PAL.data);
const PAL_TITLE = { text: '文字色', fill: '塗りつぶし', line: '枠線・線の色', slide: 'スライドの背景色' };

function applyColor(kind, color) {
  if (kind === 'text') setTextColor(color);
  else if (kind === 'fill') setFill(color);
  else if (kind === 'line') setBorderColor(color);
  else if (kind === 'slide') setSlideBg(color);
}
// パレットから色を選んだとき（前回の色・最近使った色も更新）
function pickColor(kind, color, { close = true } = {}) {
  applyColor(kind, color);
  if (color) {
    PAL.last[kind] = color;
    writeLS(PAL_LAST_KEY, PAL.last);
    PAL.recent = [color, ...PAL.recent.filter(c => c !== color)].slice(0, 10);
    writeLS(PAL_RECENT_KEY, PAL.recent);
    updateColorBars();
  }
  if (close) closePalette();
}
function updateColorBars() {
  $$('.split[data-color]').forEach(sp => { sp.querySelector('.bar').style.background = PAL.last[sp.dataset.color]; });
}

function swatch(color, onClick, title) {
  const b = document.createElement('button');
  b.type = 'button'; b.className = 'sw';
  b.style.background = color;
  b.title = title || color;
  b.onclick = onClick;
  return b;
}
function renderPalette() {
  const kind = PAL.kind, pop = $('#palPop');
  pop.innerHTML = '';
  const sec = (label, extra) => {
    const d = document.createElement('div'); d.className = 'pal-sec';
    d.append(label); if (extra) d.append(extra);
    pop.append(d);
  };
  const row = (label, title) => {
    const r = document.createElement('div'); r.className = 'pal-row';
    if (label != null) { const l = document.createElement('span'); l.className = 'pal-lbl'; l.textContent = label; l.title = title || label; r.append(l); }
    pop.append(r);
    return r;
  };
  sec(PAL_TITLE[kind] + ' ― テーマの色');
  PAL.data.theme.forEach(t => {
    const r = row(t.name.replace(/（.*）/, ''), t.name);
    t.colors.forEach(c => r.append(swatch(c, () => pickColor(kind, c))));
  });
  if (kind === 'fill' || kind === 'slide') {
    const none = document.createElement('button');
    none.type = 'button'; none.className = 'pal-none';
    none.textContent = kind === 'fill' ? '塗りつぶしなし' : '背景色を元に戻す';
    none.onclick = () => pickColor(kind, null);
    pop.append(none);
  }
  // マイカラー（追加・右クリックで削除）
  const add = document.createElement('label');
  add.className = 'pal-btn pal-more'; add.title = '色を選んでマイカラーに追加';
  add.innerHTML = '＋ 追加<input type="color">';
  add.querySelector('input').value = PAL.last[kind] || '#2563eb';
  add.querySelector('input').addEventListener('change', e => {
    const c = e.target.value.toLowerCase();
    if (!PAL.data.custom.includes(c)) { PAL.data.custom.push(c); savePal(); }
    pickColor(kind, c, { close: false });
    renderPalette();
  });
  sec('マイカラー', add);
  const cr = row(null);
  if (!PAL.data.custom.length) cr.innerHTML = '<span class="pal-empty">「＋ 追加」で好きな色を登録できます（右クリックで削除）</span>';
  PAL.data.custom.forEach(c => {
    const b = swatch(c, () => pickColor(kind, c), `${c}（右クリックで削除）`);
    b.oncontextmenu = e => {
      e.preventDefault();
      PAL.data.custom = PAL.data.custom.filter(x => x !== c); savePal(); renderPalette();
    };
    cr.append(b);
  });
  sec('最近使った色');
  const rr = row(null);
  if (!PAL.recent.length) rr.innerHTML = '<span class="pal-empty">まだありません</span>';
  PAL.recent.forEach(c => rr.append(swatch(c, () => pickColor(kind, c))));
  // その他の色・書き出し・読み込み
  const foot = document.createElement('div'); foot.className = 'pal-foot';
  const more = document.createElement('label');
  more.className = 'pal-more'; more.title = '自由に色を選ぶ';
  more.innerHTML = 'その他の色…<input type="color">';
  const inp = more.querySelector('input');
  inp.value = PAL.last[kind] || '#000000';
  inp.addEventListener('input', e => applyColor(kind, e.target.value));
  inp.addEventListener('change', e => pickColor(kind, e.target.value.toLowerCase(), { close: false }));
  const btn = (label, title, fn) => { const b = document.createElement('button'); b.type = 'button'; b.textContent = label; b.title = title; b.onclick = fn; return b; };
  foot.append(more,
    btn('書き出し', 'このパレット（テーマの色＋マイカラー）を palette.json として保存', exportPalette),
    btn('読み込み', '書き出した palette.json を読み込む', () => $('#palImport').click()),
    btn('初期設定に戻す', 'palette.js の初期パレットに戻す（マイカラーも消えます）', () => {
      if (!confirm('パレットを初期設定に戻しますか？（マイカラーも消えます）')) return;
      PAL.data = defaultPalette(); savePal(); renderPalette();
    }));
  pop.append(foot);
}
function openPalette(kind, anchor) {
  if ($('#palPop').hidden === false && PAL.kind === kind) { closePalette(); return; }
  PAL.kind = kind;
  renderPalette();
  const pop = $('#palPop');
  pop.hidden = false;
  const r = anchor.getBoundingClientRect();
  pop.style.left = Math.max(8, Math.min(r.left, innerWidth - pop.offsetWidth - 8)) + 'px';
  pop.style.top = r.bottom + 4 + 'px';
}
function closePalette() { $('#palPop').hidden = true; PAL.kind = null; }
function exportPalette() {
  const data = { name: 'HTMLスライドエディター パレット', ...clonePal(PAL.data) };
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2) + '\n'], { type: 'application/json' }));
  a.download = 'palette.json';
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  setStatus('パレットを palette.json として書き出しました（ダウンロードフォルダ）', 'ok');
}
async function importPalette(file) {
  if (!file) return;
  let p;
  try { p = normalizePalette(JSON.parse(await file.text())); } catch { p = null; }
  if (!p) { alert('パレットのファイルとして読み込めませんでした。\n書き出した palette.json か、{"theme":[{"name":"…","colors":["#rrggbb",…]}],"custom":[…]} の形式のJSONを選んでください。'); return; }
  PAL.data = p; savePal();
  if (PAL.kind) renderPalette();
  setStatus('パレットを読み込みました', 'ok');
}

// ---------------------------------------------------------------- リボン
// 選択状態に合わせてボタンの有効・無効を切り替える
function updateRibbon() {
  const n = S.sels.length, has = !!S.doc;
  const one = n === 1 ? S.sel : null;
  const need = {
    save: has, saveas: has, export: has, preview: has, undo: has && S.undo.length > 0, redo: has && S.redo.length > 0,
    paste: has, selectAll: has,
    parent: !!S.sel && !S.editing && S.sel.parentElement !== curSlide(),
    editText: !!one && canEditText(one),
    resetStyle: !!one,
    'dist-h': n >= 3, 'dist-v': n >= 3, 'attach-r': n >= 2, 'attach-l': n >= 2, 'attach-b': n >= 2, 'attach-t': n >= 2, group: n >= 2,
    ungroup: !!one && one.classList.contains('ed-group'),
    slideAdd: has, slideTitle: has, slideDup: has, slideDel: has && S.slides.length > 1,
    slideUp: has && S.cur > 0, slideDown: has && S.cur < S.slides.length - 1, 'color-slide': has,
  };
  $$('[data-cmd]').forEach(b => {
    const c = b.dataset.cmd;
    if (c === 'open') return;
    b.disabled = c in need ? !need[c] : n === 0;
  });
  $$('#ribbon [data-insert]').forEach(b => { b.disabled = !has; });
  $$('#ribbon [data-align]').forEach(b => { b.disabled = n === 0; });
  ['#rFont', '#rFontSize', '#rLineHeight', '#rBorderWidth'].forEach(id => { $(id).disabled = n === 0; });
  $$('.sp-drop').forEach(b => { b.disabled = b.dataset.pal === 'slide' ? !has : n === 0; });
}
function showTab(name) {
  $$('#tabs [data-tab]').forEach(b => b.classList.toggle('on', b.dataset.tab === name));
  $$('.tab-pane').forEach(p => { p.hidden = p.dataset.pane !== name; });
  writeLS('ed-tab', name);
}
// 再生は play.html（Lキーでレーザーポインター）の中でスライドを開く
async function preview() {
  if (S.dirty && confirm('未保存の変更があります。保存してから再生しますか？')) await save();
  if (S.file) open('/editor/play.html?file=' + encodeURIComponent(S.file), '_blank');
}
const CMD = {
  open: () => openFileDialog('open'), save, saveas: () => openFileDialog('save'), export: openExport, preview,
  undo, redo, paste: pasteFromButton, cut: cutSel, copy: () => copySel(), dup: duplicate, del: removeSel, selectAll,
  sizeUp: () => stepFont(2), sizeDown: () => stepFont(-2),
  bold: toggleBold, italic: toggleItalic, underline: toggleUnderline,
  'color-text': () => pickColor('text', PAL.last.text), 'color-fill': () => pickColor('fill', PAL.last.fill),
  'color-line': () => pickColor('line', PAL.last.line), 'color-slide': () => pickColor('slide', PAL.last.slide),
  'z-front': () => zOrder('front'), 'z-forward': () => zOrder('forward'), 'z-backward': () => zOrder('backward'), 'z-back': () => zOrder('back'),
  'align-left': () => align('left'), 'align-center': () => align('center'), 'align-right': () => align('right'),
  'align-top': () => align('top'), 'align-middle': () => align('middle'), 'align-bottom': () => align('bottom'),
  'dist-h': () => distribute('h'), 'dist-v': () => distribute('v'),
  'attach-r': () => attach('r'), 'attach-l': () => attach('l'), 'attach-b': () => attach('b'), 'attach-t': () => attach('t'),
  'rot-r': () => rotateBy(90), 'rot-l': () => rotateBy(-90), 'flip-h': () => flip('h'), 'flip-v': () => flip('v'),
  group, ungroup,
  parent: selectParent, editText: () => S.sel && enterEdit(S.sel), resetStyle: resetStyle,
  slideAdd: () => addSlide(false), slideTitle: () => addSlide(true), slideDup: dupSlide, slideDel: delSlide,
  slideUp: () => moveSlide(-1), slideDown: () => moveSlide(1),
};
function resetStyle() {
  applyToSel(null, el => {
    const orig = el.getAttribute('data-ed-orig-style');
    if (orig != null) el.setAttribute('style', orig); else el.removeAttribute('style');
  });
}

// ---------------------------------------------------------------- キーボード
function onKey(e) {
  const mod = e.ctrlKey || e.metaKey;
  const k = e.key.toLowerCase();
  if (mod && k === 's') { e.preventDefault(); e.shiftKey ? openFileDialog('save') : save(); return; }
  if (mod && k === 'e') { e.preventDefault(); openExport(); return; }
  if (mod && k === 'o') { e.preventDefault(); openFileDialog('open'); return; }
  if ($('#exportDlg').open || $('#openDlg').open) return;
  if (S.editing) {
    if (e.key === 'Escape') { e.preventDefault(); if (!$('#palPop').hidden) closePalette(); else exitEdit(); }
    return;
  }
  const t = e.target;
  if (t.ownerDocument === document && t.matches?.('input,select,textarea')) return;
  if (mod && k === 'z') { e.preventDefault(); e.shiftKey ? redo() : undo(); return; }
  if (mod && k === 'y') { e.preventDefault(); redo(); return; }
  if (mod && k === 'd') { e.preventDefault(); duplicate(); return; }
  // コピー・切り取り・貼り付けは copy / cut / paste イベントで処理する（OSのクリップボードの画像も扱うため）
  if (mod && (k === 'c' || k === 'x' || k === 'v')) return;
  if (mod && k === 'a') { e.preventDefault(); selectAll(); return; }
  if (mod && k === 'g') { e.preventDefault(); e.shiftKey ? ungroup() : group(); return; }
  if (mod && k === 'b') { e.preventDefault(); toggleBold(); return; }
  if (mod && k === 'i') { e.preventDefault(); toggleItalic(); return; }
  if (mod && k === 'u') { e.preventDefault(); toggleUnderline(); return; }
  if (e.key === 'Escape') { if (!$('#palPop').hidden) closePalette(); else selectParent(); return; }
  if (e.key === 'Delete' || e.key === 'Backspace') { if (S.sel) { e.preventDefault(); removeSel(); } return; }
  if ((e.key === 'Enter' || e.key === 'F2') && S.sel && S.sels.length === 1) { e.preventDefault(); enterEdit(S.sel); return; }
  const arrows = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
  if (arrows[e.key]) {
    e.preventDefault();
    if (S.sel) { const [x, y] = arrows[e.key], n = e.shiftKey ? 10 : 1; nudge(x * n, y * n); }
    else if (e.key === 'ArrowUp' || e.key === 'ArrowLeft') showSlide(S.cur - 1);
    else showSlide(S.cur + 1);
    return;
  }
  if (!S.sel && (e.key === 'PageUp' || e.key === 'PageDown')) { e.preventDefault(); showSlide(S.cur + (e.key === 'PageUp' ? -1 : 1)); }
}

// ---------------------------------------------------------------- イベント登録
function bindFrame() {
  const d = S.doc;
  d.addEventListener('keydown', onKey);
  d.addEventListener('mousedown', e => { if (S.editing && !S.editing.contains(e.target)) exitEdit(); });
  d.addEventListener('pointerdown', () => closePalette());
  d.addEventListener('input', () => { markDirty(); scheduleThumb(); updateOverlay(); });
  d.addEventListener('selectionchange', () => {
    const sel = S.win.getSelection();
    if (S.editing && sel.rangeCount) {
      const r = sel.getRangeAt(0);
      if (!r.collapsed && S.editing.contains(r.commonAncestorContainer)) S.savedRange = r.cloneRange();
    }
  });
  d.addEventListener('paste', onPasteEvent);
  d.addEventListener('copy', e => onCopyEvent(e, false));
  d.addEventListener('cut', e => onCopyEvent(e, true));
}

function bindUI() {
  // 選択・移動
  hit.addEventListener('pointerdown', e => {
    if (e.button !== 0 || !S.doc) return;
    document.activeElement?.blur?.();
    closePalette();
    const additive = e.shiftKey || e.ctrlKey || e.metaKey;
    const t = pick(e.clientX, e.clientY);
    if (!t) { startMarquee(e, additive); return; }
    // Shift / Ctrl(⌘) ＋クリック：選択に追加・解除
    if (additive) {
      const target = addTarget(t);
      if (!target) { setStatus('複数選択できるのは同じ階層の要素だけです（Escで外側を選んでから選び直してください）', 'err'); return; }
      toggleSelect(target);
      if (S.sels.includes(target)) startMove(e, [...S.sels]);
      return;
    }
    // 複数選択中に、その中の要素をつかんだら全部を動かす（動かさなければその要素だけを選択）
    if (S.sels.length > 1) {
      const m = S.sels.find(s => s === t || s.contains(t));
      if (m) { startMove(e, [...S.sels], () => select(m)); return; }
    }
    const prev = S.sel;
    const target = clickTarget(t);
    const drill = prev && prev === target && target !== t;
    if (target !== prev || S.sels.length > 1) select(target);
    startMove(e, [target], () => { if (drill) select(childToward(target, t)); });
  });
  hit.addEventListener('dblclick', e => {
    const t = pick(e.clientX, e.clientY);
    if (t && S.sel && S.sel.contains(t)) enterEdit(S.sel, e.clientX, e.clientY);
  });
  hit.addEventListener('pointermove', e => {
    const t = pick(e.clientX, e.clientY);
    const target = t && clickTarget(t);
    if (!target || S.sels.includes(target)) { hoverBox.hidden = true; return; }
    placeBox(hoverBox, screenRect(target));
  });
  hit.addEventListener('pointerleave', () => { hoverBox.hidden = true; });
  hit.addEventListener('wheel', e => {
    // ホイールでスライド送り（選択中は無効）
    if (S.sel || Math.abs(e.deltaY) < 30) return;
    showSlide(S.cur + Math.sign(e.deltaY));
  }, { passive: true });
  selBox.querySelectorAll('.h').forEach(h => h.addEventListener('pointerdown', e => startResize(e, h.dataset.h)));

  addEventListener('keydown', onKey);
  document.addEventListener('paste', onPasteEvent);
  document.addEventListener('copy', e => onCopyEvent(e, false));
  document.addEventListener('cut', e => onCopyEvent(e, true));
  addEventListener('resize', fitStage);
  new ResizeObserver(fitStage).observe($('#stageWrap'));
  addEventListener('beforeunload', e => { if (S.dirty) { e.preventDefault(); e.returnValue = ''; } });

  // リボン：アイコン・ツールチップ・コマンド
  $$('[data-icon]').forEach(b => b.insertAdjacentHTML('afterbegin', iconSvg(b.dataset.icon)));
  if (IS_MAC) {
    $$('[title]').forEach(b => { b.title = b.title.replace(/Ctrl\+Shift\+/g, '⇧⌘').replace(/Ctrl\+/g, '⌘'); });
    $('#hint').textContent = $('#hint').textContent.replace('Shift・Ctrl＋クリック', 'Shift・⌘＋クリック');
  }
  $$('[data-cmd]').forEach(b => b.addEventListener('click', () => { closePalette(); CMD[b.dataset.cmd]?.(); }));
  $$('[data-pal]').forEach(b => b.addEventListener('click', e => { e.stopPropagation(); openPalette(b.dataset.pal, b.closest('.split')); }));
  $$('#tabs [data-tab]').forEach(b => b.addEventListener('click', () => showTab(b.dataset.tab)));
  const savedTab = readLS('ed-tab', 'home');
  if ($(`[data-pane="${savedTab}"]`)) showTab(savedTab);
  updateColorBars();
  updateRibbon();
  // ボタン操作で文字編集の選択範囲が消えないようにする
  $('#ribbon').addEventListener('mousedown', e => { if (e.target.closest('button')) e.preventDefault(); });
  $('#palPop').addEventListener('mousedown', e => { if (e.target.closest('button')) e.preventDefault(); });
  $('#palPop').addEventListener('pointerdown', e => e.stopPropagation());
  document.addEventListener('pointerdown', e => { if (!e.target.closest('#palPop, .split')) closePalette(); });
  $('#palImport').addEventListener('change', e => { importPalette(e.target.files[0]); e.target.value = ''; });
  $('#rFont').addEventListener('change', e => { setFont(e.target.value); e.target.value = ''; });
  $('#rFontSize').addEventListener('change', e => setFontSize(e.target.value));
  $('#rLineHeight').addEventListener('change', e => setLineHeight(e.target.value));
  $('#rBorderWidth').addEventListener('change', e => { if (e.target.value !== '') setBorderWidth(e.target.value); e.target.value = ''; });

  // ファイルダイアログ
  $('#saveNameInput').addEventListener('input', updateOkButton);
  $('#saveNameInput').addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); $('#openOk').click(); } });
  $('#openUp').onclick = () => OD.parent != null && browse(OD.parent);
  const goPath = async () => {
    const v = $('#openPathInput').value.trim().replace(/^"|"$/g, '');
    if (/\.html?$/i.test(v)) tryOpen(v); else browse(v);
  };
  $('#openGo').onclick = goPath;
  $('#openPathInput').addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); goPath(); } });
  $('#openOk').onclick = () => {
    if (OD.mode === 'save') {
      // フォルダを選んだ状態で「保存」を押したら、まずそのフォルダへ移動
      if (OD.selected?.type === 'dir') browse(OD.selected.path);
      else doSaveAs(saveTargetPath());
      return;
    }
    if (OD.selected) OD.selected.type === 'dir' ? browse(OD.selected.path) : tryOpen(OD.selected.path);
  };
  $('#openCancel').onclick = () => $('#openDlg').close();
  $('#openNative').onclick = pickNative;
  $('#openList').addEventListener('keydown', e => {
    if (e.key === 'Enter') $('#openOk').click();
    if (e.key === 'Backspace' && OD.parent != null) { e.preventDefault(); browse(OD.parent); }
  });
  $$('[data-insert]').forEach(b => { b.onclick = () => { closePalette(); insertShape(b.dataset.insert); }; });
  $('#imageInput').addEventListener('change', e => { onImageFile(e.target.files[0]); e.target.value = ''; });

  // スライド背景（右の詳細設定）
  $('#slideBg').addEventListener('input', e => setSlideBg(e.target.value));

  // 位置とサイズ
  const posField = (id, fn) => $(id).addEventListener('change', e => {
    const v = Number(e.target.value);
    if (!Number.isFinite(v)) return;
    applyToSel(null, el => fn(el, v));
  });
  posField('#pX', (el, v) => { const r = slideCoords(el), p = prepareMove(el); el.style.left = Math.round(p.left + v - r.x) + 'px'; });
  posField('#pY', (el, v) => { const r = slideCoords(el), p = prepareMove(el); el.style.top = Math.round(p.top + v - r.y) + 'px'; });
  posField('#pW', (el, v) => { prepareMove(el); el.style.width = Math.max(1, v) + 'px'; });
  posField('#pH', (el, v) => { prepareMove(el); el.style.height = Math.max(1, v) + 'px'; });
  posField('#pRot', (el, v) => { el.style.rotate = v ? v + 'deg' : ''; });

  // 文字
  $('#pFontSize').addEventListener('change', e => setFontSize(e.target.value));
  $('#bSizeUp').onclick = () => stepFont(2);
  $('#bSizeDown').onclick = () => stepFont(-2);
  $('#pColor').addEventListener('input', e => setTextColor(e.target.value));
  $('#bBold').onclick = toggleBold;
  $('#bItalic').onclick = toggleItalic;
  $('#bUnderline').onclick = toggleUnderline;
  $$('[data-align]').forEach(b => b.onclick = () => applyToSel(null, el => {
    el.style.textAlign = b.dataset.align;
    if (cs(el).display.includes('flex')) el.style.justifyContent = { left: 'flex-start', right: 'flex-end', center: 'center', justify: 'center' }[b.dataset.align];
  }));
  $('#pLineHeight').addEventListener('change', e => setLineHeight(e.target.value));
  $('#pFont').addEventListener('change', e => { setFont(e.target.value); e.target.value = ''; });

  // 塗りと枠線
  $('#pBg').addEventListener('input', e => { $('#pBgNone').checked = false; setFill(e.target.value); });
  $('#pBgNone').addEventListener('change', e => setFill(e.target.checked ? null : $('#pBg').value));
  $('#pBorderColor').addEventListener('input', e => setBorderColor(e.target.value));
  $('#pBorderWidth').addEventListener('change', e => applyToSel(null, el => {
    const w = Math.max(0, Number(e.target.value) || 0);
    if (isLineShape(el)) { el.querySelector('line')?.setAttribute('stroke-width', w); return; }
    el.style.border = w ? `${w}px solid ${$('#pBorderColor').value}` : 'none';
  }));
  $('#pRadius').addEventListener('change', e => applyToSel(null, el => { el.style.borderRadius = (Number(e.target.value) || 0) + 'px'; }));
  $('#pOpacity').addEventListener('input', e => applyToSel('op', el => { el.style.opacity = e.target.value; }));

  // その他
  $('#bReplaceImg').onclick = () => { S.imageMode = 'replace'; $('#imageInput').click(); };
  $('#bParent').onclick = selectParent;
  $('#bEditText').onclick = () => S.sel && enterEdit(S.sel);
  $('#bResetStyle').onclick = resetStyle;

  // パネル操作で文字編集の選択範囲が消えないようにする
  $('#props').addEventListener('mousedown', e => { if (S.editing && e.target.tagName === 'BUTTON') e.preventDefault(); });

  // エクスポート
  $$('input[name=etype],input[name=escope]').forEach(r => r.addEventListener('change', exportDest));
  $('#ePages').addEventListener('focus', () => { $('input[name=escope][value=pick]').checked = true; exportDest(); });
  $('#eRun').onclick = runExport;
}

init();
