// ニューラル CPU の学習の計算（方策勾配 REINFORCE＋Adam）。画面にも盤面にも触れない純粋な計算
import { IN, H, OUT, Net, softmax } from './nn.js';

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
      net.forward(s.x, h, z); softmax(z, s.mask, pr);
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
        for (let i = 0; i < IN; i++) { const v = x[i]; if (v !== 0) g[b + i] += d * v; }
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
export { Net };
