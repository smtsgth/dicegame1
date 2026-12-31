// 重みの同期の欄（この端末の重み・Gist の重みを選んで、送る／受け取る／消す）。設定の窓と学習の窓の両方に置く
import { esc } from './html.js';
import { localWeights, locked, openGist, readLogin, receive, removeWeights, send, weightLabel } from './gist.js';
import { trainer } from './train-state.js';

const HTML = `<div class="pickhead">この端末の重み（送るものを選ぶ）</div><div class="gistlist gw-local"></div>
  <div class="pickhead">Gist の重み（受け取る・消すものを選ぶ）</div><div class="gistlist gw-remote"></div>
  <div class="xferbtns"><button type="button" class="mini gw-send">重みを送る</button><button type="button" class="mini gw-get">重みを受け取る</button><button type="button" class="mini gw-del">選んだ Gist の重みを削除</button></div>
  <p class="note gw-status" role="status"></p>`;
let busy = false; // 通信中（2つの欄で共通）

const rows = (list, on, none) => list.map(([value, name]) => `<label><input type="checkbox" value="${esc(value)}"${on.includes(value) ? ' checked' : ''} /><span>${esc(name)}</span></label>`).join('') || `<p class="note">${none}</p>`;

// 欄を el の中に作る。戻り値：renderLocal この端末の一覧を作り直す／refresh Gist も読み直す
export function mountWeights(el) {
  el.innerHTML = HTML;
  const q = (name) => el.querySelector(`.gw-${name}`);
  const status = (text) => { q('status').textContent = text; };
  const checked = (name) => [...q(name).querySelectorAll('input:checked')].map((e) => e.value);
  // 一覧を作り直しても、付けた印は残す
  const renderLocal = () => { q('local').innerHTML = rows(localWeights(localStorage).map((w) => [w.file, w.name]), checked('local'), 'この端末に重みはありません。'); };
  const renderRemote = async () => {
    const { files } = await openGist(localStorage);
    const remote = Object.keys(files).filter((f) => weightLabel(f) !== null).map((f) => [f, weightLabel(f)]);
    q('remote').innerHTML = rows(remote, checked('remote'), 'Gist に重みはありません。');
  };
  // 通信をする操作 fn を1つだけ動かし、失敗は理由を出す
  async function run(wait, fn) {
    if (busy) return;
    busy = true; status(wait);
    try { await locked(fn); } catch (e) { status(e.message); }
    busy = false;
  }
  const refresh = () => { renderLocal(); status(''); return run('Gist を読んでいます…', async () => { await renderRemote(); status(''); }); };

  q('send').addEventListener('click', () => {
    const weights = checked('local');
    if (!weights.length) { status('送る重みを「この端末の重み」から選んでください。'); return; }
    run('送っています…', async () => { await send(localStorage, [], weights); await renderRemote(); status('Gist に送りました。'); });
  });
  q('get').addEventListener('click', () => {
    const weights = checked('remote');
    if (!weights.length) { status('受け取る重みを「Gist の重み」から選んでください。'); return; }
    // 受け取ると読み込み直すので、学習している間は受け取らない
    if (trainer.running) { status('学習を止めてから受け取ってください。'); return; }
    run('受け取っています…', async () => {
      const r = await receive(localStorage, [], weights);
      if (!r.ok) { status('受け取れませんでした（この端末の保存場所がいっぱいです）。元のままです。'); return; }
      if (!r.count) { status('Gist にその重みはありません。'); return; }
      // 画面が持っている前の値で上書きしないように、知らせたらすぐ読み込み直す
      alert(`受け取りました。${r.dropped ? `重み ${r.dropped} 個は、枠がいっぱいで入りませんでした。` : ''}画面を読み込み直します。`);
      location.reload();
    });
  });
  q('del').addEventListener('click', () => {
    const weights = checked('remote');
    if (!weights.length) { status('消す重みを「Gist の重み」から選んでください。'); return; }
    if (!confirm(`Gist の重みを消します（この端末の重みは残ります）：\n${weights.map(weightLabel).join('、')}`)) return;
    run('消しています…', async () => { await removeWeights(localStorage, weights); await renderRemote(); status('Gist から消しました。'); });
  });
  return { renderLocal, refresh: () => (readLogin(localStorage) ? refresh() : null) };
}
