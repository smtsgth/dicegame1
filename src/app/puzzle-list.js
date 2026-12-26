// お題の一覧の窓と、お題の自動作成（作るのは puzzle-gen-worker.js の専用ソルバー）
import { PZ_LEVELS } from '../data/puzzle-levels.js';
import { PUZZLES } from '../data/puzzles.js';
import { pzGoalText } from '../game/puzzle-data.js';
import { $, audio } from './core.js';
import { btnHtml } from './html.js';
import { MAX_CUSTOM, addCustom, clearCustom, pzDoneCount, pzIsDone } from './puzzle-store.js';

let pzTab = 'l1'; // 開いている段階のタブ
let onPick; // 問題を選んだ時に呼ぶ関数（puzzle-mode.js から受け取る）
export function initPzList(pick) { onPick = pick; }
// 難易度のタブ1つ（名前・説明・解いた数）と、問題の釦1つ
const tabHtml = ([l, name, sub]) => btnHtml(`${name}<small>${sub}</small><small>${pzDoneCount(l)}/${PUZZLES[l].length}</small>`,
  { cls: 'sp', on: l === pzTab, data: { l }, title: sub });
const puzzleHtml = (P, i) => btnHtml(`${i + 1}<small>${P.m}手</small>`,
  { cls: pzIsDone(pzTab, i) ? 'pzb done' : 'pzb', data: { i }, title: `${pzGoalText(P)}（${P.m}回）` });
// お題の一覧：難易度のタブと、問題のボタン（解いたものに印）
function renderPzList() {
  const lv = pzTab;
  $('pzgen').hidden = lv !== 'cu'; // 自動作成の操作は、自作を選んでいる時だけ出す
  $('pztabs').innerHTML = PZ_LEVELS.map(tabHtml).join('');
  $('pzgrid').innerHTML = PUZZLES[lv].map(puzzleHtml).join('');
}
// ---- お題の自動作成：Web Worker の専用ソルバーに作らせる ----
let genW = null;
// 自動作成の状態の文字を出す
function genStatus(t) { $('pzgenst').textContent = t; }
// 自動作成の Worker を止める
function stopGen() { if (genW) { genW.terminate(); genW = null; } $('pzgenbtn').disabled = false; }
// 自作のお題を自動作成する：専用の Worker で、選んだ難易度・数のお題を作って端末に保存する
function startGen() {
  if (genW) return;
  const lv = 'l' + $('pzgenlv').value, count = +$('pzgencnt').value;
  if (PUZZLES.cu.length >= MAX_CUSTOM) { genStatus(`自作は ${MAX_CUSTOM} 問までです。いらないものを消してください。`); return; }
  try {
    genW = new Worker(new URL('./puzzle-gen-worker.js', import.meta.url), { type: 'module' });
  } catch (e) { genStatus('この端末では自動作成を使えません。'); return; }
  $('pzgenbtn').disabled = true; genStatus('作っています…');
  genW.onmessage = (e) => {
    const m = e.data;
    if (m.puzzle) { addCustom(m.puzzle); renderPzList(); genStatus(`作っています… ${m.made} / ${count}`); }
    if (m.done) { genStatus(`${m.made} 問できました${m.made >= count ? '' : '（時間内にここまで。もう一度つくると増えます）'}`); stopGen(); }
  };
  genW.onerror = () => { genStatus('作れませんでした。'); stopGen(); };
  genW.postMessage({ id: 1, level: lv, count, seed: (Date.now() % 2147483646) + 1, all: false });
}
// 自動作成の難易度・数の表示を更新する
const syncGenUI = () => { $('pzgenlvval').textContent = 'Lv.' + $('pzgenlv').value; $('pzgencntval').textContent = $('pzgencnt').value; };
$('pzgenlv').addEventListener('input', syncGenUI);
$('pzgencnt').addEventListener('input', syncGenUI);
$('pzgenbtn').addEventListener('click', () => { audio.sfx('ui'); startGen(); });
$('pzgenclear').addEventListener('click', () => {
  if (!PUZZLES.cu.length || !confirm('自動で作ったお題を全部消します。よろしいですか？')) return;
  stopGen(); clearCustom();
  genStatus('消しました。'); renderPzList();
});
// お題の一覧を開く（lv を渡すと、その段階のタブで）
export function openPzList(lv = pzTab) {
  pzTab = lv;
  audio.init(); audio.sfx('ui');
  renderPzList();
  $('pzlist').classList.remove('hidden');
}
$('pzbtn').addEventListener('click', () => openPzList());
$('pzlistclose').addEventListener('click', () => { audio.sfx('ui'); $('pzlist').classList.add('hidden'); }); // お題の途中なら、そのまま続けられる
$('pztabs').addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) { pzTab = b.dataset.l; audio.sfx('ui'); renderPzList(); } });
$('pzgrid').addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) { audio.sfx('ui'); onPick(pzTab, Number(b.dataset.i)); } });
