// 先読みの盤面評価に足す「価値関数」：盤面の特徴（サイズによらない数十個の数）から、これから先に伸びる得点を予想する小さな多層パーセプトロン。
// 遊ばせて集めた（盤面の特徴, そのあとの得点の増え方）で学習する（scripts/train-value.mjs）。重みは assets/nn/value.json
import { ORIENT } from './nn-sim.js';

// VF：特徴の数／VH：隠れ層の数
export const VF = 34, VH = 24;
const DX = [0, 1, 0, -1], DZ = [-1, 0, 1, 0];

// 特徴の並び（盤の大きさによらないよう、割合や距離を 0〜1 付近にそろえてある）：
//   [0..5] 目ごとの止まっているサイコロの数（×0.1）  [6..11] 目ごとの「塊の大きさ÷目」の合計  [12..17] あと1つでそろう塊（目ごと）
//   [18] サイコロの数  [19] 積んだ列の数  [20] 最大の高さ  [21] 足元の高さ  [22..28] 持っているか・持っている目
//   [29..31] 一番近い／あと1つでそろう塊／持っている目と同じ目のサイコロ、までの近さ  [32] 隣り合う同じ目の組の数  [33] 沈み中の数
// 盤面（nn-sim の状態）の特徴
export function features(S, f = new Float32Array(VF)) {
  f.fill(0);
  const N = S.N, seen = new Uint8Array(N * N), cols = S.cols;
  const topOf = (i) => { const c = cols[i]; return c.length ? c[c.length - 1] : -1; };
  let dice = 0, stacked = 0, maxH = 0, sinking = 0, pairs = 0, nearAny = 99, nearShort = 99, nearHeld = 99;
  const heldV = S.held >= 0 ? ORIENT[S.o[S.held]].t : 0;
  for (let i = 0; i < N * N; i++) {
    const c = cols[i]; if (c.length > 1) stacked++; if (c.length > maxH) maxH = c.length;
    const t = topOf(i); if (t < 0) continue;
    dice += c.length;
    if (S.s[t] !== 0) { sinking++; continue; }
    const v = ORIENT[S.o[t]].t, dd = Math.abs(i % N - S.cx) + Math.abs(((i / N) | 0) - S.cz);
    if (dd && dd < nearAny) nearAny = dd;
    if (heldV && v === heldV && dd && dd < nearHeld) nearHeld = dd;
    f[v - 1] += 0.1;
    if (seen[i]) continue;
    let size = 0, nearG = 99; const q = [i]; seen[i] = 1;
    while (q.length) {
      const j = q.pop(); size++; const jx = j % N, jz = (j - jx) / N;
      const d2 = Math.abs(jx - S.cx) + Math.abs(jz - S.cz); if (d2 && d2 < nearG) nearG = d2;
      for (let d = 0; d < 4; d++) {
        const nx = jx + DX[d], nz = jz + DZ[d]; if (nx < 0 || nz < 0 || nx >= N || nz >= N) continue;
        const k = nz * N + nx; if (seen[k]) continue; const u = topOf(k);
        if (u < 0 || S.s[u] !== 0 || ORIENT[S.o[u]].t !== v) continue; seen[k] = 1; q.push(k); pairs++;
      }
    }
    f[6 + v - 1] += Math.min(size, v) / v / 6;
    if (v >= 2 && size === v - 1) { f[12 + v - 1] += 0.25; if (nearG < nearShort) nearShort = nearG; }
  }
  f[18] = dice / 40; f[19] = stacked / 10; f[20] = maxH / 4;
  const own = cols[S.cz * N + S.cx].length; f[21] = own / 3;
  if (heldV) { f[22] = 1; f[22 + heldV] = 1; }
  f[29] = nearAny === 99 ? 0 : 1 - Math.min(nearAny, 12) / 12;
  f[30] = nearShort === 99 ? 0 : 1 - Math.min(nearShort, 12) / 12;
  f[31] = nearHeld === 99 ? 0 : 1 - Math.min(nearHeld, 12) / 12;
  f[32] = pairs / 20; f[33] = sinking / 6;
  return f;
}

