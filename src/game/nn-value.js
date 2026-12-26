// 先読みの盤面評価に足す「価値関数」：盤面の特徴（サイズによらない数十個の数）から、これから先に伸びる得点を予想する小さな多層パーセプトロン。
// 遊ばせて集めた（盤面の特徴, そのあとの得点の増え方）で学習する（scripts/train-value.mjs）。重みは assets/nn/value.json
import { ORIENT, cluster, clusterNear, scanned, startScan } from './nn-sim.js';

// VF：特徴の数／VH：隠れ層の数
export const VF = 34, VH = 24;
const closeness = (d) => (d === 99 ? 0 : 1 - Math.min(d, 12) / 12); // 距離 → 近さ（0〜1。無ければ 0）

// 特徴の並び（盤の大きさによらないよう、割合や距離を 0〜1 付近にそろえてある）：
//   [0..5] 目ごとの止まっているサイコロの数（×0.1）  [6..11] 目ごとの「塊の大きさ÷目」の合計  [12..17] あと1つでそろう塊（目ごと）
//   [18] サイコロの数  [19] 積んだ列の数  [20] 最大の高さ  [21] 足元の高さ  [22..28] 持っているか・持っている目
//   [29..31] 一番近い／あと1つでそろう塊／持っている目と同じ目のサイコロ、までの近さ  [32] 塊ごとの「大きさ−1」の合計  [33] 沈み中の数
// 盤面（nn-sim の状態）の特徴
export function features(S, f = new Float32Array(VF)) {
  f.fill(0); startScan(S);
  const N = S.N, cols = S.cols, heldV = S.held >= 0 ? ORIENT[S.o[S.held]].t : 0;
  let dice = 0, stacked = 0, maxH = 0, sinking = 0, pairs = 0, nearAny = 99, nearShort = 99, nearHeld = 99;
  for (let i = 0; i < N * N; i++) {
    const c = cols[i]; if (!c.length) continue;
    if (c.length > 1) stacked++; if (c.length > maxH) maxH = c.length;
    const t = c[c.length - 1]; dice += c.length;
    if (S.s[t] !== 0) { sinking++; continue; }
    const v = ORIENT[S.o[t]].t, dd = Math.abs(i % N - S.cx) + Math.abs(((i / N) | 0) - S.cz) || 99; // 足元は「近いサイコロ」に数えない
    nearAny = Math.min(nearAny, dd); if (v === heldV) nearHeld = Math.min(nearHeld, dd);
    f[v - 1] += 0.1;
    if (scanned(i)) continue;
    const size = cluster(S, i, v); pairs += size - 1;
    f[6 + v - 1] += Math.min(size, v) / v / 6;
    if (v >= 2 && size === v - 1) { f[12 + v - 1] += 0.25; nearShort = Math.min(nearShort, clusterNear); }
  }
  f[18] = dice / 40; f[19] = stacked / 10; f[20] = maxH / 4;
  f[21] = cols[S.cz * N + S.cx].length / 3;
  if (heldV) { f[22] = 1; f[22 + heldV] = 1; }
  f[29] = closeness(nearAny); f[30] = closeness(nearShort); f[31] = closeness(nearHeld);
  f[32] = pairs / 20; f[33] = sinking / 6;
  return f;
}

// 重み p の並び：w1[VH][VF]（0 から）, b1[VH]（B1 から）, w2[VH]（W2 から）, b2（B2）
const B1 = VH * VF, W2 = B1 + VH, B2 = W2 + VH;
// そろえた特徴 z から出力を計算する。隠れ層の値は h に入る
function forward(p, z, h) {
  let out = p[B2];
  for (let j = 0; j < VH; j++) {
    let s = p[B1 + j]; const b = j * VF;
    for (let i = 0; i < VF; i++) s += p[b + i] * z[i];
    h[j] = s > 0 ? s : 0; out += p[W2 + j] * h[j];
  }
  return out;
}

// 価値のネット（VF → VH（ReLU）→ 1）。p：w1[VH][VF], b1[VH], w2[VH], b2。mu・sd：特徴のそろえ方と、得点のもどし方
export class ValueNet {
  constructor(p, fmu, fsd, ymu, ysd) { this.p = p; this.fmu = fmu; this.fsd = fsd; this.ymu = ymu; this.ysd = ysd; this.h = new Float32Array(VH); this.z = new Float32Array(VF); }
  static size() { return B2 + 1; }
  // 特徴 f から価値を出す。入力は平均 fmu・ばらつき fsd でそろえ、出力は ysd・ymu で得点の単位に戻す
  predict(f) {
    const { z, fmu, fsd } = this;
    for (let i = 0; i < VF; i++) z[i] = (f[i] - fmu[i]) / fsd[i];
    return forward(this.p, z, this.h) * this.ysd + this.ymu;
  }
  toJSON() {
    const r5 = (a) => Array.from(a, (v) => +v.toFixed(5));
    return { VF, VH, p: r5(this.p), fmu: r5(this.fmu), fsd: r5(this.fsd), ymu: this.ymu, ysd: this.ysd };
  }
  // 形が違えば null（使えない）
  static fromJSON(o) {
    if (!o || o.VF !== VF || o.VH !== VH || o.p.length !== ValueNet.size()) return null;
    return new ValueNet(...[o.p, o.fmu, o.fsd].map((a) => Float32Array.from(a)), o.ymu, o.ysd);
  }
}
// 使っている価値関数（無ければ null。nn-search.js が beta > 0 の時だけ使う）
export const valueState = { net: null };
// 学習済みの価値関数（assets/nn/value.json）を読む。無ければ何もしない（標準では無く、beta=0 で使わない）
export async function loadValueNet(url = new URL('../../assets/nn/value.json', import.meta.url)) {
  try { const r = await fetch(url); if (r.ok) valueState.net = ValueNet.fromJSON(await r.json()); } catch (e) { /* なし */ }
  return !!valueState.net;
}

