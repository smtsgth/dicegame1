// ニューラル CPU の対戦学習：画面を描かず、ゲームの中身（update）だけを回して自己対戦し、方策勾配で重みを育てる
// 4体すべてがニューラル CPU（同じ重みを共有）の自己対戦で学び、ときどき「ふつう」のCPUとも対戦して強さを測る
import { AI_LEVELS, AI_LEVEL_NAMES } from '../ai.js';
import { Learner, Net, brain, nets, setBrain } from '../game/nn.js';
import { G } from './state.js';
import { audio, fx } from './core.js';
import { toTitle } from './flow.js';
import { playGame } from './selfplay.js';
import { toSamples, transferList } from './packing.js';
import { fromSafetensors, toSafetensors } from '../game/weights-io.js';

const KEY = 'korokoro-nn';
const IMITATE_UPDATES = 250, EVAL_EVERY = 5, EVAL_GAMES = 2;

export const trainer = {
  running: false, games: 0, updates: 0, phase: 'imitate', // imitate：ふつうのCPUのまね／self：自己対戦
  hist: [],   // 更新ごとの自己対戦の平均得点
  evals: [],  // { u, nn, cpu }：ふつうのCPUと対戦した時の、ニューラル CPU とCPUの平均得点
  status: '', onChange: null,
};
let learner = null;
export const loaded = { id: '' };   // 選んでいる保存済みの重み（空なら、保存していない重み）

// ---- 重みの保存・読み込み ----
function save() {
  try { localStorage.setItem(KEY, JSON.stringify({ net: brain.net.toJSON(), games: trainer.games, updates: trainer.updates, phase: trainer.phase, hist: trainer.hist.slice(-300), evals: trainer.evals.slice(-100) })); } catch (e) { /* 入りきらない */ }
}
function applySaved(o) {
  const net = o && Net.fromJSON(o.net); if (!net) return false;
  setBrain(net); learner = null; loaded.id = '';
  trainer.games = o.games | 0; trainer.updates = o.updates | 0; trainer.phase = o.phase === 'self' ? 'self' : 'imitate'; trainer.hist = o.hist || []; trainer.evals = o.evals || [];
  return true;
}
// 使う重みを用意する：保存したもの → 標準の重み（assets/nn/default.json）→ 乱数（学習前）
// ---- いちばん強かった重み（強さの測定の、直近 3 回の平均がいちばん高い時の重みを覚えておく）----
const BEST_KEY = 'korokoro-nn-best';
export const bestInfo = () => { try { const o = JSON.parse(localStorage.getItem(BEST_KEY) || 'null'); return o && o.net ? { score: o.score, updates: o.updates, games: o.games } : null; } catch (e) { return null; } };
function trackBest() {
  const ev = trainer.evals.slice(-3); if (ev.length < 3) return;
  const score = mean(ev.map((e) => e.nn)), old = bestInfo();
  if (old && old.score >= score) return;
  try { localStorage.setItem(BEST_KEY, JSON.stringify({ score, updates: trainer.updates, games: trainer.games, net: brain.net.toJSON() })); } catch (e) { /* 入りきらない */ }
}
// ベストの重みを、学習に使う「いまの重み」にする
export function loadBest() {
  try { const o = JSON.parse(localStorage.getItem(BEST_KEY) || 'null'); if (!o || !applySaved({ net: o.net, games: o.games, updates: o.updates, phase: 'self' })) return false; } catch (e) { return false; }
  save(); changed(); return true;
}

