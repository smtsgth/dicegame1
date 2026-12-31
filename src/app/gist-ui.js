// 「Gist で送受信」の窓：アクセストークンでつなぎ、設定・成績・重みを選んで送る／受け取る、Gist の重みを消す。通信は gist.js
import { GIST_FILES } from '../data/gist.js';
import { $, audio } from './core.js';
import { esc } from './html.js';
import { connect, disconnect, localWeights, openGist, readLogin, receive, removeWeights, send, weightLabel } from './gist.js';

const BUTTONS = ['gistconnect', 'gistdisconnect', 'gistsend', 'gistget', 'gistdel', 'gistclose'];
const status = (text) => { $('giststatus').textContent = text; };
const checked = (id) => [...$(id).querySelectorAll('input:checked')].map((e) => e.value);
const rows = (list, none) => list.map(([value, name]) => `<label><input type="checkbox" value="${esc(value)}" /><span>${esc(name)}</span></label>`).join('') || `<p class="note">${none}</p>`;
let busy = false;

// つないでいるかに合わせて、見せる部分を切り替える
function showLogin() {
  const on = !!readLogin(localStorage);
  $('gistlogin').hidden = on; $('gistmain').hidden = !on;
}
// 端末の重みと Gist の重みの一覧を作り直す
async function refresh() {
  $('gistlocal').innerHTML = rows(localWeights(localStorage).map((w) => [w.file, w.name]), 'この端末に重みはありません。');
  $('gistremote').innerHTML = '';
  const { files } = await openGist(localStorage);
  const remote = Object.keys(files).filter((f) => weightLabel(f) !== null).map((f) => [f, weightLabel(f)]);
  $('gistremote').innerHTML = rows(remote, 'Gist に重みはありません。');
}
// 通信をする操作 fn を1つだけ動かし、失敗は理由を出す
async function run(wait, fn) {
  if (busy) return;
  busy = true; status(wait);
  for (const id of BUTTONS) $(id).disabled = true;
  try { await fn(); } catch (e) { status(e.message); }
  for (const id of BUTTONS) $(id).disabled = false;
  busy = false;
}
async function doSend() {
  const groups = checked('gistgroups'), weights = checked('gistlocal');
  if (!groups.length && !weights.length) { status('送るものを選んでください。'); return; }
  await run('送っています…', async () => {
    await send(localStorage, groups, weights);
    await refresh();
    status('Gist に送りました。'); audio.sfx('ui');
  });
}
async function doReceive() {
  const groups = checked('gistgroups'), weights = checked('gistremote');
  if (!groups.length && !weights.length) { status('受け取るものを選んでください。'); return; }
  await run('受け取っています…', async () => {
    const r = await receive(localStorage, groups, weights);
    const lack = r.missing.filter((f) => Object.values(GIST_FILES).includes(f)).map((f) => (f === GIST_FILES.settings ? '設定' : '成績'));
    const note = lack.length ? `Gist に${lack.join('・')}はまだありません。` : '';
    if (!r.ok) { status('受け取れませんでした（この端末の保存場所がいっぱいです）。元のままです。'); return; }
    if (!r.count) { status(note); return; }
    status(`受け取りました。${note}${r.dropped ? `重み ${r.dropped} 個は、枠がいっぱいで入りませんでした。` : ''}読み込み直すと使えます。`);
    audio.sfx('ui');
    // 読み込み直すまでは、画面が持っている前の値で上書きしないように、ほかの操作をさせない
    $('gistmain').hidden = $('gistclose').hidden = true;
    $('gistreload').hidden = false;
  });
}
async function doDelete() {
  const weights = checked('gistremote');
  if (!weights.length) { status('消す重みを「Gist の重み」から選んでください。'); return; }
  if (!confirm(`Gist の重みを消します（この端末の重みは残ります）：\n${weights.map(weightLabel).join('、')}`)) return;
  await run('消しています…', async () => { await removeWeights(localStorage, weights); await refresh(); status('Gist から消しました。'); });
}
async function doConnect() {
  const token = $('gisttoken').value.trim();
  if (!token) { status('アクセストークンを入れてください。'); return; }
  await run('確かめています…', async () => {
    await connect(localStorage, token);
    $('gisttoken').value = ''; showLogin(); await refresh(); status('つながりました。');
  });
}
function open() {
  audio.sfx('ui'); status(''); showLogin();
  $('gistpanel').classList.remove('hidden');
  if (readLogin(localStorage)) run('Gist を読んでいます…', async () => { await refresh(); status(''); });
}
const close = () => { audio.sfx('ui'); $('gistpanel').classList.add('hidden'); };

// Claude のアーティファクトの中からは GitHub へ通信できないので、使えないことを示す
if (window.claude?.use) { $('gistbtn').disabled = true; $('gisthint').textContent = 'Gist の送受信は、このページでは使えません（公開版のページで使えます）'; }
$('gistbtn').addEventListener('click', open);
$('gistclose').addEventListener('click', close);
$('gistconnect').addEventListener('click', doConnect);
$('gistdisconnect').addEventListener('click', () => { disconnect(localStorage); showLogin(); status('接続を解除して、この端末のトークンを消しました。'); });
$('gistsend').addEventListener('click', doSend);
$('gistget').addEventListener('click', doReceive);
$('gistdel').addEventListener('click', doDelete);
$('gistreload').addEventListener('click', () => location.reload());
// 開いている間は、キーをゲームや設定の窓に渡さない
window.addEventListener('keydown', (e) => {
  if ($('gistpanel').classList.contains('hidden')) return;
  e.stopImmediatePropagation();
  if (e.code === 'Escape' && !busy && !$('gistclose').hidden) { e.preventDefault(); close(); }
}, true);
