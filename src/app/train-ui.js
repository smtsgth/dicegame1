// 学習の窓：成績のグラフと文、学習のしかたの設定、始める・止める釦（保存した重みは saves-ui.js、対抗戦は arena-ui.js）
import { AI_LEVELS, AI_LEVEL_NAMES } from '../ai.js';
import { searchCfg } from '../game/nn-search.js';
import { KEYS } from '../data/storage-keys.js';
import { MIMIC_NAMES } from '../data/texts.js';
import { saveStr } from '../game/storage.js';
import { bindArena, renderArena } from './arena-ui.js';
import { bindFoes, renderFoes } from './foes-ui.js';
import { $, audio } from './core.js';
import { fmtN } from './html.js';
import { bindNnSlot } from './nn-slot-ui.js';
import { initSaves, renderSaves } from './saves-ui.js';
import { segify } from './seg.js';
import { G } from './state.js';
import { tenth } from './train-state.js';
import { drawChart, legendHtml } from './train-chart.js';
import { bestInfo, foeLabel, loadBest, loadBrain, loadDefault, mimicKind, resetBrain, setEval, setGames, setOpp, setPar, startTraining, stopTraining, trainer } from './train.js';

// ニューラルと相手の平均得点。k：記録の中の、相手の得点の名前
const scorePair = (list, k) => {
  const avg = (key) => fmtN(list.reduce((a, b) => a + b[key], 0) / list.length); // 一覧の中の値 key の平均
  return `ニューラルネット <b>${avg('nn')}</b> ／ 相手 <b>${avg(k)}</b>`;
};
// 学習の様子の文：状態・段階と回数・ベスト・強さの測定か、学習中の対戦の成績。live：他のCPUとの対戦で学習していて、記録がある
function statHtml(live) {
  // 下の表：段階・試合数・更新・直近の強さ・いちばん良かった重み
  const { phase, opp, recent, status, running } = trainer, evals = trainer.evals.slice(-3), best = bestInfo();
  const stage = phase === 'imitate' ? MIMIC_NAMES[mimicKind()] : opp.mode === 'cpu' ? `${foeLabel()}と対戦` : '自己対戦';
  const rows = [status || (running ? '' : '待機中'), `段階：<b>${stage}</b>　試合数：<b>${fmtN(trainer.games)}</b>　更新：<b>${fmtN(trainer.updates)}</b>`];
  if (running && phase !== 'imitate') rows.push(`強さの測定：<b>${trainer.gap}</b>回の更新ごと${trainer.vary ? '（可変）' : ''}`);
  if (best) rows.push(`ベスト：<b>${fmtN(best.score)}</b>点（更新 ${fmtN(best.updates)} 回目）`);
  if (live) {
    const wins = recent.filter((x) => x.win).length;
    rows.push(`学習中の対戦（直近${recent.length}試合）：${scorePair(recent, 'opp')}　勝率 <b>${Math.round(100 * wins / recent.length)}%</b>`);
  } else if (evals.length) rows.push(`${foeLabel()}と対戦した平均得点：${scorePair(evals, 'cpu')}`);
  return rows.map((r) => `<div>${r}</div>`).join('');
}
// 先読みの時間上限と、強さを測る間隔のつまみを、いまの値に合わせる
function syncRanges() {
  $('trainbudget').value = trainer.budget;
  $('trainbudgetval').textContent = trainer.budget ? `${trainer.budget.toFixed(1)}ミリ秒` : 'なし';
  $('traineval').value = trainer.every;
  $('trainevalval').textContent = `${trainer.every}回の更新ごと${trainer.vary ? '（可変）' : ''}`;
  $('trainevalmode').value = trainer.vary ? 'vary' : 'fix';
  $('trainevalmode').nextElementSibling.classList.toggle('locked', trainer.running);
}
// 学習の設定のつまみ・選択を、いまの値に合わせる（学習中は変えられない）
function syncOptions() {
  const { running, opp } = trainer;
  for (const [id, v] of [['trainpar', trainer.par], ['traingames', trainer.gpu]]) { $(id).value = v; $(id + 'val').textContent = v; }
  for (const [id, v] of [['trainmode', opp.mode], ['trainlevel', opp.level], ['trainslot', String(opp.slot)]]) {
    $(id).value = v; $(id).nextElementSibling.classList.toggle('locked', running);
  }
  $('trainslotrow').hidden = opp.level !== 'custom';
  syncRanges();
  for (const id of ['trainpar', 'traingames', 'trainmode', 'trainlevel', 'trainslot', 'trainaibtn', 'traineval', 'trainreset', 'traindefault', 'trainclose']) $(id).disabled = running;
}
// 学習の窓の表示を全部更新する：段階・試合数・更新数・強さの測定・グラフ・他CPUとの対戦状況
function renderTrain() {
  const vsCpu = trainer.phase !== 'imitate' && trainer.opp.mode === 'cpu';
  const live = vsCpu && trainer.recent.length > 0; // 対戦学習中は、毎回の更新で表示を新しくする
  renderSaves(); renderArena();
  $('trainstat').innerHTML = statHtml(live);
  $('trainlegend').innerHTML = legendHtml(vsCpu, live);
  syncOptions(); renderFoes();
  const best = bestInfo();
  $('trainbest').disabled = trainer.running || !best;
  $('trainbest').title = best ? `直近3回の平均 ${fmtN(best.score)}点（更新 ${fmtN(best.updates)} 回目）` : '強さを 3 回測ると記録されます';
  $('trainstart').textContent = trainer.running ? '止める' : '学習を始める';
  drawChart();
}

