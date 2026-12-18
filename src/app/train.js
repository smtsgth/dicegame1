// ニューラル CPU の対戦学習：画面を描かず、ゲームの中身（update）だけを回して自己対戦し、方策勾配で重みを育てる
// 4体すべてがニューラル CPU（同じ重みを共有）の自己対戦で学び、ときどき「ふつう」のCPUとも対戦して強さを測る
import { AI_LEVELS, AI_LEVEL_NAMES, AUTO_DEFAULT, OFF_DEFAULT } from '../ai.js';
import { settings } from '../game/settings.js';
import { N, creatures, grid } from '../game/board.js';
import { Learner, Net, actionIndex, brain, legalMask, nets, observe, returns, setBrain } from '../game/nn.js';
import { G } from './state.js';
import { audio, fx } from './core.js';
import { startGame, toTitle } from './flow.js';
import { update } from './update.js';

const KEY = 'korokoro-nn';
const GAME = { size: 12, dens: 25, players: 4, control: 'watch', time: 60, endFill: 80, countdown: 0, spawn: 400 };
const IMITATE_UPDATES = 250, GAMES_PER_UPDATE = 4, EVAL_EVERY = 5, EVAL_GAMES = 2, GAMMA = 0.97;

export const trainer = {
  running: false, games: 0, updates: 0, phase: 'imitate', // imitate：ふつうのCPUのまね／self：自己対戦
  hist: [],   // 更新ごとの自己対戦の平均得点
  evals: [],  // { u, nn, cpu }：ふつうのCPUと対戦した時の、ニューラル CPU とCPUの平均得点
  status: '', onChange: null,
};
let learner = null;

// ---- 重みの保存・読み込み ----
function save() {
  try { localStorage.setItem(KEY, JSON.stringify({ net: brain.net.toJSON(), games: trainer.games, updates: trainer.updates, phase: trainer.phase, hist: trainer.hist.slice(-300), evals: trainer.evals.slice(-100) })); } catch (e) { /* 入りきらない */ }
}
function applySaved(o) {
  const net = o && Net.fromJSON(o.net); if (!net) return false;
  setBrain(net); learner = null;
  trainer.games = o.games | 0; trainer.updates = o.updates | 0; trainer.phase = o.phase === 'self' ? 'self' : 'imitate'; trainer.hist = o.hist || []; trainer.evals = o.evals || [];
  return true;
}
// 使う重みを用意する：保存したもの → 標準の重み（assets/nn/default.json）→ 乱数（学習前）
// ---- 名前を付けた重み（16 個まで）。CPU ごとに選べるように nets へも入れておく ----
export const MAX_SAVES = 16;
const SAVES_KEY = 'korokoro-nn-saves';
let saves = null;
function readSaves() {
  if (saves) return saves;
  try { const a = JSON.parse(localStorage.getItem(SAVES_KEY) || '[]'); saves = Array.isArray(a) ? a.filter((o) => o && o.id && Net.fromJSON(o.net)).slice(0, MAX_SAVES) : []; } catch (e) { saves = []; }
  nets.clear(); for (const o of saves) nets.set(o.id, Net.fromJSON(o.net));
  return saves;
}
function writeSaves() {
  try { localStorage.setItem(SAVES_KEY, JSON.stringify(saves)); } catch (e) { return false; }
  nets.clear(); for (const o of saves) nets.set(o.id, Net.fromJSON(o.net));
  changed(); return true;
}
export const listSaves = () => readSaves().map(({ id, name, games, updates }) => ({ id, name, games, updates }));
// いまの重みを名前を付けて保存（同じ名前があれば上書き）。入りきらないときは 'full'、保存できなければ 'fail'
export function saveWeights(name) {
  readSaves(); name = String(name || '').trim().slice(0, 12) || '無題';
  const o = { id: '', name, games: trainer.games, updates: trainer.updates, phase: trainer.phase, net: brain.net.toJSON() };
  const i = saves.findIndex((s) => s.name === name);
  if (i >= 0) o.id = saves[i].id; else { if (saves.length >= MAX_SAVES) return 'full'; o.id = 'w' + Date.now().toString(36) + Math.floor(Math.random() * 1e3); }
  const prev = saves.slice();
  if (i >= 0) saves[i] = o; else saves.push(o);
  if (!writeSaves()) { saves = prev; return 'fail'; }
  return 'ok';
}
// 保存した重みを、学習に使う「いまの重み」にする
export function loadWeights(id) {
  const o = readSaves().find((s) => s.id === id); if (!o) return false;
  if (!applySaved({ net: o.net, games: o.games, updates: o.updates, phase: o.phase })) return false;
  save(); changed(); return true;
}
export function deleteWeights(id) { readSaves(); saves = saves.filter((s) => s.id !== id); writeSaves(); }

