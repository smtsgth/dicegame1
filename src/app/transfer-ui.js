// 設定の窓の折り畳み「設定・成績・重みの復元保存」：選んだ区分をファイルに保存する／ファイルを選んで、この端末の記録と合わせる。中身の扱いは transfer.js
import { APP_NAME } from '../data/app.js';
import { TRANSFER_GROUPS } from '../data/transfer.js';
import { $, audio } from './core.js';
import { download } from './download.js';
import { btnHtml, esc } from './html.js';
import { applyBundle, makeBundle, readBundle } from './transfer.js';

const names = (groups) => TRANSFER_GROUPS.filter(([g]) => groups.includes(g)).map((x) => x[1]).join('・');
// 選んでいる区分の一覧
const checked = () => [...$('xfergroups').querySelectorAll('button.on')].map((e) => e.dataset.g);
// この欄のお知らせ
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
  download(name, text, 'application/json');
  return true;
}
// ファイルを選び直す時の様子にする
function reset() {
  bundle = null;
  $('xferload').hidden = true;
  status('');
}
// 開いた時：アーティファクトなら、ファイルを渡す窓口を用意しておく
function open() {
  if (window.claude?.use && !downloads) downloads = window.claude.use('downloads').catch(() => null);
  reset();
}
// 「ファイルに保存」：選んだ区分を1つのファイルにする（名前には今日の日付を入れる）
async function exportData() {
  const groups = checked();
  if (!groups.length) { status('保存する区分を選んでください。'); return; }
  const d = new Date(), day = `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}`;
  const ok = await saveFile(`${APP_NAME}-保存-${day}.json`, makeBundle(localStorage, groups));
  status(ok ? `${names(groups)}をファイルに保存しました。このファイルから復元できます。` : '保存できませんでした。');
}
// ファイルが選ばれた：中身を確かめて、「読み込む」釦を出す
async function chooseFile(e) {
  const file = e.target.files[0]; e.target.value = ''; if (!file) return;
  reset();
  try {
    bundle = readBundle(await file.text());
  } catch (err) { status('復元できませんでした：' + err.message); return; }
  const when = bundle.made ? new Date(bundle.made).toLocaleString('ja-JP') : '';
  status(`${when} のファイルです。中身：${names(bundle.groups) || 'なし'}。上で選んだ区分を復元します。`);
  $('xferload').hidden = !bundle.groups.length;
}
// 「復元する」：ファイルの中身を端末の記録と合わせて、読み込み直す
function load() {
  const groups = checked().filter((g) => bundle.groups.includes(g));
  if (!groups.length) { status('ファイルに入っている区分を選んでください。'); return; }
  let r = { ok: false };
  try { r = applyBundle(localStorage, bundle, groups); } catch (e) { /* 保存を禁じたブラウザ・壊れた中身 */ }
  if (!r.ok) { status('復元できませんでした（この端末の保存場所がいっぱいか、使えません）。元のままです。'); return; }
  audio.sfx('ui');
  // 画面が持っている前の値で上書きしないように、知らせたらすぐ読み込み直す
  alert(`${names(groups)}を復元しました。${r.dropped ? `保存した重み ${r.dropped} 個は、枠がいっぱいで入りませんでした。` : ''}画面を読み込み直します。`);
  location.reload();
}

// 区分の釦（始めは全部を選んでおく）。押すたびに選ぶ・外す
$('xfergroups').innerHTML = TRANSFER_GROUPS.map(([g, name, note]) =>
  btnHtml(`<b>${esc(name)}</b><small>${esc(note)}</small>`, { on: true, data: { g }, pressed: true })).join('');
$('xfergroups').addEventListener('click', (e) => {
  const b = e.target.closest('button'); if (!b) return;
  b.setAttribute('aria-pressed', String(b.classList.toggle('on')));
});
$('restore').addEventListener('toggle', () => { if ($('restore').open) open(); });
$('xferexport').addEventListener('click', exportData);
$('xferimport').addEventListener('click', () => $('xferfile').click());
$('xferfile').addEventListener('change', chooseFile);
$('xferload').addEventListener('click', load);