// 対抗戦に出せる重み：いまの重み・保存した重み・ふつうのCPU（p が null）
export function arenaEntries() {
  readSaves();
  return [{ id: 'cur', name: 'いまの重み', p: brain.net ? brain.net.p.slice() : null }, ...saves.map((o) => ({ id: o.id, name: o.name, p: nets.get(o.id).p.slice() })), { id: 'cpu', name: `${AI_LEVEL_NAMES[oppLevel()]}のCPU`, p: null }];
}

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
export function saveWeights(name, slotId = '') {
  name = String(name || '').trim().slice(0, 12) || '無題';
  return putSave({ name, games: trainer.games, updates: trainer.updates, phase: trainer.phase, net: brain.net.toJSON() }, slotId);
}
// 枠（slotId）か、同じ名前の枠か、新しい枠へ入れる。入りきらないときは 'full'、保存できなければ 'fail'
function putSave(o, slotId = '') {
  readSaves();
  const i = slotId ? saves.findIndex((s) => s.id === slotId) : saves.findIndex((s) => s.name === o.name); // 枠を選んでいればその枠へ、なければ同じ名前の枠へ
  if (i >= 0) o.id = saves[i].id; else { if (saves.length >= MAX_SAVES) return 'full'; o.id = 'w' + Date.now().toString(36) + Math.floor(Math.random() * 1e3); }
  const prev = saves.slice();
  if (i >= 0) saves[i] = o; else saves.push(o);
  if (!writeSaves()) { saves = prev; return 'fail'; }
  return 'ok';
}
// ---- ファイルとの読み書き（safetensors）----
const metaOf = (o, name) => ({ name, games: o.games, updates: o.updates, phase: o.phase });
// 枠 id（空ならいまの重み）を書き出す：{ name, bytes }
export function exportWeights(id = '') {
  if (!id) return brain.net ? { name: 'いまの重み', bytes: toSafetensors(brain.net, metaOf({ games: trainer.games, updates: trainer.updates, phase: trainer.phase }, 'いまの重み')) } : null;
  const o = readSaves().find((s) => s.id === id), net = o && Net.fromJSON(o.net);
  return net ? { name: o.name, bytes: toSafetensors(net, metaOf(o, o.name)) } : null;
}
// ファイルの中身を、target（'cur'：いまの重み／枠の id：その枠に上書き／''：新しい枠）へ読み込む。壊れていれば Error
export function importWeights(bytes, fileName, target) {
  const { net, meta } = fromSafetensors(bytes);
  const o = { name: String(meta.name || fileName.replace(/\.[^.]*$/, '') || '無題').slice(0, 12), games: +meta.games || 0, updates: +meta.updates || 0, phase: meta.phase === 'self' ? 'self' : 'imitate', net: net.toJSON() };
  if (target === 'cur') { applySaved(o); save(); changed(); return 'ok'; }
  if (target) { const s = readSaves().find((x) => x.id === target); if (s) o.name = s.name; }
  return putSave(o, target);
}
// 保存した重みを、学習に使う「いまの重み」にする
export function loadWeights(id) {
  const o = readSaves().find((s) => s.id === id); if (!o) return false;
  if (!applySaved({ net: o.net, games: o.games, updates: o.updates, phase: o.phase })) return false;
  loaded.id = id; save(); changed(); return true;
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
  loaded.id = ''; save(); changed();
}
const changed = () => { if (trainer.onChange) trainer.onChange(); };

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

// ---- 学習の流れ ----
// 試合は Web Worker の群れ（並列数ぶん）で同時に回す。1 回の更新ぶん（並列数と 4 の大きい方）の試合を同じ重みで回し終えてから学ぶ。
// Worker が作れない端末では、メインスレッドで 1 試合ずつ回す。
const PAR_KEY = 'korokoro-nn-par';
const maxPar = () => Math.max(1, Math.min(8, (navigator.hardwareConcurrency || 2) - 1));
trainer.par = Math.min(maxPar(), /Mobi|Android|iPhone|iPad/.test(navigator.userAgent) ? 2 : maxPar());
try { const n = +localStorage.getItem(PAR_KEY); if (n >= 1) trainer.par = Math.min(n, 8); } catch (e) { /* なし */ }
trainer.gpu = 4;   // 1 回の更新に使う試合数（多いほど安定、少ないほど更新が速い）
try { const n = +localStorage.getItem(PAR_KEY + '-games'); if (n >= 4) trainer.gpu = Math.min(n, 32); } catch (e) { /* なし */ }
export function setGames(n) {
  trainer.gpu = Math.max(4, Math.min(32, Math.round(n / 4) * 4 || 4));
  try { localStorage.setItem(PAR_KEY + '-games', String(trainer.gpu)); } catch (e) { /* なし */ }
  changed();
}
export function setPar(n) {
  trainer.par = Math.max(1, Math.min(8, n | 0 || 1));
  try { localStorage.setItem(PAR_KEY, String(trainer.par)); } catch (e) { /* なし */ }
  changed();
}

