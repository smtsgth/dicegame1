// CPU 設定の窓の、ニューラルの部分：使う重み・先読みの手数・通常の CPU の考え方との併用
import { $, audio } from './core.js';
import { esc } from './html.js';
import { listSaves, loadBrain } from './weights.js';

// CPU設定：ニューラルのCPUが使う重みを選ぶ釦（「学習中の重み」か、保存した重みのどれか）・先読みの手数・通常のCPUの考え方との併用
// 併用は、先読みで良い手が見つからない時の動き方なので、先読みが「なし」の時は出さない
export function nnWeightsHtml(slot) {
  if (!slot.nn) return '';
  const list = listSaves(), cur = list.some((s) => s.id === slot.nnw) ? slot.nnw : '', depth = slot.nnDepth ?? 2;
  const b = (id, label) => `<button type="button" class="sp${id === cur ? ' on' : ''}" data-nnw="${esc(id)}">${esc(label)}</button>`;
  return `<div class="nnw"><div class="aichead">使う重み</div><div class="nnwlist">${b('', '学習中の重み')}${list.map((s) => b(s.id, s.name)).join('')}</div>
    <div class="aichead">先読み（数手先まで動かして、サイコロが消える動きを探す。多いほど強いが、考えるのに時間がかかる）</div>
    <div class="nnwlist">${[0, 1, 2, 3, 4, 5, 6, 8, 10].map((d) => `<button type="button" class="sp${d === depth ? ' on' : ''}" data-nnd="${d}">${d ? d + '手' : 'なし'}</button>`).join('')}</div>${depth ? `
    <div class="aichead">通常のCPUの考え方を併用（先読みで良い手が見つからない時に、このCPUの強さ・性格の設定で考える。強くなるが、重みの違いは出にくくなる）</div>
    <div class="nnwlist">${['オフ', 'オン'].map((label, v) => `<button type="button" class="sp${!!v === !!slot.nnMix ? ' on' : ''}" data-nnm="${v}" aria-pressed="${!!v === !!slot.nnMix}">${label}</button>`).join('')}</div>` : ''}</div>`;
}
// CPU 設定の窓の、ニューラルの切り替え・使う重み・先読みの手数・併用の釦の動きをつなぐ
export function bindNnSlot(ui) {
  $('ainn').addEventListener('click', (e) => {
    const b = e.target.closest('[data-nn], [data-nnw], [data-nnd], [data-nnm]'); if (!b) return;
    const slot = ui.slot(), { nn, nnw, nnd, nnm } = b.dataset;
    if (nn !== undefined) slot.nn = !slot.nn;
    else if (nnd !== undefined) slot.nnDepth = Number(nnd);
    else if (nnm !== undefined) slot.nnMix = nnm === '1';
    else slot.nnw = nnw;
    audio.sfx('ui'); if (nn !== undefined) loadBrain(); ui.render();
  });
}
