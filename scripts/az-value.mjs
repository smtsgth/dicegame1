// 実験の道具（az-leaf.mjs・az-ppo.mjs）で使う、価値のネット（入力 n → 隠れ層 H → 1つの数）。
// 重みは1本の配列：w1[H][n]・b1[H]・w2[H]・b2
export const H = 64; // 隠れ層の数
const nz = new Int16Array(4096), hid = new Float32Array(H);
let nzCount = 0;
// 入力 x の値。入力はほとんど 0 なので、0 でない所だけ足す
export function forward(w, x, n) {
  nzCount = 0; for (let i = 0; i < n; i++) if (x[i] !== 0) nz[nzCount++] = i;
  let out = w[n * H + H + H];
  for (let j = 0; j < H; j++) {
    let s = w[n * H + j]; const b = j * n;
    for (let t = 0; t < nzCount; t++) s += w[b + nz[t]] * x[nz[t]];
    hid[j] = s > 0 ? s : 0; out += hid[j] * w[n * H + H + j];
  }
  return out;
}
// 新しい重み（出力の初期値は mean）と、Adam の状態
export function makeValue(n, mean = 0) {
  const w = new Float32Array(n * H + H + H + 1);
  for (let i = 0; i < n * H; i++) w[i] = (Math.random() - 0.5) * 0.05;
  for (let j = 0; j < H; j++) w[n * H + H + j] = (Math.random() - 0.5) * 0.2;
  w[w.length - 1] = mean;
  return { n, w, m: new Float32Array(w.length), v: new Float32Array(w.length), g: new Float32Array(w.length), t: 0 };
}
// count 個の局面（pick(b) が [x, 正解] を返す）で、二乗誤差を1回分直す
export function trainStep(net, count, pick, lr) {
  const { n, w, m, v, g } = net, o1 = n * H, o2 = o1 + H, o3 = o2 + H;
  g.fill(0);
  for (let b = 0; b < count; b++) {
    const [x, z] = pick(b), d = forward(w, x, n) - z;
    g[o3] += d;
    for (let j = 0; j < H; j++) {
      g[o2 + j] += d * hid[j];
      if (hid[j] <= 0) continue;
      const dh = d * w[o2 + j]; g[o1 + j] += dh;
      for (let t = 0; t < nzCount; t++) g[j * n + nz[t]] += dh * x[nz[t]];
    }
  }
  net.t++;
  const c1 = 1 - 0.9 ** net.t, c2 = 1 - 0.999 ** net.t;
  for (let i = 0; i < w.length; i++) {
    const gi = g[i] / count;
    m[i] = 0.9 * m[i] + 0.1 * gi; v[i] = 0.999 * v[i] + 0.001 * gi * gi;
    w[i] -= lr * (m[i] / c1) / (Math.sqrt(v[i] / c2) + 1e-8);
  }
}
export const toB64 = (f) => Buffer.from(f.buffer).toString('base64');
export const fromB64 = (t) => new Float32Array(Uint8Array.from(Buffer.from(t, 'base64')).buffer);
