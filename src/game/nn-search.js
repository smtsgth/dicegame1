// ニューラルネットCPUの先読み：いまの盤面をお題のシミュレーター（puzzle-sim.js）に写し、数手先まで動かして、
// サイコロが消える・つながる動きを探す。見つからなければ null（そのときは重みの方策どおりに動く）
import * as board from './board.js';
import { faces } from './orient.js';
import { ORIENT, act as simAct, makeState, orientOf } from './puzzle-sim.js';
import { DEFAULT_W, act, makeSim, orientId, value as simValue } from './nn-sim.js';
import { features, valueState } from './nn-value.js';

const MOVES = [['normal', 2], ['special', 2], ['jump', 2], ['jump', 1], ['flip', 2], ['flip', 1]];
const DX = [0, 1, 0, -1], DZ = [-1, 0, 1, 0];

// 盤面をシミュレーターの形に：1段だけのマスのサイコロだけ写す（積んだ列・沈んでいる最中のものは無いものとして扱う）
function stateOf(c) {
  const { N, grid } = board, dice = [];
  for (let i = 0; i < N * N; i++) {
    const col = grid[i]; if (col.length !== 1) continue;
    const d = col[0]; if (d.state !== 'normal' || d.anim) continue;
    const f = faces(d), o = orientOf(f.t, f.n); if (o === undefined) continue;
    dice.push([i % N, (i / N) | 0, o]);
  }
  return makeState(N, [c.x, c.z], dice);
}

const seen = new Uint8Array(4096), stk = new Int16Array(4096);
// 盤面の良さ：消えた数・連鎖・つながりかけの進み具合・サイコロへの近さ
function valueOld(S) {
  const N = S.size, n = N * N; if (seen.length < n) return 10 * S.sunk;
  seen.fill(0, 0, n);
  let phi = 0, near = 99;
  const top = (i) => { const k = S.cell[i] - 1; return k >= 0 && S.s[k] === 0 ? ORIENT[S.o[k]].t : 0; };
  for (let i = 0; i < n; i++) {
    const t = top(i); if (!t) continue;
    const dd = Math.abs(i % N - S.cx) + Math.abs(((i / N) | 0) - S.cz); if (dd && dd < near) near = dd;
    if (seen[i]) continue;
    let sp = 0, size = 0; seen[i] = 1; stk[sp++] = i;
    while (sp) {
      const j = stk[--sp]; size++;
      const jx = j % N, jz = (j - jx) / N;
      for (let d = 0; d < 4; d++) {
        const nx = jx + DX[d], nz = jz + DZ[d]; if (nx < 0 || nz < 0 || nx >= N || nz >= N) continue;
        const q = nz * N + nx; if (seen[q] || top(q) !== t) continue;
        seen[q] = 1; stk[sp++] = q;
      }
    }
    phi += Math.min(size, t) / t;
  }
  return 10 * S.sunk + 3 * S.maxChain + phi - (near === 99 ? 0 : 0.05 * near);
}

// 先読みの結果：{ best: Map（最初の一手の番号 dir*6+j → その先で一番よかった盤面の良さ）, v0 }。開始より良くなる手が無ければ null
function planOld(c, depth, width = 8) {
  const S0 = stateOf(c), v0 = valueOld(S0), best = new Map();
  let beam = [{ S: S0, first: -1, v: v0 }];
  for (let d = 1; d <= depth; d++) {
    const next = [];
    for (const nd of beam) for (let dir = 0; dir < 4; dir++) for (let m = 0; m < MOVES.length; m++) {
      const S = simAct(nd.S, dir, MOVES[m][0], MOVES[m][1]); if (!S) continue;
      const first = nd.first < 0 ? dir * MOVES.length + m : nd.first, v = valueOld(S);
      if (!(best.get(first) >= v)) best.set(first, v);
      next.push({ S, first, v });
    }
    next.sort((a, b) => b.v - a.v);
    beam = next.slice(0, width);
    if (!beam.length || (lim && performance.now() - t0 >= lim)) break;
  }
  let vmax = -Infinity; for (const v of best.values()) if (v > vmax) vmax = v;
  if (!(vmax - v0 >= 0.3)) return null;
  // 最初の一手の番号を、行動の番号（方向×8＋やり方）にそろえる
  const out = new Map(); for (const [first, v] of best) { const dir = (first / MOVES.length) | 0, m = MOVES[first % MOVES.length]; out.set(dir * 8 + (m[0] === 'normal' ? 0 : m[0] === 'special' ? 1 : m[0] === 'jump' ? (m[1] === 1 ? 2 : 3) : m[1] === 1 ? 4 : 5), v); }
  return { best: out, vmax };
}

