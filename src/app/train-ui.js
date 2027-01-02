// 学習の窓：対戦相手の選び方、成績のグラフと文、学習の設定、始める・止める釦（保存した重みは saves-ui.js、対抗戦は arena-ui.js）
import { AI_LEVELS, AI_LEVEL_NAMES } from '../ai.js';
import { searchCfg } from '../game/nn-search.js';
import { KEYS } from '../data/storage-keys.js';
import { MIMIC_NAMES } from '../data/texts.js';
import { saveStr } from '../game/storage.js';
import { bindArena, renderArena } from './arena-ui.js';
import { $, audio } from './core.js';
import { esc, fmtN } from './html.js';
import { bindNnSlot } from './nn-slot-ui.js';
import { initSaves, renderSaves } from './saves-ui.js';
import { segify } from './seg.js';
import { G } from './state.js';
import { mean, tenth } from './train-state.js';
import { bestInfo, foeLabel, loadBest, loadBrain, loadDefault, mimicKind, resetBrain, setEval, setGames, setOpp, setPar, startTraining, stopTraining, trainer } from './train.js';
import { setFoe } from './opponent.js';
import { listSaves } from './weight-slots.js';
import { CHART } from '../data/display.js';
import { FOE_CUSTOM } from '../data/train.js';

// ---- 対戦相手：相手の数と、相手ごとの CPU の設定・使う重みを選ぶ（覚えるのは opponent.js） ----
// [値, 名前] の一覧を選択肢にする。now：選んでいる値
const options = (list, now) => list.map(([v, name]) => `<option value="${esc(v)}"${v === now ? ' selected' : ''}>${esc(name)}</option>`).join('');
// CPU の選択肢。値は 強さの名前か 'c0'〜（細かく設定した CPU）。'' は上の「他のCPUの設定」と同じ
const cpuList = () => [['', '上と同じ'], ...Object.keys(AI_LEVELS).map((k) => [k, AI_LEVEL_NAMES[k]]),
  ...Array.from({ length: FOE_CUSTOM }, (_, i) => ['c' + i, `カスタム${i + 1}`])];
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
function renderFoes() {
  const { opp, running } = trainer;
  $('trainfoesn').value = $('trainfoesnval').textContent = opp.count;
  $('trainfoesn').disabled = running;
  $('trainfoelist').innerHTML = opp.seats.slice(0, opp.count).map((s, i) => rowHtml(s, i, running)).join('');
}
// 数のつまみと、相手ごとの選択の動きをつなぐ
function bindFoes() {
  $('trainfoesn').addEventListener('input', (e) => setOpp({ count: +e.target.value }));
  $('trainfoelist').addEventListener('change', (e) => {
    const i = +e.target.closest('.foerow').dataset.i, v = e.target.value;
    if (e.target.dataset.k === 'w') setFoe(i, { w: v });
    else setFoe(i, /^c\d$/.test(v) ? { level: 'custom', slot: +v[1] } : { level: v });
  });
}

// ---- 成績のグラフと、線の色の説明 ----
const PAD = 8; // 絵のふちの余白
// ならした値（それぞれ、直前 k 個の平均）
const smooth = (a, k = 8) => a.map((_, i) => mean(a.slice(Math.max(0, i - k + 1), i + 1)));
// 1本の折れ線。高さは、その線のいちばん高い値に合わせる
function line(g, vals, color) {
  if (vals.length < 2) return;
  const W = g.canvas.width - PAD * 2, H = g.canvas.height - PAD * 2, top = Math.max(...vals, 1);
  g.strokeStyle = color; g.lineWidth = 2; g.beginPath();
  vals.forEach((v, i) => g.lineTo(PAD + W * i / (vals.length - 1), PAD + H - H * v / top)); // 最初の lineTo は、始まりの点になる
  g.stroke();
}
// グラフを描く：自己対戦の平均得点と、通常の CPU と対戦した時のニューラルの得点
function drawChart() {
  const g = $('trainchart').getContext('2d'), { width: W, height: H } = g.canvas;
  g.clearRect(0, 0, W, H);
  g.fillStyle = CHART.back; g.fillRect(0, 0, W, H);
  line(g, smooth(trainer.hist), CHART.self);
  line(g, trainer.evals.map((e) => e.nn), CHART.cpu); // 青い線：時々測った強さ
}
// 線の色の説明の HTML
function legendHtml() {
  const key = (color, text) => `<span style="color:${color}">━</span> ${text}`;
  return key(CHART.self, '自己対戦の平均得点') + '　' + key(CHART.cpu, '他のCPUと対戦した時のニューラルネットの得点');
}

