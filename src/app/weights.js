// ニューラル CPU の「いまの重み」とベストの重みの、保存と読み込み（学習の状態は train-state.js、名前を付けた保存枠は weight-slots.js、相手の選び方は opponent.js）
import { KEYS } from '../data/storage-keys.js';
import { brain, setBrain } from '../game/nn.js';
import { Net } from '../game/nn-net.js';
import { loadJSON, saveJSON } from '../game/storage.js';
import { netFromB64, netToB64 } from '../game/weights-io.js';
import { changed, ctl, loaded, mean, trainer } from './train-state.js';
import { EVALS_KEPT, HIST_KEPT } from '../data/limits.js';

// 保存する記録の重み：st（safetensors の base64）。前の版の net（JSON）も読める
export const netOf = (o) => { try { return o && (o.st ? netFromB64(o.st) : Net.fromJSON(o.net)); } catch (e) { return null; } };

// ---- 重みの保存・読み込み ----
// いまの重みと学習の記録を、端末（localStorage）に保存する
export function save() {
  if (!brain.net) return;
  // 重みは文字列（safetensors を base64 にしたもの）で残す
  const { games, updates, phase, hist, evals } = trainer;
  saveJSON(KEYS.nn, { st: netToB64(brain.net), games, updates, phase, hist: hist.slice(-HIST_KEPT), evals: evals.slice(-EVALS_KEPT) });
}
// 保存した記録 o を「いまの重み」にして、学習の状態も復元する（読めない形なら false）
export function applySaved(o) {
  const net = netOf(o); if (!net) return false;
  setBrain(net); ctl.learner = null; loaded.id = '';
  trainer.games = o.games | 0; trainer.updates = o.updates | 0; trainer.phase = o.phase === 'self' ? 'self' : 'imitate'; trainer.hist = o.hist || []; trainer.evals = o.evals || [];
  return true;
}
// ---- いちばん強かった重み（強さの測定の、直近 3 回の平均がいちばん高い時の重みを覚えておく）----
export const bestInfo = () => { const o = loadJSON(KEYS.nnBest); return o && (o.st || o.net) ? { score: o.score, updates: o.updates, games: o.games } : null; }; // いちばん強かったときの記録（重みは含めない）
// 強さの測定が 3 回たまったら、その平均が過去最高ならこの重みをベストとして保存する（学習が悪い方へ行った時に戻れる）
export function trackBest() {
  // 直近3回の平均で比べ、まぐれの1回では置き換えない
  const ev = trainer.evals.slice(-3); if (ev.length < 3) return;
  const score = mean(ev.map((e) => e.nn)), old = bestInfo();
  if (old && old.score >= score) return;
  if (brain.net) saveJSON(KEYS.nnBest, { score, updates: trainer.updates, games: trainer.games, st: netToB64(brain.net) });
}
// ベストの重みを、学習に使う「いまの重み」にする
export function loadBest() {
  try {
    const o = loadJSON(KEYS.nnBest);
    if (!o || !applySaved({ st: o.st, net: o.net, games: o.games, updates: o.updates, phase: 'self' })) return false;
  } catch (e) { return false; }
  save(); changed(); return true;
}

// 最初から入っている標準の重み（assets/nn/default.json）を「いまの重み」にする。読めたら true。quiet：端末には保存しない（起動した時）
export async function loadDefault(quiet = false) {
  try {
    const r = await fetch(new URL('../../assets/nn/default.json', import.meta.url));
    if (r.ok && applySaved(await r.json())) { if (!quiet) save(); return true; }
  } catch (e) { /* なし */ }
  if (!brain.net) setBrain(Net.random());
  return false;
}
// 重みを乱数に戻し、学習の記録も消す（最初から学び直す）
export function resetBrain() {
  setBrain(Net.random()); ctl.learner = null;
  // 学んだ回数とグラフの記録も、はじめの状態へ
  trainer.games = 0; trainer.updates = 0; trainer.phase = 'imitate'; trainer.hist = []; trainer.recent = []; trainer.live = []; trainer.evals = [];
  loaded.id = ''; save(); changed();
}
