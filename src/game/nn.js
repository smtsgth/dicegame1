import { rand } from './rng.js';
// ニューラルネットワークの CPU：周りの盤面（自分を中心に 7×7 マス）を見て、行動の良さを出す小さな多層パーセプトロン
//   入力：マスごとに [盤面の中か・高さ・上の目（6つ）・沈む/湧く最中か・ほかの生き物がいるか] ＋ 自分の足元の高さ・盤面の埋まり具合
//   ＋ 持っているサイコロの有無と上の目
//   行動ごとの手がかり（入力の後ろに並べる）：その行動でサイコロが動くとき、動いた先で同じ目がどれだけつながるか・そろって消えるか・今よりどれだけ進むか
//   出力：行動32個（4方向 × 歩く・降りる・1マス跳ぶ・2マス跳ぶ・サイコロごと1マス/2マス跳ぶ・持つ/投げる・置く）の logit。できない行動は選ばない
// 学習（方策勾配・REINFORCE＋Adam）は src/app/train.js。ここは画面にも DOM にも触れず、盤面を読むだけ
import { N, grid, dice, inBounds, creatureAt } from './board.js';
import { decideAct, grabbable, throwTarget, placeTarget } from './rules.js';
import { faces } from './orient.js';
import { MOVES, plan } from './nn-search.js';

export const R = 3, W = 2 * R + 1, F = 10, EXTRA = 9;
export const IN = W * W * F + EXTRA, H = 32, OUT = 32, NF = 5;
export const XN = IN + OUT * NF; // 記録する観測の長さ：隠れ層への入力 IN ＋ 行動ごとの手がかり OUT×NF
// 方向ごとの8行動：歩く/転がす・降りる/押す・1マス跳ぶ・2マス跳ぶ・サイコロごと1マス・2マス跳ぶ・持つ(持っていれば投げる)・置く
const ACTIONS = [0, 1, 2, 3].flatMap((dir) => [
  { dir, mode: 'normal', dist: 2 }, { dir, mode: 'special', dist: 2 }, { dir, mode: 'jump', dist: 1 }, { dir, mode: 'jump', dist: 2 },
  { dir, mode: 'flip', dist: 1 }, { dir, mode: 'flip', dist: 2 }, { dir, mode: 'grab', dist: 1 }, { dir, mode: 'place', dist: 1 }]);

const sizeOf = () => IN * H + H + H * OUT + OUT + OUT * NF;
// 重み（1本の Float32Array。w1[H][IN], b1[H], w2[OUT][H], b2[OUT], wf[OUT][NF] の順。wf は行動ごとの手がかりへの重み）
const nz = new Int16Array(IN); // 入力のうち 0 でない番号（forward が作り、直後の逆伝播も使う）
let lastNz = 0;
export class Net {
  constructor(p) { this.p = p || new Float32Array(sizeOf()); }
  static random(rng = Math.random) {
    const n = new Net(), p = n.p;
    const g = () => { let s = 0; for (let i = 0; i < 6; i++) s += rng(); return (s - 3) / Math.sqrt(0.5); };
    for (let i = 0; i < IN * H; i++) p[i] = g() * Math.sqrt(1 / IN);
    const o2 = IN * H + H;
    for (let i = 0; i < H * OUT; i++) p[o2 + i] = g() * Math.sqrt(1 / H) * 0.3;
    return n;
  }
  get o1() { return IN * H; }
  get o2() { return IN * H + H; }
  get o3() { return IN * H + H + H * OUT; }
  get o4() { return IN * H + H + H * OUT + OUT; }
  // 前向き：x（長さ IN）→ 隠れ層 h（長さ H）と logit z（長さ OUT）
  forward(x, h = new Float32Array(H), z = new Float32Array(OUT)) {
    const p = this.p, o1 = this.o1, o2 = this.o2, o3 = this.o3, o4 = this.o4;
    // 入力のほとんどは 0 なので、0 でない番号だけを先に集めてから足す（足す順は同じなので答えも同じ）
    let m = 0;
    for (let i = 0; i < IN; i++) if (x[i] !== 0) nz[m++] = i;
    for (let j = 0; j < H; j++) {
      let s = p[o1 + j]; const b = j * IN;
      for (let t = 0; t < m; t++) { const i = nz[t]; s += p[b + i] * x[i]; }
      h[j] = s > 0 ? s : 0;
    }
    lastNz = m;
    for (let k = 0; k < OUT; k++) {
      let s = p[o3 + k]; const b = o2 + k * H;
      for (let j = 0; j < H; j++) s += p[b + j] * h[j];
      for (let f = 0; f < NF; f++) s += p[o4 + k * NF + f] * x[IN + k * NF + f];
      z[k] = s;
    }
    return { h, z };
  }
  toJSON() { return { v: 2, R, H, IN, OUT, p: Array.from(this.p, (v) => Math.round(v * 1e4) / 1e4) }; }
  static fromJSON(o) { if (!o || o.v !== 2 || o.IN !== IN || o.H !== H || o.OUT !== OUT || !Array.isArray(o.p) || o.p.length !== sizeOf()) return null; return new Net(Float32Array.from(o.p)); }
}

