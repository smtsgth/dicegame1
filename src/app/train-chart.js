// 学習の成績のグラフと、線の色の説明
import { CHART } from '../data/display.js';
import { $ } from './core.js';
import { mean, trainer } from './train-state.js';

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
// グラフを描く：自己対戦の平均得点と、通常の CPU と対戦した時のニューラルの得点（他の CPU との対戦で学習中は、直近 60 試合の移動平均）
export function drawChart() {
  const g = $('trainchart').getContext('2d'), { width: W, height: H } = g.canvas;
  g.clearRect(0, 0, W, H);
  g.fillStyle = CHART.back; g.fillRect(0, 0, W, H);
  line(g, smooth(trainer.hist), CHART.self);
  // 青い線：CPU と対戦して学習中なら移動平均、そうでなければ時々測った強さ
  const useLive = trainer.opp.mode === 'cpu' && trainer.live.length > 1;
  line(g, useLive ? smooth(trainer.live, 4) : trainer.evals.map((e) => e.nn), CHART.cpu);
}
// 線の色の説明の HTML。vsCpu：他の CPU との対戦で学習中か、live：その記録があるか
export function legendHtml(vsCpu, live) {
  const key = (color, text) => `<span style="color:${color}">━</span> ${text}`;
  return key(CHART.self, vsCpu ? '学習中の対戦の得点' : '自己対戦の平均得点') + '　' +
    key(CHART.cpu, live ? '直近60試合のニューラルネットの平均得点' : '他のCPUと対戦した時のニューラルネットの得点');
}
