// ニューラルCPUの切り替え釦と学習窓の UI
import { G } from './state.js';
import { $, audio } from './core.js';
import { AI_LEVELS, AI_LEVEL_NAMES } from '../ai.js';
import { loadBrain, loadDefault, resetBrain, setOpp, startTraining, stopTraining, trainer } from './train.js';

let ui;

const fmtN = (v) => Math.round(v).toLocaleString();
function drawChart() {
  const cv = $('trainchart'), g = cv.getContext('2d'), W = cv.width, H = cv.height;
  g.clearRect(0, 0, W, H);
  g.fillStyle = '#f4f7fc'; g.fillRect(0, 0, W, H);
  const line = (vals, col) => {
    if (vals.length < 2) return;
    const mx = Math.max(...vals, 1), n = vals.length;
    g.strokeStyle = col; g.lineWidth = 2; g.beginPath();
    vals.forEach((v, i) => { const x = 8 + (W - 16) * i / (n - 1), y = H - 8 - (H - 16) * v / mx; i ? g.lineTo(x, y) : g.moveTo(x, y); });
    g.stroke();
  };
  const sm = (a, k = 8) => a.map((_, i) => { const s = a.slice(Math.max(0, i - k + 1), i + 1); return s.reduce((x, y) => x + y, 0) / s.length; });
  line(sm(trainer.hist), '#ff8a00');                       // 自己対戦の平均得点
  line(trainer.evals.map((e) => e.nn), '#2a7de1');         // ふつうのCPUと対戦した時のニューラルCPUの得点
}
function renderTrain() {
  const ev = trainer.evals.slice(-3), last = ev.length ? ev.reduce((a, b) => a + b.nn, 0) / ev.length : null, cpu = ev.length ? ev.reduce((a, b) => a + b.cpu, 0) / ev.length : null;
  $('trainstat').innerHTML = `<div>${trainer.status || (trainer.running ? '' : '待機中')}</div>` +
    `<div>段階：<b>${trainer.phase === 'imitate' ? 'まね（ふつうのCPU）' : '自己対戦'}</b>　試合数：<b>${fmtN(trainer.games)}</b>　更新：<b>${fmtN(trainer.updates)}</b></div>` +
    (last == null ? '' : `<div>「${AI_LEVEL_NAMES[trainer.opp.level]}」のCPUと対戦した平均得点：ニューラル <b>${fmtN(last)}</b> ／ 相手 <b>${fmtN(cpu)}</b></div>`);
  $('trainlegend').innerHTML = '<span style="color:#ff8a00">━</span> 自己対戦の平均得点　<span style="color:#2a7de1">━</span> 他のCPUと対戦した時のニューラルの得点';
  $('trainmode').value = trainer.opp.mode; $('trainlevel').value = trainer.opp.level;
  for (const id of ['trainmode', 'trainlevel']) $(id).disabled = trainer.running;
  $('trainstart').textContent = trainer.running ? '止める' : '学習を始める';
  for (const id of ['trainreset', 'traindefault', 'trainclose']) $(id).disabled = trainer.running;
  drawChart();
}

export function initTrainUi(deps) {
  ui = deps;
  $('ainn').addEventListener('click', (e) => {
    if (e.target.closest('[data-nn]')) {
      const slot = ui.slot(); slot.nn = !slot.nn;
      audio.sfx('ui'); loadBrain(); ui.render(); return;
    }
  });
  $('trainbtn').addEventListener('click', () => { audio.init(); audio.sfx('ui'); renderTrain(); $('trainpanel').classList.remove('hidden'); loadBrain().then(renderTrain); });
  $('trainlevel').innerHTML = Object.keys(AI_LEVELS).map((k) => `<option value="${k}">${AI_LEVEL_NAMES[k]}</option>`).join('');
  $('trainmode').addEventListener('change', (e) => setOpp({ mode: e.target.value }));
  $('trainlevel').addEventListener('change', (e) => setOpp({ level: e.target.value }));
  trainer.onChange = renderTrain;
  $('trainstart').addEventListener('click', async () => {
    if (trainer.running) { stopTraining(); renderTrain(); return; }
    if (G.state !== 'title') return;
    audio.sfx('ui'); await startTraining(); renderTrain();
  });
  $('trainreset').addEventListener('click', () => { if (confirm('学習した内容を消して、最初からやり直します。よろしいですか？')) { resetBrain(); renderTrain(); } });
  $('traindefault').addEventListener('click', async () => { await loadDefault(); renderTrain(); });
  $('trainclose').addEventListener('click', () => { $('trainpanel').classList.add('hidden'); });
}
