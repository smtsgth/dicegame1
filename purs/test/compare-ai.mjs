// JS 版（src/ai.js の think）と PureScript 版（purs/src/AI.purs の think）が同じ手を選ぶかを確かめる
//   node purs/test/compare-ai.mjs [試す盤面の数]
// 乱数の盤面・生き物・性格を作り、両方に同じ乱数（xorshift32）で考えさせて、
// 選んだ手・覚えていること（履歴・目標・気まぐれの残りなど）・計測・乱数を引いた回数がすべて同じかを比べる。
import * as J from '../../src/ai.js';
import * as P from '../output/AI/index.js';
import { ORIENT } from '../../src/puzzle-sim.js';

const DIRS = [[0, -1], [1, 0], [0, 1], [-1, 0]];
let fails = 0;
const fail = (msg) => { if (fails++ < 10) console.log('NG', msg); };

// テストの盤面づくり用の乱数（考える方の乱数とは別）
let ts = 987654321;
const trnd = () => { ts = (ts + 0x6d2b79f5) | 0; let t = Math.imul(ts ^ (ts >>> 15), 1 | ts); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const ri = (n) => Math.floor(trnd() * n);

// 考える方の乱数：xorshift32（PureScript 版の nextRandom と同じ）
let rs = 1;
const xorshift = () => { rs ^= rs << 13; rs ^= rs >>> 17; rs ^= rs << 5; return (rs >>> 0) / 4294967296; };
Math.random = xorshift;

// ゲーム本体の G と同じ形の盤面
function makeWorld() {
  const N = process.env.AI_BIG ? 16 + ri(9) : 4 + ri(10); // AI_BIG=1：ゲームに近い広い盤面（速さを測るとき）
  const settings = { climb: 1 + ri(3), jump1H: 1 + ri(4), pushMax: 1 + ri(4), maxStack: 1 + ri(5), throwMax: 1 + ri(5) };
  const grid = Array.from({ length: N * N }, () => []);
  // 空いた盤面から、ぎっしり詰まった盤面まで（混んだ盤面だけで使う読みも試す）
  const fill = trnd() < 0.4 ? 0.85 + trnd() * 0.15 : 0.2 + trnd() * 0.65;
  const tall = trnd() < 0.5 ? 0.75 : 0.35; // 高く積んだ列の多さ
  let id = 1;
  for (let z = 0; z < N; z++) for (let x = 0; x < N; x++) {
    if (trnd() > fill) continue;
    const h = trnd() < tall ? 1 : 1 + ri(settings.maxStack);
    for (let lv = 0; lv < h; lv++) {
      const f = ORIENT[ri(24)];
      const r = trnd();
      // 下の段は沈んでいる・湧き上がり中のこともある（積まれた上の段はふつう）
      const state = lv === 0 && h === 1 ? (r < 0.12 ? 'sinking' : r < 0.2 ? 'rising' : 'normal') : 'normal';
      const d = { id: id++, x, z, lv, state, top: f.t, f: { ...f }, anim: trnd() < 0.05 ? { t: 0 } : null,
        h: state === 'rising' ? trnd() : state === 'sinking' ? 0.2 + trnd() * 0.8 : 1, chain: state === 'sinking' ? (trnd() < 0.3 ? undefined : 1 + ri(5)) : undefined };
      grid[z * N + x].push(d);
    }
  }
  const inBounds = (x, z) => x >= 0 && z >= 0 && x < N && z < N;
  const EMPTY = [];
  const colAt = (x, z) => (inBounds(x, z) ? grid[z * N + x] : EMPTY);
  const at = (x, z) => { const c = colAt(x, z); return c.length ? c[c.length - 1] : null; };
  const heightAt = (x, z) => colAt(x, z).length;
  const surfaceY = (x, z) => { const d = at(x, z); return d ? d.lv + Math.max(0, d.h) : 0; };
  const creatures = [];
  const creatureAt = (x, z, except) => creatures.find((c) => c !== except && c.x === x && c.z === z) || null;
  const grabbable = (c, dir) => {
    const nx = c.x + DIRS[dir][0], nz = c.z + DIRS[dir][1];
    const d = at(nx, nz);
    if (!d || d.state !== 'normal' || d.anim || creatureAt(nx, nz, c)) return null;
    if (Math.abs(d.lv + 1 - surfaceY(c.x, c.z)) > 1.01) return null;
    return d;
  };
  const throwTarget = (c, dir) => {
    let res = null;
    for (let k = 1; k <= settings.throwMax; k++) {
      const x = c.x + DIRS[dir][0] * k, z = c.z + DIRS[dir][1] * k;
      if (!inBounds(x, z)) break;
      if (creatureAt(x, z, c)) continue;
      const t = at(x, z), h = heightAt(x, z);
      if ((t && (t.state !== 'normal' || t.anim)) || h >= settings.maxStack) break;
      res = { x, z, lv: h };
    }
    return res;
  };
  const placeTarget = (c, dir) => {
    const tx = c.x + DIRS[dir][0], tz = c.z + DIRS[dir][1];
    if (!inBounds(tx, tz) || creatureAt(tx, tz, c)) return null;
    const t = at(tx, tz), h = heightAt(tx, tz);
    if (h >= settings.maxStack || (t && (t.state !== 'normal' || t.anim)) || Math.abs(h - surfaceY(c.x, c.z)) > 1.01) return null;
    return { x: tx, z: tz, lv: h };
  };
  const G = {
    grabbable, throwTarget, placeTarget, jumpH: Math.max(settings.jump1H, settings.climb) * 1.05, climbH: settings.climb * 1.05,
    pushMax: settings.pushMax, colAt, at, inBounds, creatureAt, faces: (d) => d.f, surface: surfaceY, height: heightAt, MAX_STACK: settings.maxStack, N,
  };
  // 生き物（考えるのは creatures[0]）
  const n = 1 + ri(4);
  for (let i = 0; i < n; i++) creatures.push({ x: ri(N), z: ri(N) });
  const me = creatures[0];
  // 床に立っている場面も多めに（空いたマスがあれば）
  if (trnd() < 0.4) { const free = []; for (let z = 0; z < N; z++) for (let x = 0; x < N; x++) if (!at(x, z)) free.push([x, z]); if (free.length) [me.x, me.z] = free[ri(free.length)]; }
  if (trnd() < 0.15) { const f = ORIENT[ri(24)]; me.held = { id: 999, x: -1, z: -1, lv: 0, state: 'normal', top: f.t, f: { ...f }, anim: null, h: 1 }; } else me.held = null;
  return { G, me };
}

// PureScript 版に渡す形へ
const conv = (d) => d && { id: d.id, x: d.x, z: d.z, lv: d.lv, state: d.state, anim: !!d.anim, top: d.top, h: d.h, chain: d.chain || 0, faces: d.f };
const jsWorld = (G, me) => ({
  size: G.N, at: (x) => (z) => conv(G.at(x, z)), inBounds: (x) => (z) => G.inBounds(x, z), height: (x) => (z) => G.height(x, z), surface: (x) => (z) => G.surface(x, z),
  colAt: (x) => (z) => G.colAt(x, z).map(conv), creatureAt: (x) => (z) => !!G.creatureAt(x, z, me),
  grabbable: (d) => conv(G.grabbable(me, d)), throwTarget: (d) => G.throwTarget(me, d), placeTarget: (d) => G.placeTarget(me, d),
  climbH: G.climbH, jumpH: G.jumpH, pushMax: G.pushMax, maxStack: G.MAX_STACK,
});

// 性格：プリセットから始めて、各項目を範囲の中でばらつかせる
const LEVELS = Object.values(J.AI_LEVELS);
function makeParams() {
  if (process.env.AI_LEVEL) return { ...J.AI_LEVELS[process.env.AI_LEVEL] }; // AI_LEVEL=oni など：プリセットそのまま（速さを測るとき）
  const p = { ...LEVELS[ri(LEVELS.length)] };
  for (const d of J.AI_PARAM_DEFS) {
    if (trnd() > 0.5) continue;
    if (d.type === 'bool') p[d.key] = trnd() < 0.5;
    else {
      // 深い先読み・広い範囲は時間がかかるので控えめに
      const max = d.key === 'depth' ? 30 : d.key === 'radius' ? 40 : d.max;
      const v = d.min + Math.round((trnd() * (max - d.min)) / d.step) * d.step;
      p[d.key] = d.off && trnd() < 0.2 ? 0 : +v.toFixed(4); // 割合の項目は「無効」（0）も試す
    }
  }
  if (trnd() < 0.3) p.randomness = trnd(); // 気まぐれも試す
  return p;
}

const normMove = (m) => m && { dir: m.dir, mode: m.mode, dist: m.dist ?? null };
const normMind = (m) => ({ hist: m.hist, target: m.target ?? null, planned: m.planned, lastFlip: m.lastFlip, whimLeft: m.whimLeft, next: m.next ?? null });
const normMindJ = (c) => normMind({ hist: c.aiHist || [], target: c.aiTarget, planned: !!c.aiPlanned, lastFlip: !!c.aiLastFlip, whimLeft: c.whimLeft ?? 0, next: c.aiNext });
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

const RUNS = +(process.argv[2] || 2000);
const DEBUG = process.env.AI_DEBUG ? +process.env.AI_DEBUG : -1;
let thinks = 0, moves = 0, whims = 0, tJS = 0, tPS = 0;
const modeCount = {};
const t0 = Date.now();
for (let r = 0; r < RUNS; r++) {
  const { G, me } = makeWorld();
  const p = makeParams();
  const seed = 1 + ri(0x7ffffffe);
  rs = seed;
  let ctx = { seed, mind: P.emptyMind, stats: P.emptyStats };
  // 続けて何手か考える（覚えていることを持ち越す）。行き先が盤面の中なら、そこへ移って次を考える
  for (let k = 0; k < 6; k++) {
    J.aiStats.think = 0; J.aiStats.explore = 0; J.aiStats.modes = {};
    ctx = { ...ctx, stats: P.emptyStats };
    if (r === DEBUG) console.log('P', JSON.stringify(p), 'me', me.x, me.z, 'held', !!me.held);
    let t = performance.now();
    const a = J.think(G, me, p);
    tJS += performance.now() - t;
    t = performance.now();
    const res = P.thinkJs(jsWorld(G, me))({ x: me.x, z: me.z, held: conv(me.held) })(p)(ctx);
    tPS += performance.now() - t;
    ctx = res.ctx;
    if (r === DEBUG) console.log('JS', JSON.stringify(a), JSON.stringify(J.aiStats), 'PS', JSON.stringify(res.move), JSON.stringify(ctx.stats), P.modesJs(ctx));
    thinks++;
    const tag = `盤面${r} ${k}手目`;
    if (!same(normMove(a), normMove(res.move))) { fail(`${tag} 手 JS=${JSON.stringify(normMove(a))} PS=${JSON.stringify(normMove(res.move))}`); break; }
    if (!same(normMindJ(me), normMind(P.mindJs(ctx)))) { fail(`${tag} 覚えていること JS=${JSON.stringify(normMindJ(me))} PS=${JSON.stringify(normMind(P.mindJs(ctx)))}`); break; }
    const pm = Object.fromEntries(P.modesJs(ctx).map((o) => [o.key, o.n]));
    if (!same(Object.entries(J.aiStats.modes).sort(), Object.entries(pm).sort()) || J.aiStats.think !== ctx.stats.think || J.aiStats.explore !== ctx.stats.explore) { fail(`${tag} 計測`); break; }
    if (rs !== ctx.seed) { fail(`${tag} 乱数を引いた回数が違う`); break; }
    if (a) { moves++; modeCount[a.mode] = (modeCount[a.mode] || 0) + 1; }
    if (me.whimLeft > 0) whims++;
    if (me.aiNext && G.inBounds(me.aiNext[0], me.aiNext[1]) && !G.creatureAt(me.aiNext[0], me.aiNext[1], me)) { me.x = me.aiNext[0]; me.z = me.aiNext[1]; }
  }
}
console.log(JSON.stringify({ boards: RUNS, thinks, moves, whims, modes: modeCount, sec: (Date.now() - t0) / 1000, msPerThinkJS: +(tJS / thinks).toFixed(3), msPerThinkPS: +(tPS / thinks).toFixed(3), fails }));
process.exit(fails ? 1 : 0);
