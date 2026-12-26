// 学習の窓の「保存した重み」：保存枠の一覧・保存・呼び出し・削除・ファイルの書き出しと読み込み
import { $, audio } from './core.js';
import { esc } from './html.js';
import { MAX_SAVES, deleteWeights, exportWeights, importWeights, listSaves, loadWeights, loaded, saveWeights, trainer } from './weights.js';

let onChange; // 重みが変わった時に呼ぶ（学習の窓の表示を作り直す）
let saveSel = '';   // 保存先の枠（空なら新しい枠）
// 保存した重み 1 つぶんの行：呼び出す釦（いま使っているものは色つき）・試合数・書き出し・消す
function saveItemHtml(s) {
  const id = esc(s.id);
  return `<div class="saveitem"><button type="button" class="sp${s.id === loaded.id ? ' on' : ''}" data-load="${id}" ${trainer.running ? 'disabled' : ''}>${esc(s.name)}</button>
    <span class="sn"></span><span class="si">${s.games.toLocaleString()}試合</span>
    <button type="button" class="mini" data-export="${id}">書出</button><button type="button" class="mini" data-del="${id}">消す</button></div>`;
}
// 保存した重みの一覧と、保存枠の数の表示を作る
export function renderSaves() {
  const list = listSaves();
  if (saveSel && !list.some((s) => s.id === saveSel)) saveSel = '';
  $('saveslots').innerHTML = [['', '＋新しい枠'], ...list.map((s) => [s.id, s.name])].map(([id, n]) => `<button type="button" class="${id === saveSel ? 'on' : ''}" data-slot="${esc(id)}">${esc(n)}</button>`).join('');
  $('wexport').textContent = saveSel ? '選んだ枠を書き出す' : 'いまの重みを書き出す';
  $('wimport').textContent = saveSel ? 'ファイルをこの枠へ' : 'ファイルを新しい枠へ';
  $('wimportcur').disabled = trainer.running;
  $('saveweights').textContent = saveSel ? 'この枠に上書き保存' : 'いまの重みを保存';
  $('savecount').textContent = `${list.length} / ${MAX_SAVES}`;
  $('savelist').innerHTML = list.map(saveItemHtml).join('') || '<p class="note">まだありません。</p>';
}
// 重みの保存の結果 r を知らせる：うまくいけば音、だめなら理由。tip：いっぱいの時の勧め。うまくいったら true
function saved(r, tip) {
  if (r === 'full') alert(`保存できるのは ${MAX_SAVES} 個までです。いらないものを消すか、${tip}上書きしてください。`);
  else if (r === 'fail') alert('保存できませんでした（この端末の保存場所がいっぱいです）。');
  else { audio.sfx('ui'); return true; }
  return false;
}
// ファイルの書き出し・読み込みの釦の動きをつなぐ
function bindFiles() {
  const download = ({ name, bytes }) => {
    const a = document.createElement('a'), url = URL.createObjectURL(new Blob([bytes], { type: 'application/octet-stream' }));
    a.href = url; a.download = `${name.replace(/[\\/:*?"<>|]/g, '_')}.safetensors`; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 1000);
  };
  let fileTarget = '';
  $('wexport').addEventListener('click', () => { const f = exportWeights(saveSel); if (f) { audio.sfx('ui'); download(f); } else alert('書き出す重みがありません。'); });
  $('savelist').addEventListener('click', (e) => { const x = e.target.closest('[data-export]'), f = x && exportWeights(x.dataset.export); if (f) { audio.sfx('ui'); download(f); } });
  $('wimport').addEventListener('click', () => { fileTarget = saveSel; $('wfile').click(); });
  $('wimportcur').addEventListener('click', () => { fileTarget = 'cur'; $('wfile').click(); });
  $('wfile').addEventListener('change', async (e) => {
    const file = e.target.files[0]; e.target.value = ''; if (!file) return;
    try {
      saved(importWeights(new Uint8Array(await file.arrayBuffer()), file.name, fileTarget), '枠を選んで');
    } catch (err) { alert('読み込めませんでした：' + err.message); }
    onChange();
  });
}
// 保存・呼び出し・削除の釦の動きをつなぐ
function bindSaves() {
  $('saveslots').addEventListener('click', (e) => {
    const b = e.target.closest('[data-slot]'); if (!b) return;
    saveSel = b.dataset.slot; const s = listSaves().find((x) => x.id === saveSel);
    $('savename').value = s ? s.name : ''; audio.sfx('ui'); renderSaves();
  });
  $('saveweights').addEventListener('click', () => {
    const name = $('savename').value || (saveSel ? listSaves().find((s) => s.id === saveSel).name : '');
    if (saved(saveWeights(name, saveSel), '同じ名前で')) $('savename').value = '';
    onChange();
  });
  $('savelist').addEventListener('click', (e) => {
    const l = e.target.closest('[data-load]'), d = e.target.closest('[data-del]');
    if (l && !trainer.running) { audio.sfx('ui'); loadWeights(l.dataset.load); onChange(); }
    else if (d && confirm('この重みを消します。よろしいですか？')) { deleteWeights(d.dataset.del); onChange(); }
  });
}
// 保存した重みの釦の動きをつなぐ。change：重みが変わった時に呼ぶ関数
export function initSaves(change) { onChange = change; bindFiles(); bindSaves(); }