// 自分のまわりを数にする。mask を渡すと、できる行動の印も同じ時に作る（行動ごとの手がかりを作るのに、できるかの判定を使うので）
export function observe(c, x = new Float32Array(XN), mask = scratchMask) {
  x.fill(0);
  let k = 0;
  for (let dz = -R; dz <= R; dz++) for (let dx = -R; dx <= R; dx++, k += F) {
    const cx = c.x + dx, cz = c.z + dz;
    if (!inBounds(cx, cz)) continue;
    const col = grid[cz * N + cx], n = col.length;
    x[k] = 1;
    x[k + 1] = Math.min(n, 4) / 3;
    if (n) {
      const d = col[n - 1];
      if (d.top >= 1 && d.top <= 6) x[k + 1 + d.top] = 1;
      if (d.state === 'sinking' || d.state === 'rising') x[k + 8] = 1;
    }
    if ((dx || dz) && creatureAt(cx, cz, c)) x[k + 9] = 1;
  }
  const own = grid[c.z * N + c.x];
  x[W * W * F] = Math.min(own.length, 4) / 3;
  let filled = 0; for (let i = 0; i < grid.length; i++) if (grid[i].length) filled++;
  x[W * W * F + 1] = filled / grid.length;
  if (c.held) { x[W * W * F + 2] = 1; if (c.held.top >= 1 && c.held.top <= 6) x[W * W * F + 2 + c.held.top] = 1; }
  senseActions(c, x, mask);
  return x;
}
const scratchMask = new Uint8Array(OUT);

