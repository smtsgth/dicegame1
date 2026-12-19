import { rand } from './rng.js';
// ニューラルネットワークの CPU：周りの盤面（自分を中心に 7×7 マス）を見て、行動の良さを出す小さな多層パーセプトロン
//   入力：マスごとに [盤面の中か・高さ・上の目（6つ）・沈む/湧く最中か・ほかの生き物がいるか] ＋ 自分の足元の高さ・盤面の埋まり具合
//   出力：行動8つ（4方向 × 歩く・転がす／Shift の動き＝2マス跳ぶ・押し飛ばす・飛び降りる）の logit。できない行動は選ばない
// 学習（方策勾配・REINFORCE＋Adam）は src/app/train.js。ここは画面にも DOM にも触れず、盤面を読むだけ
import { N, grid, inBounds, creatureAt } from './board.js';
import { decideAct } from './rules.js';

export const R = 3, W = 2 * R + 1, F = 10, EXTRA = 2;
export const IN = W * W * F + EXTRA, H = 32, OUT = 8;
const ACTIONS = [0, 1, 2, 3].flatMap((dir) => [{ dir, mode: 'normal', dist: 2 }, { dir, mode: 'special', dist: 2 }]);

const sizeOf = () => IN * H + H + H * OUT + OUT;
// 重み（1本の Float32Array。w1[H][IN], b1[H], w2[OUT][H], b2[OUT] の順）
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
  // 前向き：x（長さ IN）→ 隠れ層 h（長さ H）と logit z（長さ OUT）
  forward(x, h = new Float32Array(H), z = new Float32Array(OUT)) {
    const p = this.p, o1 = this.o1, o2 = this.o2, o3 = this.o3;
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
      z[k] = s;
    }
    return { h, z };
  }
  toJSON() { return { v: 1, R, H, IN, OUT, p: Array.from(this.p, (v) => Math.round(v * 1e4) / 1e4) }; }
  static fromJSON(o) { if (!o || o.v !== 1 || o.IN !== IN || o.H !== H || o.OUT !== OUT || !Array.isArray(o.p) || o.p.length !== sizeOf()) return null; return new Net(Float32Array.from(o.p)); }
}

// 自分のまわりを数にする
export function observe(c, x = new Float32Array(IN)) {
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
  return x;
}

// できる行動（decideAct が none/bump でないもの）の印
export function legalMask(c, m = new Uint8Array(OUT)) {
  for (let a = 0; a < OUT; a++) { const A = ACTIONS[a], r = decideAct(c, A.dir, A.mode, A.dist); m[a] = r && r.kind !== 'none' && r.kind !== 'bump' ? 1 : 0; }
  return m;
}

// ふつうのCPUの行動 { dir, mode } に近い行動の番号（8つに当てはまらない行動は -1）
export const actionIndex = (mv) => (mv.mode === 'normal' ? mv.dir * 2 : mv.mode === 'special' ? mv.dir * 2 + 1 : -1);

// 印のついた行動だけで softmax（logit z → 確率 p）
export function softmax(z, mask, p = new Float32Array(OUT), temp = 1) {
  let mx = -Infinity; for (let k = 0; k < OUT; k++) if (mask[k] && z[k] > mx) mx = z[k];
  let s = 0;
  for (let k = 0; k < OUT; k++) { p[k] = mask[k] ? Math.exp((z[k] - mx) / temp) : 0; s += p[k]; }
  if (s > 0) for (let k = 0; k < OUT; k++) p[k] /= s;
  return p;
}

// ---- 使う重み（学習が差し替える）----
export const brain = { net: null, record: null, watch: null, explore: 1 }; // watch：ふつうのCPUの決めた行動を見ている（まねの学習用）
export const setBrain = (net) => { brain.net = net; };
export const nets = new Map(); // 名前を付けて保存した重み（id → Net）。CPU ごとに選べる
let bx = new Float32Array(IN), bm = new Uint8Array(OUT), bp = new Float32Array(OUT);

// c の次の行動 { dir, mode, dist }（動けない・重みがない時は null）。学習中は brain.record があれば（観測・印・選んだ行動）を残す
export function nnThink(c, rng = rand) {
  const net = (c.ai && c.ai.nnw && nets.get(c.ai.nnw)) || brain.net;
  if (!net) return null;
  const mask = legalMask(c, bm);
  if (!mask.some((v) => v)) return null;
  const x = observe(c, bx), { z } = net.forward(x);
  const p = softmax(z, mask, bp, brain.explore);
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
    const net = this.net, p = net.p, g = this.g, o1 = net.o1, o2 = net.o2, o3 = net.o3;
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
