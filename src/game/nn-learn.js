// ニューラルネットワークの学習（方策勾配 REINFORCE ＋ Adam）：割引累積得点と、重みを書き換える学習器。回すのは src/app/train.js
import { H, IN, NF, OUT, lastNz, nz, softmax } from './nn-net.js';

// 割引累積得点：1試合ぶんの記録（steps：{ x, mask, a, score }）から、行動ごとの「そのあとの得点の割引合計」を出す
//   step.score はその行動を選んだ時の得点。最後の step の次の得点は finalScore
export function returns(steps, finalScore, gamma = 0.97) {
  const G = new Float32Array(steps.length);
  // 後ろから足していく：今の値 ＝ この手で増えた点 ＋ 割引率 × 次の手の値
  let acc = 0;
  for (let i = steps.length - 1; i >= 0; i--) {
    const next = i + 1 < steps.length ? steps[i + 1].score : finalScore;
    acc = (next - steps[i].score) + gamma * acc;
    G[i] = acc;
  }
  return G;
}

// 学習器。方策勾配（REINFORCE）＋ Adam で、選んだ行動の確率を、結果のよかった（優位が高い）行動ほど上げる。
//   lr 学習率／beta 探索を保つためのエントロピーの重み（大きいほど確率が偏らない）／clip 優位の外れ値の切り詰め
//   raw = true の時は「正解の行動を当てる」まね学習（交差エントロピー）で、優位は使わない
// 優位 adv の平均とばらつき
function spread(samples) {
  const n = samples.length;
  // 平均 0・ばらつき 1 にそろえると、点の大きさに左右されず学べる
  let mean = 0; for (const s of samples) mean += s.adv; mean /= n;
  let varr = 0; for (const s of samples) varr += (s.adv - mean) ** 2;
  return [mean, Math.sqrt(varr / n) + 1e-6];
}
// 確率 pr のエントロピー（ばらけ具合。大きいほど、いろいろな行動を試す）
function entropy(pr) { let e = 0; for (let k = 0; k < OUT; k++) if (pr[k] > 1e-9) e -= pr[k] * Math.log(pr[k]); return e; }

export class Learner {
  // lr 1回に動かす大きさ・beta 動きを散らばらせる強さ・clip 勾配（直す向きと量）の上限
  constructor(net, { lr = 0.003, beta = 0.01, clip = 5 } = {}) {
    this.net = net; this.lr = lr; this.beta = beta; this.clip = clip;
    const n = net.p.length;
    this.m = new Float32Array(n); this.v = new Float32Array(n); this.t = 0;
    this.g = new Float32Array(n);
  }
  // samples：{ x, mask, a, adv }。優位（adv）をそろえて 1回更新する。更新前の平均エントロピーを返す
  // raw：正解の行動を学ぶ（まね）。そうでなければ優位をそろえて方策勾配
  update(samples, raw = false) {
    this.g.fill(0);
    const n = samples.length; if (!n) return 0;
    const [mean, sd] = raw ? [0, 1] : spread(samples);
    const h = new Float32Array(H), z = new Float32Array(OUT), pr = new Float32Array(OUT), dz = new Float32Array(OUT), dh = new Float32Array(H);
    let ent = 0;
    for (const s of samples) {
      const adv = raw ? 1 : Math.max(-this.clip, Math.min(this.clip, (s.adv - mean) / sd));
      this.net.forward(s.x, h, z); const m = lastNz; softmax(z, s.mask, pr); // m：入力で 0 でない数（逆伝播でも同じ番号だけ足す）
      const e = entropy(pr); ent += e;
      // 出力の点 z への勾配 dz：優位 × (確率 − 正解なら1) ＋ エントロピー項（確率が偏りすぎるのを抑える）
      for (let k = 0; k < OUT; k++) {
        const pk = pr[k];
        dz[k] = s.mask[k] ? adv * (pk - (k === s.a ? 1 : 0)) + (raw ? 0 : this.beta * pk * (Math.log(pk + 1e-9) + e)) : 0;
      }
      this._backOut(s.x, h, dz, dh);
      this._backHidden(s.x, h, dh, m);
    }
    this._step(n);
    return ent / n;
  }
  // 逆伝播：出力層（b2・wf・w2）の勾配を溜めつつ、隠れ層への勾配 dh を作る
  _backOut(x, h, dz, dh) {
    const { p, o2, o3, o4 } = this.net, g = this.g;
    dh.fill(0);
    for (let k = 0; k < OUT; k++) {
      const d = dz[k]; if (d === 0) continue;
      g[o3 + k] += d;
      for (let f = 0; f < NF; f++) g[o4 + k * NF + f] += d * x[IN + k * NF + f];
      const b = o2 + k * H;
      for (let j = 0; j < H; j++) { g[b + j] += d * h[j]; dh[j] += d * p[b + j]; }
    }
  }
  // 隠れ層（ReLU：0 以下の所は勾配なし）の勾配を、入力のうち 0 でない所（nz の始めの m 個）だけに足す
  _backHidden(x, h, dh, m) {
    const g = this.g, o1 = this.net.o1;
    for (let j = 0; j < H; j++) {
      if (h[j] <= 0 || dh[j] === 0) continue;
      const d = dh[j], b = j * IN; g[o1 + j] += d;
      for (let t = 0; t < m; t++) { const i = nz[t]; g[b + i] += d * x[i]; }
    }
  }
  // Adam：n 件ぶんの勾配の平均で、移動平均 m と二乗の移動平均 v を使い、重みごとに歩幅を整えて更新する（c1・c2 は始めの偏りの補正）
  _step(n) {
    this.t++;
    const p = this.net.p, g = this.g, b1 = 0.9, b2 = 0.999, c1 = 1 - b1 ** this.t, c2 = 1 - b2 ** this.t, m = this.m, v = this.v;
    for (let i = 0; i < p.length; i++) {
      const gi = g[i] / n;
      m[i] = b1 * m[i] + (1 - b1) * gi; v[i] = b2 * v[i] + (1 - b2) * gi * gi;
      p[i] -= this.lr * (m[i] / c1) / (Math.sqrt(v[i] / c2) + 1e-8);
    }
  }
}