// ---- 行動ごとの手がかり ----
const DX = [0, 1, 0, -1], DZ = [-1, 0, 1, 0];
const topDie = (x, z) => { if (!inBounds(x, z)) return null; const col = grid[z * N + x]; return col.length ? col[col.length - 1] : null; };
const idleTop = (d) => d && d.state === 'normal' && !d.anim;
const seen = new Uint8Array(4096), stk = new Int16Array(4096);
// (x,z) に上の目 top のサイコロがあるとして、同じ目で隣どうしにつながった数（skipI のマスは数えない）
function groupSize(x, z, top, skipI) {
  const n = N * N; if (seen.length < n) return 1;
  seen.fill(0, 0, n);
  let sp = 0, size = 0; const s0 = z * N + x; seen[s0] = 1; stk[sp++] = s0;
  while (sp) {
    const j = stk[--sp]; size++;
    const jx = j % N, jz = (j - jx) / N;
    for (let d = 0; d < 4; d++) {
      const nx = jx + DX[d], nz = jz + DZ[d]; if (!inBounds(nx, nz)) continue;
      const i = nz * N + nx; if (seen[i] || i === skipI) continue;
      const t = topDie(nx, nz); if (!idleTop(t) || t.top !== top) continue;
      seen[i] = 1; stk[sp++] = i;
    }
  }
  return size;
}
// サイコロを dir の向きに k 回転がした後の上の目
function rolledTop(d, dir, k) {
  let { t, b, n, s, e, w } = faces(d);
  for (let i = 0; i < k; i++) {
    if (dir === 0) [t, s, b, n] = [s, b, n, t];
    else if (dir === 1) [t, w, b, e] = [w, b, e, t];
    else if (dir === 2) [t, n, b, s] = [n, b, s, t];
    else [t, e, b, w] = [e, b, w, t];
  }
  return t;
}
// 動かしたサイコロの先でのつながり：[つながった割合（数÷目、1で消える）, 消えるか, 今からの増え方, 1, （歩く行動の）近づいた分]
function setFeat(x, a, top, dx, dz, from, before) {
  if (!(top >= 1 && top <= 6)) return;
  const frac = Math.min(groupSize(dx, dz, top, from), top) / top, o = IN + a * NF;
  x[o] = frac; x[o + 1] = frac >= 1 ? 1 : 0; x[o + 2] = frac - before; x[o + 3] = 1;
}
const fracAt = (x, z, d) => (idleTop(d) ? Math.min(groupSize(x, z, d.top, -1), d.top) / d.top : 0);
// (x,z) からいちばん近い止まっているサイコロまでの道のり（縦横の合計。(sx,sz) のサイコロは数えない）。無ければ 0
function nearestDie(x, z, sx, sz) {
  let best = 99;
  for (const d of dice) {
    if (d.state !== 'normal' || d.anim || (d.x === sx && d.z === sz)) continue;
    const m = Math.abs(d.x - x) + Math.abs(d.z - z); if (m < best) best = m;
  }
  return best === 99 ? 0 : best;
}
// できる行動の印（mask）と、サイコロを動かす行動の手がかり（x の後ろ）を作る
function senseActions(c, x, mask) {
  const here = (c.z * N + c.x), own = topDie(c.x, c.z), ownFrac = fracAt(c.x, c.z, own), d0 = nearestDie(c.x, c.z, c.x, c.z);
  for (let a = 0; a < OUT; a++) {
    const A = ACTIONS[a], dir = A.dir; mask[a] = 0;
    if (A.mode === 'grab' || A.mode === 'place') {
      if (A.mode === 'place') {
        if (!c.held) continue;
        const t = placeTarget(c, dir); if (!t) continue;
        mask[a] = 1; setFeat(x, a, c.held.top, t.x, t.z, -1, 0);
      } else if (c.held) {
        const t = throwTarget(c, dir); if (!t) continue;
        mask[a] = 1; setFeat(x, a, c.held.top, t.x, t.z, -1, 0);
      } else {
        const g = grabbable(c, dir); if (!g) continue;
        mask[a] = 1; const o = IN + a * NF; x[o + 2] = -fracAt(g.x, g.z, g); x[o + 3] = 1;
      }
      continue;
    }
    const r = decideAct(c, dir, A.mode, A.dist);
    if (!r || r.kind === 'none' || r.kind === 'bump') continue;
    mask[a] = 1;
    if (r.kind === 'roll') { if (own) setFeat(x, a, rolledTop(own, dir, 1), r.x, r.z, here, ownFrac); }
    else if (r.kind === 'flip') { if (own) setFeat(x, a, rolledTop(own, dir, r.rolls), r.x, r.z, here, ownFrac); }
    else if (r.kind === 'walk' || r.kind === 'step' || r.kind === 'hop' || r.kind === 'jump' || r.kind === 'jump1' || r.kind === 'climb') {
      // サイコロに近づくか（いちばん近いサイコロまでの道のりが縮んだ分。足元のサイコロは数えない）
      const o = IN + a * NF; x[o + 4] = Math.max(-1, Math.min(1, (d0 - nearestDie(r.x, r.z, c.x, c.z)) / 2));
    }
    else if (r.kind === 'push') {
      const d = topDie(r.x, r.z); if (d) setFeat(x, a, d.top, r.x + DX[dir] * r.dist, r.z + DZ[dir] * r.dist, r.z * N + r.x, fracAt(r.x, r.z, d));
    }
  }
}

