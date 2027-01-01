// CPU 設定の窓の、ニューラルの部分：使う重み・先読みの手数・通常の CPU の考え方との併用
import { $, audio } from './core.js';
import { btnHtml, esc } from './html.js';
import { listSaves, loadBrain } from './weight-slots.js';

// 説明の吹き出しを出す「？」
const tipBtn = (key) => `<button type="button" class="tipq" data-tip="${key}" aria-label="説明">？</button>`;
const DEPTHS = [0, 1, 2, 3, 4, 5, 6, 8, 10]; // 選べる先読みの手数
// CPU設定：ニューラルのCPUが使う重みを選ぶ釦（「学習中の重み」か、保存した重みのどれか）・先読みの手数・通常のCPUの考え方との併用
// 併用は、先読みで良い手が見つからない時の動き方なので、先読みが「なし」の時は出さない
export function nnSlotHtml(slot) {
  const main = btnHtml('ニューラルネットで動く', { cls: 'tg nnbtn', on: slot.nn, data: { nn: '' }, pressed: slot.nn }) + tipBtn('nn');
  return main + (slot.nn ? choicesHtml(slot) : '');
}
// 重み・先読み・併用の、見出しと選ぶ釦
function choicesHtml(slot) {
  const list = listSaves(), cur = list.some((s) => s.id === slot.nnw) ? slot.nnw : '', depth = slot.nnDepth ?? 2;
  // 見出しと、横に並べた選ぶ釦
  const row = (head, tip, btns) => `<div class="aichead">${head}${tipBtn(tip)}</div><div class="nnwlist">${btns.join('')}</div>`;
  const weights = [{ id: '', name: '学習中の重み' }, ...list].map((s) => btnHtml(esc(s.name), { cls: 'sp', on: s.id === cur, data: { nnw: s.id } }));
  const depths = DEPTHS.map((d) => btnHtml(d ? d + '手' : 'なし', { cls: 'sp', on: d === depth, data: { nnd: d } }));
  const mix = ['オフ', 'オン'].map((label, v) => btnHtml(label, { cls: 'sp', on: !!v === !!slot.nnMix, data: { nnm: v }, pressed: !!v === !!slot.nnMix }));
  const val = ['オフ', 'オン'].map((label, v) => btnHtml(label, { cls: 'sp', on: !!v === (slot.nnv !== 0), data: { nnv: v }, pressed: !!v === (slot.nnv !== 0) }));
  return `<div class="nnw">${row('使う重み', 'weights', weights)}
    ${row('ニューラルネットの先読み（自分の行動）', 'depth', depths)}
    ${depth >= 2 ? row('先読みで価値の見積もりを使う', 'value', val) : ''}
    ${depth ? row('通常のCPUの考え方を併用', 'mix', mix) : ''}</div>`;
}
// CPU 設定の窓の、ニューラルの切り替え・使う重み・先読みの手数・併用の釦の動きをつなぐ
export function bindNnSlot(ui) {
  $('ainn').addEventListener('click', (e) => {
    const b = e.target.closest('[data-nn], [data-nnw], [data-nnd], [data-nnm], [data-nnv]'); if (!b) return;
    const slot = ui.slot(), { nn, nnw, nnd, nnm, nnv } = b.dataset;
    if (nn !== undefined) slot.nn = !slot.nn;
    else if (nnd !== undefined) slot.nnDepth = Number(nnd);
    else if (nnm !== undefined) slot.nnMix = nnm === '1';
    else if (nnv !== undefined) slot.nnv = Number(nnv);
    else slot.nnw = nnw;
    audio.sfx('ui'); if (nn !== undefined) loadBrain(); ui.render();
  });
}