// 学習のしかた・対戦相手・並列数・1回の更新の試合数・先読みの設定の選択肢を作り、動きをつなぐ
function bindOptions() {
  $('trainlevel').innerHTML = Object.keys(AI_LEVELS).map((k) => `<option value="${k}">${AI_LEVEL_NAMES[k]}</option>`).join('') + '<option value="custom">カスタム</option>';
  $('trainslot').innerHTML = [0, 1, 2, 3].map((i) => `<option value="${i}">CPU${i + 1}</option>`).join('');
  $('traindepth').value = trainer.depth; syncRanges(); searchCfg.budget = trainer.budget;
  for (const id of ['trainslot', 'trainmode', 'trainlevel', 'traindepth', 'trainevalmode']) segify($(id));
  $('trainmode').addEventListener('change', (e) => setOpp({ mode: e.target.value }));
  $('trainlevel').addEventListener('change', (e) => setOpp({ level: e.target.value }));
  $('trainslot').addEventListener('change', (e) => setOpp({ slot: +e.target.value }));
  $('trainpar').addEventListener('input', (e) => setPar(+e.target.value));
  $('traingames').addEventListener('input', (e) => setGames(+e.target.value));
  $('trainbudget').addEventListener('input', (e) => { trainer.budget = searchCfg.budget = tenth(e.target.value); saveStr(KEYS.nnBudget, trainer.budget); syncRanges(); });
  $('traineval').addEventListener('input', (e) => setEval(+e.target.value, trainer.vary));
  $('trainevalmode').addEventListener('change', (e) => setEval(trainer.every, e.target.value === 'vary'));
  $('traindepth').addEventListener('change', (e) => { trainer.depth = Number(e.target.value); saveStr(KEYS.nnDepth, trainer.depth); });
}
// 窓を開く・閉じる、学習の開始/停止、重みを戻す釦の動きをつなぐ
function bindTraining() {
  $('trainbtn').addEventListener('click', () => {
    audio.init(); audio.sfx('ui'); renderTrain(); $('trainpanel').classList.remove('hidden');
    G.panelOpen = true; // 窓が開いている間は後ろの描画を止める
    // 重みを読み終わったら、もう一度描き直す
    loadBrain().then(renderTrain);
  });
  $('trainclose').addEventListener('click', () => { $('trainpanel').classList.add('hidden'); G.panelOpen = false; });
  $('trainstart').addEventListener('click', async () => {
    // 動いていれば止め、止まっていればタイトル画面でだけ始める
    if (trainer.running) { stopTraining(); renderTrain(); return; }
    if (G.state !== 'title') return;
    audio.sfx('ui'); await startTraining(); renderTrain();
  });
  $('trainreset').addEventListener('click', () => {
    if (confirm('学習した内容を消して、最初からやり直します。よろしいですか？')) { resetBrain(); renderTrain(); }
  });
  $('trainbest').addEventListener('click', () => { if (loadBest()) renderTrain(); });
  $('traindefault').addEventListener('click', async () => { await loadDefault(); renderTrain(); });
}
// 学習の窓を初期化する。deps で、AI 設定を開く・タイトルへ戻るなど、ほかの画面とのつなぎを受け取る
export function initTrainUi(deps) {
  bindNnSlot(deps); bindOptions(); initSaves(renderTrain); bindArena(); bindFoes(); bindTraining();
  trainer.onChange = renderTrain;
}
