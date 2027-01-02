// 学習の窓の「対戦相手」：相手の数と、相手ごとの CPU の設定・使う重みを選ぶ（覚えるのは opponent.js）
import { AI_LEVELS, AI_LEVEL_NAMES } from '../ai.js';
import { $ } from './core.js';
import { esc } from './html.js';
import { setFoe, setOpp } from './opponent.js';
import { trainer } from './train-state.js';
import { listSaves } from './weight-slots.js';

const CUSTOM = 4; // 選べる「細かく設定」の CPU の数（CPU1〜4）
// [値, 名前] の一覧を選択肢にする。now：選んでいる値
const options = (list, now) => list.map(([v, name]) => `<option value="${esc(v)}"${v === now ? ' selected' : ''}>${esc(name)}</option>`).join('');
// CPU の選択肢。値は 強さの名前か 'c0'〜（細かく設定した CPU）。'' は上の「他のCPUの設定」と同じ
const cpuList = () => [['', '上と同じ'], ...Object.keys(AI_LEVELS).map((k) => [k, AI_LEVEL_NAMES[k]]),
  ...Array.from({ length: CUSTOM }, (_, i) => ['c' + i, `カスタム${i + 1}`])];
// 重みの選択肢
const weightList = () => [['', '通常のCPU'], ['cur', 'いまの重み'], ...listSaves().map((s) => [s.id, s.name])];
// 相手1体の行
function rowHtml(seat, i, off) {
  const cpu = seat.level === 'custom' ? 'c' + seat.slot : seat.level, dis = off ? ' disabled' : '';
  return `<div class="foerow" data-i="${i}"><span>相手${i + 1}</span>
    <select data-k="cpu" aria-label="相手${i + 1}のCPU"${dis}>${options(cpuList(), cpu)}</select>
    <select data-k="w" aria-label="相手${i + 1}の重み"${dis}>${options(weightList(), seat.w)}</select></div>`;
}
// 欄を今の値に合わせる（学習中は変えられない）
export function renderFoes() {
  const { opp, running } = trainer;
  $('trainfoesn').value = $('trainfoesnval').textContent = opp.count;
  $('trainfoesn').disabled = running;
  $('trainfoelist').innerHTML = opp.seats.slice(0, opp.count).map((s, i) => rowHtml(s, i, running)).join('');
}
// 数のつまみと、相手ごとの選択の動きをつなぐ
export function bindFoes() {
  $('trainfoesn').addEventListener('input', (e) => setOpp({ count: +e.target.value }));
  $('trainfoelist').addEventListener('change', (e) => {
    const i = +e.target.closest('.foerow').dataset.i, v = e.target.value;
    if (e.target.dataset.k === 'w') setFoe(i, { w: v });
    else setFoe(i, /^c\d$/.test(v) ? { level: 'custom', slot: +v[1] } : { level: v });
  });
}