// できる行動の印（decideAct が none/bump でないもの）
export function legalMask(c, m = new Uint8Array(OUT)) { observe(c, scratchX, m); return m; }
const scratchX = new Float32Array(XN);

// ふつうのCPUの行動 { dir, mode, dist } に近い行動の番号
export function actionIndex(mv) {
  const j = mv.mode === 'normal' ? 0 : mv.mode === 'special' ? 1 : mv.mode === 'jump' ? (mv.dist === 1 ? 2 : 3)
    : mv.mode === 'flip' || mv.mode === 'push1' ? (mv.dist === 2 ? 5 : 4) : mv.mode === 'grab' ? 6 : mv.mode === 'place' ? 7 : -1;
  return j < 0 ? -1 : mv.dir * 8 + j;
}

// 印のついた行動だけで softmax（logit z → 確率 p）
export function softmax(z, mask, p = new Float32Array(OUT), temp = 1) {
  let mx = -Infinity; for (let k = 0; k < OUT; k++) if (mask[k] && z[k] > mx) mx = z[k];
  let s = 0;
  for (let k = 0; k < OUT; k++) { p[k] = mask[k] ? Math.exp((z[k] - mx) / temp) : 0; s += p[k]; }
  if (s > 0) for (let k = 0; k < OUT; k++) p[k] /= s;
  return p;
}

// ---- 使う重み（学習が差し替える）----
export const brain = { net: null, record: null, watch: null, teach: null, pick: null, explore: 0.4 }; // watch：ふつうのCPUの決めた行動を見ている（まねの学習用）
export const setBrain = (net) => { brain.net = net; };
export const nets = new Map(); // 名前を付けて保存した重み（id → Net）。CPU ごとに選べる
let bx = new Float32Array(XN), bm = new Uint8Array(OUT), bp = new Float32Array(OUT);

// c の次の行動 { dir, mode, dist }（動けない・重みがない時は null）。学習中は brain.record があれば（観測・印・選んだ行動）を残す
export function nnThink(c, rng = rand) {
  const net = (c.ai && c.ai.nnw && nets.get(c.ai.nnw)) || brain.net;
  if (!net) return null;
  const x = observe(c, bx, bm), mask = bm;
  if (!mask.some((v) => v)) return null;
  if (brain.teach) brain.teach(c, x, mask); // 学習用：この局面でふつうのCPUならどうするかを聞く
  const { z } = net.forward(x);
  const p = softmax(z, mask, bp, brain.explore);
  // 先読み：数手先までで消える・つながる動きが見つかったら、そのうちで重みがいちばん好む行動にする
  const depth = c.ai && c.ai.nnDepth !== undefined ? c.ai.nnDepth | 0 : 3; // 決めていなければ 3 手先まで
  if (depth > 0) {
    const pl = plan(c, depth);
    if (pl) {
      let pick = -1;
      for (const [first, v] of pl.best) {
        if (v < pl.vmax - 0.25) continue;
        const a = actionIndex({ dir: (first / MOVES.length) | 0, mode: MOVES[first % MOVES.length][0], dist: MOVES[first % MOVES.length][1] });
        if (a >= 0 && mask[a] && (pick < 0 || p[a] > p[pick])) pick = a;
      }
      if (pick >= 0) { if (brain.pick) brain.pick(c, x, mask, pick); if (brain.record) brain.record(c, Float32Array.from(x), Uint8Array.from(mask), pick); return ACTIONS[pick]; }
    }
  }
  let r = rng(), a = OUT - 1;
  for (let k = 0; k < OUT; k++) { if (!mask[k]) continue; a = k; r -= p[k]; if (r <= 0) break; }
  if (brain.record) brain.record(c, Float32Array.from(x), Uint8Array.from(mask), a);
  return ACTIONS[a];
}

// ---- 学習（REINFORCE + Adam） ----

