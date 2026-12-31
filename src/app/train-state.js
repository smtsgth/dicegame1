// ニューラル CPU の学習の状態（画面・学習の流れ・重みの置き場が、同じものを見る）
import { KEYS } from '../data/storage-keys.js';
import { loadStr } from '../game/storage.js';

// 数の並びの平均
export const mean = (a) => a.reduce((x, y) => x + y, 0) / a.length;
// 時間上限の値を 0〜50 の 0.1 刻みにする（知らない値は 0）
export const tenth = (v) => Math.round(Math.max(0, Math.min(50, Number(v) || 0)) * 10) / 10;
// trainer：学習の状態と設定（画面もここを読む）。running 動作中か／games・updates 試合数・更新回数／phase 学ぶ段階／
// hist・evals・live・recent グラフ用の記録／depth 測る時の先読み／budget 先読みの時間上限／distillDepth 蒸留の先読み
export const trainer = {
  distillDepth: 4, // 蒸留で先読みする手数（2・4 手を比べて強さは同程度。教えるのが正確な 4 手にした）
  budget: tenth(loadStr(KEYS.nnBudget)), // 先読みの時間上限（ミリ秒。0.1 刻み、0＝なし）
  every: 5, vary: false, // 強さを測る間隔（更新の回数）と、可変にするか
  depth: Math.max(0, Math.min(10, Number(loadStr(KEYS.nnDepth) ?? 2) | 0)), // 強さを測る・対抗戦での先読みの手数
  running: false, games: 0, updates: 0, phase: 'imitate', // imitate：ふつうのCPUのまね／self：自己対戦
  live: [],   // 他のCPUと対戦中：更新ごとの直近60試合のニューラルの平均得点（グラフ用、保存しない）
  recent: [], // 他のCPUと対戦した直近の試合：{nn, opp, win}（保存しない）
  hist: [],   // 更新ごとの自己対戦の平均得点
  evals: [],  // { u, nn, cpu }：ふつうのCPUと対戦した時の、ニューラル CPU とCPUの平均得点
  status: '', onChange: null,
};
export const ctl = { learner: null };   // 学んでいる最中の学習器（重みを入れ替えたら作り直す）
export const loaded = { id: '' };   // 選んでいる保存済みの重み（空なら、保存していない重み）
// 画面に「状態が変わった」と知らせる
export const changed = () => { if (trainer.onChange) trainer.onChange(); };
