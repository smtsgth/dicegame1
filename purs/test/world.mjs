// CPU の思考ルーチンのテスト用：乱数の盤面・生き物・性格を作る（check-ai.mjs が使う）
import { AI_LEVELS, AI_PARAM_DEFS } from '../../src/ai.js';
import { ORIENT } from './ref/puzzle-sim.js';

const DIRS = [[0, -1], [1, 0], [0, 1], [-1, 0]]; // 奥・右・手前・左

// テストの盤面づくり用の乱数（考える方の乱数とは別）
let ts = 987654321;
// テスト用の乱数を最初の状態に戻す
export const resetTestRandom = () => { ts = 987654321; };
// テスト用の乱数（mulberry32）
const trnd = () => { ts = (ts + 0x6d2b79f5) | 0; let t = Math.imul(ts ^ (ts >>> 15), 1 | ts); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
// 0 以上 n 未満の整数の乱数
export const ri = (n) => Math.floor(trnd() * n);

// ゲーム本体の G と同じ形の盤面
export function makeWorld() {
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
  const inBounds = (x, z) => x >= 0 && z >= 0 && x < N && z < N; // 盤の中か
  const EMPTY = [];
  const colAt = (x, z) => (inBounds(x, z) ? grid[z * N + x] : EMPTY); // マスの積み
  const at = (x, z) => { const c = colAt(x, z); return c.length ? c[c.length - 1] : null; }; // いちばん上のサイコロ
  const heightAt = (x, z) => colAt(x, z).length; // 積みの段数
  const surfaceY = (x, z) => { const d = at(x, z); return d ? d.lv + Math.max(0, d.h) : 0; }; // 上に立ったときの高さ
  const creatures = [];
  const creatureAt = (x, z, except) => creatures.find((c) => c !== except && c.x === x && c.z === z) || null; // マスにいる生き物
  const grabbable = (c, dir) => { // 持ち上げられるサイコロ
    const nx = c.x + DIRS[dir][0], nz = c.z + DIRS[dir][1];
    const d = at(nx, nz);
    if (!d || d.state !== 'normal' || d.anim || creatureAt(nx, nz, c)) return null;
    if (Math.abs(d.lv + 1 - surfaceY(c.x, c.z)) > 1.01) return null;
    return d;
  };
  const throwTarget = (c, dir) => { // 投げた先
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
  const placeTarget = (c, dir) => { // 置く先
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
  // 1手のあいだに沈んでいるサイコロが沈む分（半分の盤面は 0：沈みきる前に必ず間に合うものとして見る）
  G.sinkPerMove = trnd() < 0.5 ? 0 : 0.05 + trnd() * 0.5;
  return { G, me, settings, creatures };
}

// PureScript 版に渡す形へ
// マスごと（番号 z * N + x）の一番上のサイコロ・段数・ほかの生き物がいるか
function cellArrays(G, me) {
  const cells = [], heights = [], occupied = [];
  for (let z = 0; z < G.N; z++) for (let x = 0; x < G.N; x++) { cells.push(conv(G.at(x, z))); heights.push(G.height(x, z)); occupied.push(!!G.creatureAt(x, z, me)); }
  return { cells, heights, occupied };
}
// 盤面のサイコロを、PureScript に渡す形に写す
export const conv = (d) => d && { id: d.id, x: d.x, z: d.z, lv: d.lv, state: d.state, anim: !!d.anim, top: d.top, h: d.h, chain: d.chain || 0, faces: d.f };
// 見本（JavaScript 版の思考）に渡す盤面の窓
export const jsWorld = (G, me) => ({
  size: G.N, ...cellArrays(G, me), colAt: (x, z) => G.colAt(x, z).map(conv),
  grabbable: (d) => conv(G.grabbable(me, d)), throwTarget: (d) => G.throwTarget(me, d), placeTarget: (d) => G.placeTarget(me, d),
  climbH: G.climbH, jumpH: G.jumpH, pushMax: G.pushMax, maxStack: G.MAX_STACK, sinkPerMove: G.sinkPerMove,
});

// 性格：プリセットから始めて、各項目を範囲の中でばらつかせる
// 記録（ai-golden.json）を作った時のプリセット。後から足したプリセットは入れない（引く順が変わって、記録と合わなくなるので）
const LEVELS = ['easy', 'normal', 'hard', 'oni'].map((k) => AI_LEVELS[k]);
// 乱数で性格の項目（AI_PARAM_DEFS）の値を作る
export function makeParams() {
  if (process.env.AI_LEVEL) return { ...AI_LEVELS[process.env.AI_LEVEL] }; // AI_LEVEL=oni など：プリセットそのまま（速さを測るとき）
  const p = { ...LEVELS[ri(LEVELS.length)] };
  for (const d of AI_PARAM_DEFS) {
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