let pool = [], ver = 0, seedNo = 0, jobNo = 0, timer = 0, clock = null, wake = null, gen = 0;
const waiting = new Map();   // 試合の番号 → 結果を待つ約束

function makePool(n) {
  const ws = [];
  try {
    for (let i = 0; i < n; i++) {
      const w = new Worker(new URL('./selfplay-worker.js', import.meta.url), { type: 'module' });
      w.sent = -1; w.busy = false;
      w.onmessage = (e) => { w.busy = false; const f = waiting.get(e.data.id); if (f) { waiting.delete(e.data.id); f(e.data); } pump(); };
      w.onerror = () => { w.failed = true; };
      ws.push(w);
    }
  } catch (e) { for (const w of ws) w.terminate(); return []; }
  return ws;
}
const queue = [];
function pump() {
  for (const w of pool) {
    if (w.busy || !queue.length) continue;
    const j = queue.shift(); w.busy = true;
    if (w.sent !== ver) { j.p = brain.net.p; j.ver = ver; w.sent = ver; }
    w.postMessage(j);
  }
}
// 試合を n 個回して、結果の配列を返す
function runGames(kind, n) {
  const level = oppLevel();
  if (!pool.length) return Promise.resolve([]);
  const ps = Array.from({ length: n }, () => new Promise((res) => {
    const id = ++jobNo; waiting.set(id, res);
    queue.push({ id, kind, level, seed: (Date.now() + (++seedNo) * 7919) % 2147483646 + 1 });
  }));
  pump();
  return Promise.all(ps);
}
const tick = () => new Promise((res) => { timer = 1; if (clock) { clock.onmessage = () => { timer = 0; res(); }; clock.postMessage(0); } else timer = setTimeout(() => { timer = 0; res(); }, 0); });
function makeClock() {
  try {
    const url = URL.createObjectURL(new Blob(['onmessage=()=>setTimeout(()=>postMessage(0),0)'], { type: 'text/javascript' }));
    const w = new Worker(url); URL.revokeObjectURL(url); return w;
  } catch (e) { return null; }
}
async function keepAwake(on) {   // 画面が消えて止まらないように（使えない端末では何もしない）
  try {
    if (on) wake = await navigator.wakeLock?.request('screen');
    else if (wake) { await wake.release(); wake = null; }
  } catch (e) { wake = null; }
}
// 並列に回せないとき：メインスレッドで 1 試合ずつ（間に時計を挟んで画面を固めない）
async function playInline(kind, n, my) {
  const out = [];
  for (let i = 0; i < n; i++) {
    if (gen !== my) return out;
    await tick();
    out.push(playGame({ kind, level: oppLevel(), seed: (Date.now() + (++seedNo) * 7919) % 2147483646 + 1 }));
  }
  return out;
}
const games = (kind, n, my) => (pool.length ? runGames(kind, n) : playInline(kind, n, my));

const statusText = (m) => m === 'eval' ? '強さを測っています…' : trainer.phase === 'imitate' ? `「${AI_LEVEL_NAMES[oppLevel()]}」のCPUのまねで基礎を学習中…` : trainer.opp.mode === 'cpu' ? `「${AI_LEVEL_NAMES[oppLevel()]}」のCPUと対戦して学習中…` : '自己対戦で学習中…';
const mean = (a) => a.reduce((x, y) => x + y, 0) / a.length;

async function evaluate(my) {
  const rs = await games('eval', EVAL_GAMES, my); if (gen !== my || !rs.length) return;
  trainer.evals.push({ u: trainer.updates, nn: mean(rs.map((r) => r.scores[0])), cpu: mean(rs.map((r) => (r.scores[1] + r.scores[2] + r.scores[3]) / 3)) });
  trackBest();
  save();
}

