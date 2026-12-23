// ニューラル CPU の対戦学習：画面を描かず、ゲームの中身（update）だけを回して自己対戦し、方策勾配で重みを育てる
// 4体すべてがニューラル CPU（同じ重みを共有）の自己対戦で学び、ときどき「ふつう」のCPUとも対戦して強さを測る
// 試合は Web Worker の群れで並列に回し、重みの更新も専用の Worker で行う。重みの置き場・保存枠・ファイルは weights.js
import { Learner, brain } from '../game/nn.js';
import { G } from './state.js';
import { audio, fx } from './core.js';
import { toTitle } from './flow.js';
import { playGame } from './selfplay.js';
import { isMimic, toSamples, transferList } from './packing.js';
import { changed, ctl, levelName, loadBrain, oppSpec, save, trackBest, trainer } from './weights.js';

export * from './weights.js';
const IMITATE_UPDATES = 900, EVAL_EVERY = 5, EVAL_GAMES = 2;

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
  const spec = oppSpec();
  if (!pool.length) return Promise.resolve([]);
  const ps = Array.from({ length: n }, () => new Promise((res) => {
    const id = ++jobNo; waiting.set(id, res);
    queue.push({ id, kind, ...spec, depth: trainer.depth, ddepth: trainer.distillDepth, seed: (Date.now() + (++seedNo) * 7919) % 2147483646 + 1 });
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
    out.push(playGame({ kind, ...oppSpec(), depth: trainer.depth, ddepth: trainer.distillDepth, seed: (Date.now() + (++seedNo) * 7919) % 2147483646 + 1 }));
  }
  return out;
}
const games = (kind, n, my) => (pool.length ? runGames(kind, n) : playInline(kind, n, my));

// 基礎の学習は 3 段：ふつうのCPUの動きを見る → 自分で動いた局面をふつうのCPUに直してもらう → 先読みが選んだ動きを写す
export const mimicKind = () => (trainer.updates < IMITATE_UPDATES / 3 ? 'imitate' : trainer.updates < IMITATE_UPDATES * 2 / 3 ? 'dagger' : 'distill');
const statusText = (m) => m === 'eval' ? '強さを測っています…' : trainer.phase === 'imitate' ? (mimicKind() === 'imitate' ? `「${levelName()}」のCPUのまねで基礎を学習中…` : mimicKind() === 'dagger' ? `自分で動いた局面を「${levelName()}」のCPUに直してもらいながら学習中…` : '先読みで選んだ動きを写して学習中…') : trainer.opp.mode === 'cpu' ? `「${levelName()}」のCPUと対戦して学習中…` : '自己対戦で学習中…';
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
  const lr = isMimic(kind) ? 0.003 : undefined;
  if (!ctl.learner) {
    ctl.learner = lw ? { lr } : new Learner(brain.net, lr ? { lr } : {});
    if (lw) lw.postMessage({ op: 'init', p: brain.net.p.slice(), lr: lr ?? 0.003 });
  }
  if (!lw) { ctl.learner.update(toSamples(rs, kind), isMimic(kind)); return Promise.resolve(); }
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
    if (isMimic(kind)) {
      if (trainer.updates % 2 === 0) save();
      if (trainer.updates >= IMITATE_UPDATES) { trainer.phase = 'self'; ctl.learner = null; trainer.status = statusText('eval'); changed(); await evaluate(my); }
    } else {
      trainer.hist.push(mean(scores));
      if (trainer.updates % EVAL_EVERY === 0) { trainer.status = statusText('eval'); changed(); await evaluate(my); } else if (trainer.updates % 2 === 0) save();
    }
    return gen === my;
  };
  while (trainer.running && gen === my) {
    const w = pool.length || 1, n = Math.ceil(trainer.gpu / w) * w;   // 並列数の倍数にして、遊ぶ Worker を作らない
    const kind = trainer.phase === 'imitate' ? mimicKind() : trainer.opp.mode === 'cpu' ? 'cpu' : 'self';
    trainer.status = statusText('train'); changed();
    const gp = games(kind, n, my);
    if (pend && !(await apply())) return;
    const rs = await gp; if (gen !== my) return;
    if (isMimic(kind) && trainer.phase !== 'imitate') continue; // 学ぶ段階が変わった：古いまねの試合は使わない
    trainer.games += rs.length;
    const scores = rs.map((r) => (kind === 'cpu' ? r.scores[0] : mean(r.scores)));
    if (kind === 'cpu') {
      for (const r of rs) { const o = (r.scores[1] + r.scores[2] + r.scores[3]) / 3; trainer.recent.push({ nn: r.scores[0], opp: o, win: r.scores[0] > Math.max(r.scores[1], r.scores[2], r.scores[3]) }); }
      if (trainer.recent.length > 60) trainer.recent.splice(0, trainer.recent.length - 60);
      trainer.live.push(mean(trainer.recent.map((x) => x.nn)));
    }
    pend = { done: learn(rs, kind), kind, scores };
    changed();
    if (!pool.length) await tick();
  }
}

export async function startTraining() {
  if (trainer.running || G.state !== 'title') return false;
  await loadBrain();
  G.training = true; audio.muted = true; fx.setMuted(true);
  trainer.running = true; ctl.learner = null; ver++; queue.length = 0;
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