export async function loadBrain() {
  readSaves();
  if (brain.net) return;
  try { const s = localStorage.getItem(KEY); if (s && applySaved(JSON.parse(s))) return; } catch (e) { /* なし */ }
  await loadDefault(true);
}
export async function loadDefault(quiet = false) {
  try {
    const r = await fetch(new URL('../../assets/nn/default.json', import.meta.url));
    if (r.ok && applySaved(await r.json())) { if (!quiet) save(); return true; }
  } catch (e) { /* なし */ }
  if (!brain.net) setBrain(Net.random());
  return false;
}
export function resetBrain() {
  setBrain(Net.random()); learner = null;
  trainer.games = 0; trainer.updates = 0; trainer.phase = 'imitate'; trainer.hist = []; trainer.evals = [];
  save(); changed();
}
const changed = () => { if (trainer.onChange) trainer.onChange(); };

// ---- 学習の手がかり（得点だけだと、消えるまでが遠くて学びにくいので、消える一歩手前の進み具合も足す）----
// 同じ目が隣どうしでつながった組ごとに min(数, 目)/目 を足した値：目の数だけつながれば 1（そろって消える）
const SHAPE = 20;
const seen = new Uint8Array(4096);
// 同じコマのうちに何度も呼ばれる（CPU が 4 体とも考える）ので、コマごとに 1 回だけ数える
let tickNo = 0, phiTick = -1, phiVal = 0;
function phiNow() { if (phiTick !== tickNo) { phiTick = tickNo; phiVal = phi(); } return phiVal; }
function phi() {
  const n = N * N; if (seen.length < n) return 0;
  seen.fill(0, 0, n);
  let total = 0;
  const stack = [];
  for (let i = 0; i < n; i++) {
    if (seen[i]) continue;
    const col = grid[i]; if (!col.length) continue;
    const d0 = col[col.length - 1];
    if (d0.state !== 'normal' || d0.anim) continue;
    seen[i] = 1; stack.length = 0; stack.push(i); let size = 0;
    while (stack.length) {
      const j = stack.pop(); size++;
      const x = j % N, z = (j - x) / N;
      for (const k of [x > 0 ? j - 1 : -1, x < N - 1 ? j + 1 : -1, z > 0 ? j - N : -1, z < N - 1 ? j + N : -1]) {
        if (k < 0 || seen[k]) continue;
        const c2 = grid[k]; if (!c2.length) continue;
        const d = c2[c2.length - 1];
        if (d.state === 'normal' && !d.anim && d.top === d0.top) { seen[k] = 1; stack.push(k); }
      }
    }
    total += Math.min(size, d0.top) / d0.top;
  }
  return total;
}

// ---- 対戦相手（他の CPU）の選び方：強さの段階と、自己対戦か他の CPU との対戦か。端末に覚えておく ----
const OPP_KEY = 'korokoro-nn-opp';
trainer.opp = { mode: 'self', level: 'normal' };
try { const o = JSON.parse(localStorage.getItem(OPP_KEY) || 'null'); if (o) trainer.opp = { mode: o.mode === 'cpu' ? 'cpu' : 'self', level: AI_LEVELS[o.level] ? o.level : 'normal' }; } catch (e) { /* なし */ }
const oppLevel = () => (AI_LEVELS[trainer.opp.level] ? trainer.opp.level : 'normal');
export function setOpp(o) {
  trainer.opp = { ...trainer.opp, ...o };
  try { localStorage.setItem(OPP_KEY, JSON.stringify(trainer.opp)); } catch (e) { /* なし */ }
  changed();
}

// ---- 1試合 ----
const slotOf = (nn) => ({ preset: oppLevel(), ...AI_LEVELS[oppLevel()], auto: [...AUTO_DEFAULT], off: [...OFF_DEFAULT], species: -1, color: -1, nn });
function playGame(nnFlags, { sink, imitate } = {}) {
  const saved = { ...settings, aiSlots: settings.aiSlots };
  Object.assign(settings, GAME);
  settings.aiSlots = Array.from({ length: GAME.players }, (_, i) => slotOf(nnFlags[i]));
  startGame();
  G.state = 'play';
  const trajs = creatures.map(() => []);
  brain.record = sink ? (c, x, mask, a) => trajs[c.id].push({ x, mask, a, score: c.score + SHAPE * phiNow() }) : null;
  const shown = [];
  brain.watch = imitate ? (c, mv) => { const a = actionIndex(mv); if (a >= 0) shown.push({ x: Float32Array.from(observe(c)), mask: Uint8Array.from(legalMask(c)), a }); } : null;
  let steps = 0;
  return {
    // 予算（ミリ秒）のあいだ進める。終われば true
    run(ms) {
      const t0 = performance.now();
      while (performance.now() - t0 < ms) {
        tickNo++;
        update(1 / 30);
        if (G.state === 'over' || ++steps > 30 * 200) return true;
      }
      return false;
    },
    result() {
      brain.record = null; brain.watch = null;
      const scores = creatures.map((c) => c.score);
      const ph = SHAPE * phi();
      const out = { scores, shaped: scores.map((s) => s + ph), trajs, shown };
      Object.assign(settings, saved); settings.aiSlots = saved.aiSlots;
      return out;
    },
  };
}