// 価値のネット（VF → VH（ReLU）→ 1）。p：w1[VH][VF], b1[VH], w2[VH], b2。mu・sd：特徴のそろえ方と、得点のもどし方
export class ValueNet {
  constructor(p, fmu, fsd, ymu, ysd) { this.p = p; this.fmu = fmu; this.fsd = fsd; this.ymu = ymu; this.ysd = ysd; this.h = new Float32Array(VH); this.z = new Float32Array(VF); }
  static size() { return VH * VF + VH + VH + 1; }
  // 特徴 f から価値を出す。入力は平均 fmu・ばらつき fsd でそろえ、出力は ysd・ymu で得点の単位に戻す
  predict(f) {
    const { p, h, z, fmu, fsd } = this;
    for (let i = 0; i < VF; i++) z[i] = (f[i] - fmu[i]) / fsd[i];
    let out = p[VH * VF + 2 * VH];
    for (let j = 0; j < VH; j++) {
      let s = p[VH * VF + j]; const b = j * VF;
      for (let i = 0; i < VF; i++) s += p[b + i] * z[i];
      h[j] = s > 0 ? s : 0; out += p[VH * VF + VH + j] * h[j];
    }
    return out * this.ysd + this.ymu;
  }
  toJSON() { return { VF, VH, p: Array.from(this.p, (v) => +v.toFixed(5)), fmu: Array.from(this.fmu, (v) => +v.toFixed(5)), fsd: Array.from(this.fsd, (v) => +v.toFixed(5)), ymu: this.ymu, ysd: this.ysd }; }
  static fromJSON(o) { return o && o.VF === VF && o.VH === VH && o.p.length === ValueNet.size() ? new ValueNet(Float32Array.from(o.p), Float32Array.from(o.fmu), Float32Array.from(o.fsd), o.ymu, o.ysd) : null; }
}
// 使っている価値関数（無ければ null。nn-search.js が beta > 0 の時だけ使う）
export const valueState = { net: null };
// 学習済みの価値関数（assets/nn/value.json）を読む。無ければ何もしない（標準では無く、beta=0 で使わない）
export async function loadValueNet(url = new URL('../../assets/nn/value.json', import.meta.url)) {
  try { const r = await fetch(url); if (r.ok) valueState.net = ValueNet.fromJSON(await r.json()); } catch (e) { /* なし */ }
  return !!valueState.net;
}

// 回帰で学習（Adam、ミニバッチ）。X：標本×VF、Y：標本ごとの目標。net を新しく作って返す。net0 があればそこから続ける
export function fitValue(X, Y, { epochs = 20, lr = 0.003, batch = 256, net0 = null, log = null } = {}) {
  const n = Y.length, fmu = new Float32Array(VF), fsd = new Float32Array(VF);
  for (let k = 0; k < n; k++) for (let i = 0; i < VF; i++) fmu[i] += X[k * VF + i] / n;
  for (let k = 0; k < n; k++) for (let i = 0; i < VF; i++) fsd[i] += (X[k * VF + i] - fmu[i]) ** 2 / n;
  for (let i = 0; i < VF; i++) fsd[i] = Math.sqrt(fsd[i]) + 1e-3;
  let ymu = 0, ysd = 0; for (let k = 0; k < n; k++) ymu += Y[k] / n; for (let k = 0; k < n; k++) ysd += (Y[k] - ymu) ** 2 / n; ysd = Math.sqrt(ysd) + 1e-6;
  const p = new Float32Array(ValueNet.size());
  if (net0) p.set(net0.p); else for (let i = 0; i < VH * VF; i++) p[i] = (Math.random() * 2 - 1) * Math.sqrt(2 / VF) * 0.7, p[VH * VF + VH + (i % VH)] = (Math.random() * 2 - 1) * Math.sqrt(1 / VH);
  const m = new Float32Array(p.length), v = new Float32Array(p.length), g = new Float32Array(p.length);
  const idx = Uint32Array.from({ length: n }, (_, i) => i), z = new Float32Array(VF), h = new Float32Array(VH);
  let t = 0;
  for (let ep = 0; ep < epochs; ep++) {
    for (let i = n - 1; i > 0; i--) { const j = (Math.random() * (i + 1)) | 0; const x = idx[i]; idx[i] = idx[j]; idx[j] = x; }
    let loss = 0;
    for (let s = 0; s < n; s += batch) {
      const e = Math.min(n, s + batch); g.fill(0);
      for (let q = s; q < e; q++) {
        const k = idx[q], y = (Y[k] - ymu) / ysd;
        for (let i = 0; i < VF; i++) z[i] = (X[k * VF + i] - fmu[i]) / fsd[i];
        let out = p[VH * VF + 2 * VH];
        for (let j = 0; j < VH; j++) { let a = p[VH * VF + j]; const b = j * VF; for (let i = 0; i < VF; i++) a += p[b + i] * z[i]; h[j] = a > 0 ? a : 0; out += p[VH * VF + VH + j] * h[j]; }
        const d = out - y; loss += d * d;
        g[VH * VF + 2 * VH] += d;
        for (let j = 0; j < VH; j++) {
          g[VH * VF + VH + j] += d * h[j];
          if (h[j] <= 0) continue;
          const dh = d * p[VH * VF + VH + j]; g[VH * VF + j] += dh; const b = j * VF;
          for (let i = 0; i < VF; i++) g[b + i] += dh * z[i];
        }
      }
      t++; const c1 = 1 - 0.9 ** t, c2 = 1 - 0.999 ** t, cnt = e - s;
      for (let i = 0; i < p.length; i++) { const gi = g[i] / cnt; m[i] = 0.9 * m[i] + 0.1 * gi; v[i] = 0.999 * v[i] + 0.001 * gi * gi; p[i] -= lr * (m[i] / c1) / (Math.sqrt(v[i] / c2) + 1e-8); }
    }
    if (log) log(ep, loss / n);
  }
  return new ValueNet(p, fmu, fsd, ymu, ysd);
}
