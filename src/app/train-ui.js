// 学習の窓：成績のグラフと文、学習のしかたの設定、始める・止める釦（保存した重みは saves-ui.js、対抗戦は arena-ui.js）
import { AI_LEVELS, AI_LEVEL_NAMES } from '../ai.js';
import { searchCfg } from '../game/nn-search.js';
import { saveStr } from '../game/storage.js';
import { bindArena, renderArena } from './arena-ui.js';
import { $, audio } from './core.js';
import { fmtN } from './html.js';
import { bindNnSlot } from './nn-slot-ui.js';
import { initSaves, renderSaves } from './saves-ui.js';
import { segify } from './seg.js';
import { G } from './state.js';
import { bestInfo, levelName, loadBest, loadBrain, loadDefault, mimicKind, resetBrain, setGames, setOpp, setPar, startTraining, stopTraining, trainer } from './train.js';

// 学習の成績のグラフ：自己対戦の平均得点（橙）と、通常CPUとの対戦の得点（他CPU対戦中は直近60試合の移動平均）を描く
function drawChart() {
  // 学習の進みのグラフ
  const cv = $('trainchart'), g = cv.getContext('2d'), W = cv.width, H = cv.height;
  g.clearRect(0, 0, W, H);
  g.fillStyle = '#f4f7fc'; g.fillRect(0, 0, W, H);
  const line = (vals, col) => { // 1本の折れ線
    if (vals.length < 2) return;
    const mx = Math.max(...vals, 1), n = vals.length;
    g.strokeStyle = col; g.lineWidth = 2; g.beginPath();
    vals.forEach((v, i) => { const x = 8 + (W - 16) * i / (n - 1), y = H - 8 - (H - 16) * v / mx; i ? g.lineTo(x, y) : g.moveTo(x, y); });
    g.stroke();
  };
  const sm = (a, k = 8) => a.map((_, i) => { const s = a.slice(Math.max(0, i - k + 1), i + 1); return s.reduce((x, y) => x + y, 0) / s.length; }); // ならした値（直前 k 個の平均）
  line(sm(trainer.hist), '#ff8a00');                       // 自己対戦の平均得点
  // 通常のCPUと対戦した時のニューラルの得点
  const useLive = trainer.opp.mode === 'cpu' && trainer.live.length > 1;
  line(useLive ? sm(trainer.live, 4) : trainer.evals.map((e) => e.nn), '#2a7de1');
}
const MIMIC_NAMES = { imitate: 'まね（ふつうのCPU）', dagger: 'まね（自分の局面を直してもらう）', distill: 'まね（先読みの動き）' }; // まねの段階の名前
// ニューラルと相手の平均得点。k：記録の中の、相手の得点の名前
const scorePair = (list, k) => {
  const avg = (key) => fmtN(list.reduce((a, b) => a + b[key], 0) / list.length); // 一覧の中の値 key の平均
  return `ニューラル <b>${avg('nn')}</b> ／ 相手 <b>${avg(k)}</b>`;
};
// 学習の様子の文：状態・段階と回数・ベスト・強さの測定か、学習中の対戦の成績。live：他のCPUとの対戦で学習していて、記録がある
function statHtml(live) {
  // 下の表：段階・試合数・更新・直近の強さ・いちばん良かった重み
  const { phase, opp, recent, status, running } = trainer, evals = trainer.evals.slice(-3), best = bestInfo();
  const stage = phase === 'imitate' ? MIMIC_NAMES[mimicKind()] : opp.mode === 'cpu' ? `他のCPU「${levelName()}」と対戦` : '自己対戦';
  const rows = [status || (running ? '' : '待機中'), `段階：<b>${stage}</b>　試合数：<b>${fmtN(trainer.games)}</b>　更新：<b>${fmtN(trainer.updates)}</b>`];
  if (best) rows.push(`ベスト：<b>${fmtN(best.score)}</b>点（更新 ${fmtN(best.updates)} 回目）`);
  if (live) {
    const wins = recent.filter((x) => x.win).length;
    rows.push(`学習中の対戦（直近${recent.length}試合）：${scorePair(recent, 'opp')}　勝率 <b>${Math.round(100 * wins / recent.length)}%</b>`);
  } else if (evals.length) rows.push(`「${levelName()}」のCPUと対戦した平均得点：${scorePair(evals, 'cpu')}`);
  return rows.map((r) => `<div>${r}</div>`).join('');
}
// 学習の設定のつまみ・選択を、いまの値に合わせる（学習中は変えられない）
function syncOptions() {
  const { running, opp } = trainer;
  for (const [id, v] of [['trainpar', trainer.par], ['traingames', trainer.gpu]]) { $(id).value = v; $(id + 'val').textContent = v; }
  for (const [id, v] of [['trainmode', opp.mode], ['trainlevel', opp.level], ['trainslot', String(opp.slot)]]) {
    $(id).value = v; $(id).nextElementSibling.classList.toggle('locked', running);
  }
  $('trainslotrow').hidden = opp.level !== 'custom';
  for (const id of ['trainpar', 'traingames', 'trainmode', 'trainlevel', 'trainslot', 'trainaibtn', 'trainreset', 'traindefault', 'trainclose']) $(id).disabled = running;
}
// 学習の窓の表示を全部更新する：段階・試合数・更新数・強さの測定・グラフ・他CPUとの対戦状況
function renderTrain() {
  const vsCpu = trainer.phase !== 'imitate' && trainer.opp.mode === 'cpu';
  const live = vsCpu && trainer.recent.length > 0; // 対戦学習中は、毎回の更新で表示を新しくする
  renderSaves(); renderArena();
  $('trainstat').innerHTML = statHtml(live);
  const key = (color, text) => `<span style="color:${color}">━</span> ${text}`; // グラフの線の色の説明
  $('trainlegend').innerHTML = key('#ff8a00', vsCpu ? '学習中の対戦の得点' : '自己対戦の平均得点') + '　' +
    key('#2a7de1', live ? '直近60試合のニューラルの平均得点' : '他のCPUと対戦した時のニューラルの得点');
  syncOptions();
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
  $('traindepth').value = trainer.depth; $('trainbudget').value = trainer.budget; searchCfg.budget = trainer.budget;
  for (const id of ['trainslot', 'trainmode', 'trainlevel', 'traindepth', 'trainbudget']) segify($(id));
  $('trainmode').addEventListener('change', (e) => setOpp({ mode: e.target.value }));
  $('trainlevel').addEventListener('change', (e) => setOpp({ level: e.target.value }));
  $('trainslot').addEventListener('change', (e) => setOpp({ slot: +e.target.value }));
  $('trainpar').addEventListener('input', (e) => setPar(+e.target.value));
  $('traingames').addEventListener('input', (e) => setGames(+e.target.value));
  $('trainbudget').addEventListener('change', (e) => { trainer.budget = Number(e.target.value); searchCfg.budget = trainer.budget; saveStr('korokoro-nn-budget', trainer.budget); });
  $('traindepth').addEventListener('change', (e) => { trainer.depth = Number(e.target.value); saveStr('korokoro-nn-depth', trainer.depth); });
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
  bindNnSlot(deps); bindOptions(); initSaves(renderTrain); bindArena(); bindTraining();
  trainer.onChange = renderTrain;
}
