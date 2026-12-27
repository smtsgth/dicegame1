// お題の一覧の窓（自動作成の操作は puzzle-gen-ui.js）
import { PZ_LEVELS } from '../data/puzzle-levels.js';
import { PUZZLES } from '../data/puzzles.js';
import { pzConds, pzGoalText } from '../game/puzzle-data.js';
import { initPzGen } from './puzzle-gen-ui.js';
import { $, audio } from './core.js';
import { btnHtml } from './html.js';
import { pzDoneCount, pzIsDone } from './puzzle-store.js';

let pzTab = 'l1'; // 開いている段階のタブ
let onPick; // 問題を選んだ時に呼ぶ関数（puzzle-mode.js から受け取る）
// 起動の時に1度だけ呼ぶ
export function initPzList(pick) { onPick = pick; }
// 難易度のタブ1つ（名前・説明・解いた数）と、問題の釦1つ
const tabHtml = ([l, name, sub]) => btnHtml(`${name}<small>${sub}</small><small>${pzDoneCount(l)}/${PUZZLES[l].length}</small>`,
  { cls: 'sp', on: l === pzTab, data: { l }, title: sub });
const puzzleHtml = (P, i) => btnHtml(`${i + 1}<small>${P.m}手</small>`, // 一覧の1問（番号と手数）
  { cls: pzIsDone(pzTab, i) ? 'pzb done' : 'pzb', data: { i }, title: `${[pzGoalText(P), ...pzConds(P).map((c) => c.text)].join('・')}（${P.m}回）` });
// お題の一覧：難易度のタブと、問題のボタン（解いたものに印）
function renderPzList() {
  const lv = pzTab;
  $('pzgen').hidden = lv !== 'cu'; // 自動作成の操作は、自作を選んでいる時だけ出す
  $('pztabs').innerHTML = PZ_LEVELS.map(tabHtml).join('');
  $('pzgrid').innerHTML = PUZZLES[lv].map(puzzleHtml).join('');
}
// お題の一覧を開く（lv を渡すと、その段階のタブで）
export function openPzList(lv = pzTab) {
  pzTab = lv;
  audio.init(); audio.sfx('ui');
  renderPzList();
  $('pzlist').classList.remove('hidden');
}
initPzGen(renderPzList);
$('pzbtn').addEventListener('click', () => openPzList());
$('pzlistclose').addEventListener('click', () => { audio.sfx('ui'); $('pzlist').classList.add('hidden'); }); // お題の途中なら、そのまま続けられる
$('pztabs').addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) { pzTab = b.dataset.l; audio.sfx('ui'); renderPzList(); } });
$('pzgrid').addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) { audio.sfx('ui'); onPick(pzTab, Number(b.dataset.i)); } });