// ---- 学習の様子と設定 ----
// ニューラルと相手の平均得点。k：記録の中の、相手の得点の名前
const scorePair = (list, k) => {
  const avg = (key) => fmtN(list.reduce((a, b) => a + b[key], 0) / list.length); // 一覧の中の値 key の平均
  return `ニューラルネット <b>${avg('nn')}</b> ／ 相手 <b>${avg(k)}</b>`;
};
// 学習の様子の文：状態・段階と回数・ベスト・強さの測定
function statHtml() {
  // 下の表：段階・試合数・更新・直近の強さ・いちばん良かった重み
  const { phase, status, running } = trainer, evals = trainer.evals.slice(-3), best = bestInfo();
  const stage = phase === 'imitate' ? MIMIC_NAMES[mimicKind()] : '自己対戦';
  const rows = [status || (running ? '' : '待機中'), `段階：<b>${stage}</b>　試合数：<b>${fmtN(trainer.games)}</b>　更新：<b>${fmtN(trainer.updates)}</b>`];
  if (running && phase !== 'imitate') rows.push(`強さの測定：<b>${trainer.gap}</b>回の更新ごと${trainer.vary ? '（可変）' : ''}`);
  if (best) rows.push(`ベスト：<b>${fmtN(best.score)}</b>点（更新 ${fmtN(best.updates)} 回目）`);
  if (evals.length) rows.push(`${foeLabel()}と対戦した平均得点：${scorePair(evals, 'cpu')}`);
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
  for (const [id, v] of [['trainlevel', opp.level], ['trainslot', String(opp.slot)]]) {
    $(id).value = v; $(id).nextElementSibling.classList.toggle('locked', running);
  }
  $('trainslotrow').hidden = opp.level !== 'custom';
  syncRanges();
  for (const id of ['trainpar', 'traingames', 'trainlevel', 'trainslot', 'trainaibtn', 'traineval', 'trainreset', 'traindefault', 'trainclose']) $(id).disabled = running;
}
// 学習の窓の表示を全部更新する：段階・試合数・更新数・強さの測定・グラフ・他CPUとの対戦状況
function renderTrain() {
  renderSaves(); renderArena();
  $('trainstat').innerHTML = statHtml();
  $('trainlegend').innerHTML = legendHtml();
  syncOptions(); renderFoes();
  const best = bestInfo();
  $('trainbest').disabled = trainer.running || !best;
  $('trainbest').title = best ? `直近3回の平均 ${fmtN(best.score)}点（更新 ${fmtN(best.updates)} 回目）` : '強さを 3 回測ると記録されます';
  $('trainstart').textContent = trainer.running ? '止める' : '学習を始める';
  drawChart();
}

// 対戦相手・並列数・1回の更新の試合数・先読みの設定の選択肢を作り、動きをつなぐ
function bindOptions() {
  $('trainlevel').innerHTML = Object.keys(AI_LEVELS).map((k) => `<option value="${k}">${AI_LEVEL_NAMES[k]}</option>`).join('') + '<option value="custom">カスタム</option>';
  $('trainslot').innerHTML = [0, 1, 2, 3].map((i) => `<option value="${i}">CPU${i + 1}</option>`).join('');
  $('traindepth').value = trainer.depth; syncRanges(); searchCfg.budget = trainer.budget;
  for (const id of ['trainslot', 'trainlevel', 'traindepth', 'trainevalmode']) segify($(id));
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
