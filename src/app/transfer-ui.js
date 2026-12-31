// 「データの引き継ぎ」の窓：選んだ区分をファイルに書き出す／ファイルを選んで、この端末の記録と合わせる。中身の扱いは transfer.js
import { APP_NAME } from '../data/app.js';
import { TRANSFER_GROUPS } from '../data/transfer.js';
import { $, audio } from './core.js';
import { esc } from './html.js';
import { applyBundle, makeBundle, readBundle } from './transfer.js';

const names = (groups) => TRANSFER_GROUPS.filter(([g]) => groups.includes(g)).map((x) => x[1]).join('・');
const checked = () => [...$('xfergroups').querySelectorAll('input:checked')].map((e) => e.value);
const status = (text) => { $('xferstatus').textContent = text; };
let bundle = null; // 選んだファイルの中身
let downloads = null; // Claude のアーティファクトで開いた時の、ファイルを渡す窓口（ふつうのページには無い）

// 文字列 text をファイル name として渡す。渡せたら true
async function saveFile(name, text) {
  if (window.claude?.use) {
    const api = await downloads;
    if (!api) return false;
    try { await api.save({ filename: name, data: text }); return true; } catch (e) { return false; }
  }
  const a = document.createElement('a'), url = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
  a.href = url; a.download = name;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  return true;
}
// 窓を開いた時・ファイルを選び直す時の様子にする
function reset() {
  bundle = null;
  $('xferload').hidden = $('xferreload').hidden = true;
  $('xferclose').hidden = false;
  status('');
}
function open() {
  audio.sfx('ui');
  if (window.claude?.use && !downloads) downloads = window.claude.use('downloads').catch(() => null);
  reset();
  $('xferpanel').classList.remove('hidden');
}
const close = () => { audio.sfx('ui'); $('xferpanel').classList.add('hidden'); };
async function exportData() {
  const groups = checked();
  if (!groups.length) { status('書き出す区分を選んでください。'); return; }
  const d = new Date(), day = `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}`;
  const ok = await saveFile(`${APP_NAME}-引き継ぎ-${day}.json`, makeBundle(localStorage, groups));
  status(ok ? `${names(groups)}を書き出しました。このファイルを別の端末に送って、そこで読み込んでください。` : '書き出せませんでした。');
}
// ファイルが選ばれた：中身を確かめて、「読み込む」釦を出す
async function chooseFile(e) {
  const file = e.target.files[0]; e.target.value = ''; if (!file) return;
  reset();
  try {
    bundle = readBundle(await file.text());
  } catch (err) { status('読み込めませんでした：' + err.message); return; }
  const when = bundle.made ? new Date(bundle.made).toLocaleString('ja-JP') : '';
  status(`${when} のファイルです。中身：${names(bundle.groups) || 'なし'}。上で選んだ区分を読み込みます。`);
  $('xferload').hidden = !bundle.groups.length;
}
function load() {
  const groups = checked().filter((g) => bundle.groups.includes(g));
  if (!groups.length) { status('ファイルに入っている区分を選んでください。'); return; }
  let r = { ok: false };
  try { r = applyBundle(localStorage, bundle, groups); } catch (e) { /* 保存を禁じたブラウザ・壊れた中身 */ }
  if (!r.ok) { status('読み込めませんでした（この端末の保存場所がいっぱいか、使えません）。元のままです。'); return; }
  audio.sfx('ui');
  status(`${names(groups)}を読み込みました。${r.dropped ? `保存した重み ${r.dropped} 個は、枠がいっぱいで入りませんでした。` : ''}読み込み直すと使えます。`);
  // 読み込み直すまでは、画面が持っている前の値で上書きしないように、ほかの操作をさせない
  $('xferload').hidden = $('xferclose').hidden = true;
  $('xferreload').hidden = false;
}

$('xfergroups').innerHTML = TRANSFER_GROUPS.map(([g, name, note]) =>
  `<label><input type="checkbox" value="${g}" checked /><span><b>${esc(name)}</b><small>${esc(note)}</small></span></label>`).join('');
$('xferbtn').addEventListener('click', open);
$('xferclose').addEventListener('click', close);
$('xferexport').addEventListener('click', exportData);
$('xferimport').addEventListener('click', () => $('xferfile').click());
$('xferfile').addEventListener('change', chooseFile);
$('xferload').addEventListener('click', load);
$('xferreload').addEventListener('click', () => location.reload());
// 開いている間は、キーをゲームや設定の窓に渡さない
window.addEventListener('keydown', (e) => {
  if ($('xferpanel').classList.contains('hidden')) return;
  e.stopImmediatePropagation();
  if (e.code === 'Escape' && !$('xferclose').hidden) { e.preventDefault(); close(); }
}, true);