// 学ぶ：専用の Worker があればそこで（メインスレッドは止まらない）。なければメインスレッドで。新しい重みを入れたら終わり
let lw = null;
function learn(rs, kind) {
  const lr = kind === 'imitate' ? 0.003 : undefined;
  if (!learner) {
    learner = lw ? { lr } : new Learner(brain.net, lr ? { lr } : {});
    if (lw) lw.postMessage({ op: 'init', p: brain.net.p.slice(), lr: lr ?? 0.003 });
  }
  if (!lw) { learner.update(toSamples(rs, kind), kind === 'imitate'); return Promise.resolve(); }
  return new Promise((res) => {
    lw.onmessage = (e) => { brain.net.p.set(e.data.p); res(); };
    const bufs = rs.flatMap((r) => transferList(r));
    lw.postMessage({ op: 'update', kind, raws: rs }, bufs);
  });
}

// 1 回の更新ぶんの試合を、いまの重みで回す。学んでいる間に次の試合を回しておく（重みは 1 回ぶん古いまま遊ぶ）。
async function loop(my) {
  let pend = null; // 学んでいる最中の更新：{ done, kind, scores }
  const apply = async () => {
    const { done, kind, scores } = pend; pend = null;
    await done; if (gen !== my) return false;
    ver++; trainer.updates++;
    if (kind === 'imitate') {
      if (trainer.updates % 2 === 0) save();
      if (trainer.updates >= IMITATE_UPDATES) { trainer.phase = 'self'; learner = null; trainer.status = statusText('eval'); changed(); await evaluate(my); }
    } else {
      trainer.hist.push(mean(scores));
      if (trainer.updates % EVAL_EVERY === 0) { trainer.status = statusText('eval'); changed(); await evaluate(my); } else if (trainer.updates % 2 === 0) save();
    }
    return gen === my;
  };
  while (trainer.running && gen === my) {
    const w = pool.length || 1, n = Math.ceil(trainer.gpu / w) * w;   // 並列数の倍数にして、遊ぶ Worker を作らない
    const kind = trainer.phase === 'imitate' ? 'imitate' : trainer.opp.mode === 'cpu' ? 'cpu' : 'self';
    trainer.status = statusText('train'); changed();
    const gp = games(kind, n, my);
    if (pend && !(await apply())) return;
    const rs = await gp; if (gen !== my) return;
    if (kind === 'imitate' && trainer.phase !== 'imitate') continue; // 学ぶ段階が変わった：古いまねの試合は使わない
    trainer.games += rs.length;
    const scores = rs.map((r) => (kind === 'cpu' ? r.scores[0] : mean(r.scores)));
    pend = { done: learn(rs, kind), kind, scores };
    changed();
    if (!pool.length) await tick();
  }
}

export async function startTraining() {
  if (trainer.running || G.state !== 'title') return false;
  await loadBrain();
  G.training = true; audio.muted = true; fx.setMuted(true);
  trainer.running = true; learner = null; ver++; queue.length = 0;
  pool = makePool(Math.max(1, trainer.par)); if (pool.length < 1 || trainer.par < 1) pool = [];
  lw = null; if (pool.length) { try { lw = new Worker(new URL('./learner-worker.js', import.meta.url), { type: 'module' }); } catch (e) { lw = null; } }
  clock = makeClock(); keepAwake(true);
  trainer.status = '学習を始めます…'; changed();
  const my = ++gen; loop(my).catch((e) => { trainer.status = '学習が止まりました：' + e.message; stopTraining(); });
  return true;
}
export function stopTraining() {
  if (!trainer.running) return;
  trainer.running = false; gen++; queue.length = 0; waiting.clear();
  for (const w of pool) w.terminate(); pool = [];
  if (lw) { lw.terminate(); lw = null; }
  if (timer > 1) clearTimeout(timer); timer = 0;
  if (clock) { clock.terminate(); clock = null; } keepAwake(false);
  brain.record = null; save();
  G.training = false; audio.muted = false; fx.setMuted(false);
  trainer.status = '止めました'; changed();
  toTitle();
}