// 1試合ぶんの記録（steps：{ x, mask, a, score }）から、行動ごとの「そのあとの得点の割引合計」を出す
//   step.score はその行動を選んだ時の得点。最後の step の次の得点は finalScore
export function returns(steps, finalScore, gamma = 0.97) {
  const G = new Float32Array(steps.length);
  let acc = 0;
  for (let i = steps.length - 1; i >= 0; i--) {
    const next = i + 1 < steps.length ? steps[i + 1].score : finalScore;
    acc = (next - steps[i].score) + gamma * acc;
    G[i] = acc;
  }
  return G;
}

export class Learner {
  constructor(net, { lr = 0.003, beta = 0.01, clip = 5 } = {}) {
    this.net = net; this.lr = lr; this.beta = beta; this.clip = clip;
    const n = net.p.length;
    this.m = new Float32Array(n); this.v = new Float32Array(n); this.t = 0;
    this.g = new Float32Array(n);
  }
  // samples：{ x, mask, a, adv }。優位（adv）をそろえて 1回更新する。更新前の平均エントロピーを返す
  update(samples, raw = false) {
    const net = this.net, p = net.p, g = this.g, o1 = net.o1, o2 = net.o2, o3 = net.o3, o4 = net.o4;
    g.fill(0);
    const n = samples.length; if (!n) return 0;
    // raw：正解の行動を学ぶ（まね）。そうでなければ優位をそろえて方策勾配
    let mean = 0; if (!raw) for (const s of samples) mean += s.adv; mean /= n;
    let varr = 0; if (!raw) for (const s of samples) varr += (s.adv - mean) ** 2;
    const sd = raw ? 1 : Math.sqrt(varr / n) + 1e-6;
    const h = new Float32Array(H), z = new Float32Array(OUT), pr = new Float32Array(OUT), dz = new Float32Array(OUT), dh = new Float32Array(H);
    let ent = 0;
    for (const s of samples) {
      const adv = raw ? 1 : Math.max(-this.clip, Math.min(this.clip, (s.adv - mean) / sd));
      net.forward(s.x, h, z); const m = lastNz; softmax(z, s.mask, pr);
      let e = 0; for (let k = 0; k < OUT; k++) if (pr[k] > 1e-9) e -= pr[k] * Math.log(pr[k]);
      ent += e;
      for (let k = 0; k < OUT; k++) {
        if (!s.mask[k]) { dz[k] = 0; continue; }
        const pk = pr[k];
        dz[k] = adv * (pk - (k === s.a ? 1 : 0)) + (raw ? 0 : this.beta * pk * (Math.log(pk + 1e-9) + e));
      }
      dh.fill(0);
      for (let k = 0; k < OUT; k++) {
        const d = dz[k]; if (d === 0) continue;
        g[o3 + k] += d;
        for (let f = 0; f < NF; f++) g[o4 + k * NF + f] += d * s.x[IN + k * NF + f];
        const b = o2 + k * H;
        for (let j = 0; j < H; j++) { g[b + j] += d * h[j]; dh[j] += d * p[b + j]; }
      }
      for (let j = 0; j < H; j++) {
        if (h[j] <= 0 || dh[j] === 0) continue;
        const d = dh[j]; g[o1 + j] += d;
        const b = j * IN, x = s.x;
        for (let t = 0; t < m; t++) { const i = nz[t]; g[b + i] += d * x[i]; }
      }
    }
    // Adam
    this.t++;
    const b1 = 0.9, b2 = 0.999, c1 = 1 - b1 ** this.t, c2 = 1 - b2 ** this.t, m = this.m, v = this.v;
    for (let i = 0; i < p.length; i++) {
      const gi = g[i] / n;
      m[i] = b1 * m[i] + (1 - b1) * gi; v[i] = b2 * v[i] + (1 - b2) * gi * gi;
      p[i] -= this.lr * (m[i] / c1) / (Math.sqrt(v[i] / c2) + 1e-8);
    }
    return ent / n;
  }
}
