// 重みの同期の欄（この端末の重み・Gist の重みを選んで、送る／受け取る／消す）。設定の窓と学習の窓の両方に置く。
// 通信と合わせ方は gist-weights.js
import { locked, openGist, readLogin } from './gist-api.js';
import { localWeights, receiveWeights, removeWeights, sendWeights, weightLabel } from './gist-weights.js';
import { btnHtml, esc } from './html.js';
import { trainer } from './train-state.js';

// 欄の中身。同じものを2か所に作るので、id ではなく class（gw-…）で指す
const HTML = `<div class="pickhead">この端末の重み（送るものを選ぶ）</div><div class="gistlist gw-local"></div>
  <div class="pickhead">Gist の重み（受け取る・消すものを選ぶ）</div><div class="gistlist gw-remote"></div>
  <div class="xferbtns"><button type="button" class="mini gw-send">重みを送る</button><button type="button" class="mini gw-get">重みを受け取る</button><button type="button" class="mini gw-del">選んだ Gist の重みを削除</button></div>
  <p class="note gw-status" role="status"></p>`;
let busy = false; // 通信中（2つの欄で共通）

// 選ぶ釦の一覧の HTML（押すたびに選ぶ・外す）。list：[値, 名前]、on：選んでいる値、none：空の時の文
const rows = (list, on, none) => list.map(([value, name]) => btnHtml(esc(name), { on: on.includes(value), data: { v: value }, pressed: on.includes(value) })).join('') || `<p class="note">${none}</p>`;
// 押した重みの釦を、選ぶ・外す
function toggle(e) {
  const b = e.target.closest('.gistlist button'); if (!b) return;
  b.setAttribute('aria-pressed', String(b.classList.toggle('on')));
}

// 1つの欄の部品を引く道具：part(名前) 要素／status(文) お知らせ／checked(名前) 選んでいる値の一覧
function partsOf(el) {
  const part = (name) => el.querySelector(`.gw-${name}`);
  return {
    part,
    status: (text) => { part('status').textContent = text; },
    checked: (name) => [...part(name).querySelectorAll('button.on')].map((e) => e.dataset.v),
  };
}
// 端末の一覧を作り直す（選んだ印は残す）
function renderLocal(ui) {
  ui.part('local').innerHTML = rows(localWeights(localStorage).map((w) => [w.file, w.name]), ui.checked('local'), 'この端末に重みはありません。');
}
// Gist の一覧を読んで作り直す
async function renderRemote(ui) {
  const { files } = await openGist(localStorage);
  const remote = Object.keys(files).filter((f) => weightLabel(f) !== null).map((f) => [f, weightLabel(f)]);
  ui.part('remote').innerHTML = rows(remote, ui.checked('remote'), 'Gist に重みはありません。');
}
// 通信をする操作 fn を1つだけ動かし、失敗は理由を出す
async function run(ui, wait, fn) {
  if (busy) return;
  busy = true; ui.status(wait);
  try { await locked(fn); } catch (e) { ui.status(e.message); }
  busy = false;
}

// ---- 3つの釦 ----
// 「重みを送る」：選んだこの端末の重みを Gist へ
function send(ui) {
  const names = ui.checked('local');
  if (!names.length) { ui.status('送る重みを「この端末の重み」から選んでください。'); return; }
  run(ui, '送っています…', async () => { await sendWeights(localStorage, names); await renderRemote(ui); ui.status('Gist に送りました。'); });
}
// 「重みを受け取る」：選んだ Gist の重みを端末の重みと合わせて、読み込み直す
function receive(ui) {
  const names = ui.checked('remote');
  if (!names.length) { ui.status('受け取る重みを「Gist の重み」から選んでください。'); return; }
  // 受け取ると読み込み直すので、学習している間は受け取らない
  if (trainer.running) { ui.status('学習を止めてから受け取ってください。'); return; }
  run(ui, '受け取っています…', async () => {
    const r = await receiveWeights(localStorage, names);
    if (!r.ok) { ui.status('受け取れませんでした（この端末の保存場所がいっぱいです）。元のままです。'); return; }
    if (!r.count) { ui.status('Gist にその重みはありません。'); return; }
    // 画面が持っている前の値で上書きしないように、知らせたらすぐ読み込み直す
    alert(`受け取りました。${r.dropped ? `重み ${r.dropped} 個は、枠がいっぱいで入りませんでした。` : ''}画面を読み込み直します。`);
    location.reload();
  });
}
// 「選んだ Gist の重みを削除」：確かめてから、Gist のファイルを消す
function remove(ui) {
  const names = ui.checked('remote');
  if (!names.length) { ui.status('消す重みを「Gist の重み」から選んでください。'); return; }
  if (!confirm(`Gist の重みを消します（この端末の重みは残ります）：\n${names.map(weightLabel).join('、')}`)) return;
  run(ui, '消しています…', async () => { await removeWeights(localStorage, names); await renderRemote(ui); ui.status('Gist から消しました。'); });
}

// 欄を el の中に作る。戻り値：renderLocal この端末の一覧を作り直す／refresh つないでいれば Gist も読み直す
export function mountWeights(el) {
  el.innerHTML = HTML;
  el.addEventListener('click', toggle);
  const ui = partsOf(el);
  for (const [name, fn] of [['send', send], ['get', receive], ['del', remove]]) ui.part(name).addEventListener('click', () => fn(ui));
  const refresh = () => {
    if (!readLogin(localStorage)) return;
    renderLocal(ui);
    run(ui, 'Gist を読んでいます…', async () => { await renderRemote(ui); ui.status(''); });
  };
  return { renderLocal: () => renderLocal(ui), refresh };
}