// ---- 学習の流れ ----
let cur = null, batch = [], batchScores = [], mode = 'train', evalAcc = [], evalLeft = 0, gamesInBatch = 0, timer = 0;
// 次の一歩を呼ぶ時計。タブが裏に回ると、ページの setTimeout は 1 秒に 1 回（のちに 1 分に 1 回）まで間引かれるので、
// 間引かれにくい Web Worker に「次を呼んで」と頼む。Worker が使えないときは setTimeout にする。
let clock = null, wake = null;
function makeClock() {
  try {
    const url = URL.createObjectURL(new Blob(['onmessage=()=>setTimeout(()=>postMessage(0),0)'], { type: 'text/javascript' }));
    const w = new Worker(url); URL.revokeObjectURL(url);
    w.onmessage = () => { timer = 0; step(); };
    return w;
  } catch (e) { return null; }
}
const later = () => {
  if (timer || !trainer.running) return;
  timer = 1;
  if (clock) clock.postMessage(0); else timer = setTimeout(() => { timer = 0; step(); }, 0);
};
async function keepAwake(on) {   // 画面が消えて止まらないように（使えない端末では何もしない）
  try {
    if (on) wake = await navigator.wakeLock?.request('screen');
    else if (wake) { await wake.release(); wake = null; }
  } catch (e) { wake = null; }
}

function startNext() {
  if (mode === 'eval') cur = playGame([true, false, false, false], {});
  else if (trainer.phase === 'imitate') cur = playGame([false, false, false, false], { imitate: true });
  else if (trainer.opp.mode === 'cpu') cur = playGame([true, false, false, false], { sink: true });
  else cur = playGame([true, true, true, true], { sink: true });
}

function step() {
  if (!trainer.running) return;
  if (!cur) startNext();
  if (!cur.run(30)) { later(); return; }
  const res = cur.result(); cur = null;
  if (mode === 'eval') {
    evalAcc.push([res.scores[0], (res.scores[1] + res.scores[2] + res.scores[3]) / 3]);
    if (--evalLeft <= 0) {
      const nn = evalAcc.reduce((a, b) => a + b[0], 0) / evalAcc.length, cpu = evalAcc.reduce((a, b) => a + b[1], 0) / evalAcc.length;
      trainer.evals.push({ u: trainer.updates, nn, cpu }); mode = 'train'; save();
    }
  } else if (trainer.phase === 'imitate') {
    // まね：ふつうのCPUの行動を正解として学ぶ
    trainer.games++;
    batch.push(...res.shown);
    if (++gamesInBatch >= GAMES_PER_UPDATE) {
      if (!learner) learner = new Learner(brain.net, { lr: 0.003 });
      learner.update(batch, true);
      trainer.updates++; batch = []; gamesInBatch = 0;
      if (trainer.updates % 2 === 0) save();
      if (trainer.updates >= IMITATE_UPDATES) { trainer.phase = 'self'; learner = null; mode = 'eval'; evalAcc = []; evalLeft = EVAL_GAMES; }
    }
  } else {
    trainer.games++;
    res.trajs.forEach((steps, i) => {
      if (!steps.length) return;
      const G_ = returns(steps, res.shaped[i], GAMMA);
      steps.forEach((s, k) => batch.push({ x: s.x, mask: s.mask, a: s.a, adv: G_[k] }));
    });
    batchScores.push(trainer.opp.mode === 'cpu' ? res.scores[0] : res.scores.reduce((a, b) => a + b, 0) / res.scores.length);
    if (++gamesInBatch >= GAMES_PER_UPDATE) {
      if (!learner) learner = new Learner(brain.net);
      learner.update(batch);
      trainer.updates++; trainer.hist.push(batchScores.reduce((a, b) => a + b, 0) / batchScores.length);
      batch = []; batchScores = []; gamesInBatch = 0;
      if (trainer.updates % EVAL_EVERY === 0) { mode = 'eval'; evalAcc = []; evalLeft = EVAL_GAMES; } else if (trainer.updates % 2 === 0) save();
    }
  }
  trainer.status = mode === 'eval' ? '強さを測っています…' : trainer.phase === 'imitate' ? `「${AI_LEVEL_NAMES[oppLevel()]}」のCPUのまねで基礎を学習中…` : trainer.opp.mode === 'cpu' ? `「${AI_LEVEL_NAMES[oppLevel()]}」のCPUと対戦して学習中…` : '自己対戦で学習中…';
  changed();
  later();
}

export async function startTraining() {
  if (trainer.running || G.state !== 'title') return false;
  await loadBrain();
  G.training = true; audio.muted = true; fx.setMuted(true);
  trainer.running = true; mode = 'train'; batch = []; batchScores = []; gamesInBatch = 0; cur = null;
  clock = makeClock(); keepAwake(true);
  trainer.status = '学習を始めます…'; changed(); later();
  return true;
}
export function stopTraining() {
  if (!trainer.running) return;
  trainer.running = false; if (timer > 1) clearTimeout(timer); timer = 0;
  if (clock) { clock.terminate(); clock = null; } keepAwake(false);
  if (cur) { const r = cur.result(); void r; cur = null; } // 途中の試合は捨てる（設定を元に戻す）
  brain.record = null; save();
  G.training = false; audio.muted = false; fx.setMuted(false);
  trainer.status = '止めました'; changed();
  toTitle();
}