// ---- 新しい先読み：積んだ列・持つ・投げる・置くまで読む（nn-sim.js）----
export const searchCfg = { engine: 'new', w: { ...DEFAULT_W }, width: 8, beta: 0, budget: 0 }; // beta：学習した価値関数をどれだけ足すか（0＝使わない。測ったところ効果が見えなかったので、いまは使わない）
const vbuf = new Float32Array(34);
const value = (S, w) => simValue(S, w) + (valueState.net && searchCfg.beta ? searchCfg.beta * valueState.net.predict(features(S, vbuf)) : 0);
export function simOf(c) {
  const { N, grid, creatures } = board, cols = new Array(N * N), o = [], s = [], ch = [];
  const add = (d) => { const f = faces(d); o.push(orientId(f.t, f.n)); s.push(d.state === 'sinking' ? 1 : 0); ch.push(d.chain || 0); return o.length - 1; };
  for (let i = 0; i < N * N; i++) cols[i] = grid[i].map(add);
  const occ = new Uint8Array(N * N); for (const k of creatures) if (k !== c && k.x >= 0) occ[k.z * N + k.x] = 1;
  const held = c.held ? add(c.held) : -1;
  return makeSim(N, c.x, c.z, cols, Int8Array.from(o), Int8Array.from(s), Int8Array.from(ch), occ, held);
}
function planNew(c, depth, width) {
  const S0 = simOf(c), w = searchCfg.w, v0 = value(S0, w), best = new Map();
  let beam = [{ S: S0, first: -1 }];
  const t0 = performance.now(), lim = searchCfg.budget; // 思考ごとの時間上限（ミリ秒、0＝なし）。超えたらそこまでの読みで決める
  for (let d = 1; d <= depth; d++) {
    const next = [];
    for (const nd of beam) if (!lim || performance.now() - t0 < lim) for (let dir = 0; dir < 4; dir++) for (let j = 0; j < 8; j++) {
      let S, v;
      if (j === 6 && nd.S.held >= 0) { // 投げる：出た目（1〜6）ごとの平均を価値にして、平均に近い目の盤面で先を読む
        const r = []; let sum = 0;
        for (let t = 1; t <= 6; t++) { const X = act(nd.S, dir, j, t); if (!X) break; const xv = value(X, w); r.push([X, xv]); sum += xv; }
        if (!r.length) continue;
        v = sum / r.length; S = r.reduce((a, b) => (Math.abs(b[1] - v) < Math.abs(a[1] - v) ? b : a))[0];
      } else { S = act(nd.S, dir, j); if (!S) continue; v = value(S, w); }
      const first = nd.first < 0 ? dir * 8 + j : nd.first;
      if (!(best.get(first) >= v)) best.set(first, v);
      next.push({ S, first, v });
    }
    next.sort((a, b) => b.v - a.v);
    beam = next.slice(0, width);
    if (!beam.length || (lim && performance.now() - t0 >= lim)) break;
  }
  let vmax = -Infinity; for (const v of best.values()) if (v > vmax) vmax = v;
  if (!(vmax - v0 >= 0.3)) return null;
  return { best, vmax };
}
export function plan(c, depth, width = searchCfg.width) { return searchCfg.engine === 'old' ? planOld(c, depth, width) : planNew(c, depth, width); }
export { MOVES };