// ---- 学習 ----
// 特徴ごとの平均とばらつき（入力をそろえるのに使う）
function featureStats(X, n) {
  const fmu = new Float32Array(VF), fsd = new Float32Array(VF);
  for (let k = 0; k < n; k++) for (let i = 0; i < VF; i++) fmu[i] += X[k * VF + i] / n;
  for (let k = 0; k < n; k++) for (let i = 0; i < VF; i++) fsd[i] += (X[k * VF + i] - fmu[i]) ** 2 / n;
  for (let i = 0; i < VF; i++) fsd[i] = Math.sqrt(fsd[i]) + 1e-3;
  return [fmu, fsd];
}
// 目標の平均とばらつき
function targetStats(Y, n) {
  let mu = 0, sd = 0;
  for (let k = 0; k < n; k++) mu += Y[k] / n;
  for (let k = 0; k < n; k++) sd += (Y[k] - mu) ** 2 / n;
  return [mu, Math.sqrt(sd) + 1e-6];
}
// 始めの重み：小さな乱数
function initWeights() {
  const p = new Float32Array(ValueNet.size()), r = (v) => (Math.random() * 2 - 1) * Math.sqrt(v);
  for (let i = 0; i < B1; i++) { p[i] = r(2 / VF) * 0.7; p[W2 + (i % VH)] = r(1 / VH); }
  return p;
}
// 標本1つの勾配を g に足す（d：出力の誤差）
function addGrad(g, p, z, h, d) {
  g[B2] += d;
  for (let j = 0; j < VH; j++) {
    g[W2 + j] += d * h[j];
    if (h[j] <= 0) continue;
    const dh = d * p[W2 + j]; g[B1 + j] += dh; const b = j * VF;
    for (let i = 0; i < VF; i++) g[b + i] += dh * z[i];
  }
}
// Adam：重み p を1回更新する関数を作る（g：cnt 標本ぶんの勾配の合計）
function makeAdam(p, lr) {
  const m = new Float32Array(p.length), v = new Float32Array(p.length); let t = 0;
  return (g, cnt) => {
    t++; const c1 = 1 - 0.9 ** t, c2 = 1 - 0.999 ** t;
    for (let i = 0; i < p.length; i++) {
      const gi = g[i] / cnt;
      m[i] = 0.9 * m[i] + 0.1 * gi; v[i] = 0.999 * v[i] + 0.001 * gi * gi;
      p[i] -= lr * (m[i] / c1) / (Math.sqrt(v[i] / c2) + 1e-8);
    }
  };
}
// 並びをかき混ぜる
function shuffle(idx) { for (let i = idx.length - 1; i > 0; i--) { const j = (Math.random() * (i + 1)) | 0, x = idx[i]; idx[i] = idx[j]; idx[j] = x; } }
// 回帰で学習（Adam、ミニバッチ）。X：標本×VF、Y：標本ごとの目標。net を新しく作って返す。net0 があればそこから続ける
export function fitValue(X, Y, { epochs = 20, lr = 0.003, batch = 256, net0 = null, log = null } = {}) {
  const n = Y.length, [fmu, fsd] = featureStats(X, n), [ymu, ysd] = targetStats(Y, n);
  const p = net0 ? Float32Array.from(net0.p) : initWeights(), g = new Float32Array(p.length), adam = makeAdam(p, lr);
  const idx = Uint32Array.from({ length: n }, (_, i) => i), z = new Float32Array(VF), h = new Float32Array(VH);
  for (let ep = 0; ep < epochs; ep++) {
    shuffle(idx);
    let loss = 0;
    for (let s = 0; s < n; s += batch) {
      const e = Math.min(n, s + batch); g.fill(0);
      for (let q = s; q < e; q++) {
        const k = idx[q];
        for (let i = 0; i < VF; i++) z[i] = (X[k * VF + i] - fmu[i]) / fsd[i];
        const d = forward(p, z, h) - (Y[k] - ymu) / ysd; loss += d * d;
        addGrad(g, p, z, h, d);
      }
      adam(g, e - s);
    }
    if (log) log(ep, loss / n);
  }
  return new ValueNet(p, fmu, fsd, ymu, ysd);
}
