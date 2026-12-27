// ニューラルネットワークの本体：重みの形（Net）と前向きの計算、行動の確率（softmax）。全体の説明は nn.js
// R：見る範囲の半径（自分を中心に 7×7）／W：一辺／F：1マスあたりの数の個数／EXTRA：マス以外の入力（足元の高さ・盤の埋まり具合・持っているサイコロ）
export const R = 3, W = 2 * R + 1, F = 10, EXTRA = 9;
// IN：隠れ層への入力の数／H：隠れ層の数／OUT：行動の数／NF：行動ごとの手がかりの数（つながった割合・消えるか・増え方・サイコロを動かすか・近づいた分）
export const IN = W * W * F + EXTRA, H = 32, OUT = 32, NF = 5;
export const XN = IN + OUT * NF; // 記録する観測の長さ：隠れ層への入力 IN ＋ 行動ごとの手がかり OUT×NF

// 重み全体の長さ
const sizeOf = () => IN * H + H + H * OUT + OUT + OUT * NF;
// 重み（1本の Float32Array。w1[H][IN], b1[H], w2[OUT][H], b2[OUT], wf[OUT][NF] の順。wf は行動ごとの手がかりへの重み）
export const nz = new Int16Array(IN); // 入力のうち 0 でない番号（forward が作り、直後の逆伝播も使う）
export let lastNz = 0; // その数
// 重みを持って、前向きの計算（forward）をするだけのクラス。学習は Learner が重みを書き換える
export class Net {
  constructor(p) { this.p = p || new Float32Array(sizeOf()); } // 重みは全部を1本の配列に並べる：入力→中間、中間の定数、中間→出力、出力の定数、手ごとの特徴の重み
  // 乱数で初期化：ほぼ正規分布（一様乱数6個の和）で、入力・隠れ層の数に合わせて小さめに。出力層はさらに 0.3 倍して、最初は行動の差を小さくする
  static random(rng = Math.random) {
    const n = new Net(), p = n.p;
    const g = () => { let s = 0; for (let i = 0; i < 6; i++) s += rng(); return (s - 3) / Math.sqrt(0.5); };
    for (let i = 0; i < IN * H; i++) p[i] = g() * Math.sqrt(1 / IN);
    const o2 = IN * H + H;
    for (let i = 0; i < H * OUT; i++) p[o2 + i] = g() * Math.sqrt(1 / H) * 0.3;
    return n;
  }
  // 重みの並びの中で、b1・w2・b2・wf が始まる位置
  get o1() { return IN * H; }
  get o2() { return IN * H + H; } // 中間→出力の始まり
  get o3() { return IN * H + H + H * OUT; } // 出力の定数の始まり
  get o4() { return IN * H + H + H * OUT + OUT; } // 手ごとの特徴の重みの始まり
  // 前向き：x（長さ IN）→ 隠れ層 h（長さ H）と logit z（長さ OUT）
  forward(x, h = new Float32Array(H), z = new Float32Array(OUT)) {
    const p = this.p, o1 = this.o1, o2 = this.o2, o3 = this.o3, o4 = this.o4;
    // 入力のほとんどは 0 なので、0 でない番号だけを先に集めてから足す（足す順は同じなので答えも同じ）
    let m = 0;
    for (let i = 0; i < IN; i++) if (x[i] !== 0) nz[m++] = i;
    for (let j = 0; j < H; j++) {
      let s = p[o1 + j]; const b = j * IN;
      for (let t = 0; t < m; t++) { const i = nz[t]; s += p[b + i] * x[i]; }
      h[j] = s > 0 ? s : 0; // 負の値は 0 にする（ReLU）
    }
    lastNz = m;
    // 手 k の点 ＝ 定数 ＋ 中間の層 ＋ その手だけの特徴
    for (let k = 0; k < OUT; k++) {
      let s = p[o3 + k]; const b = o2 + k * H;
      for (let j = 0; j < H; j++) s += p[b + j] * h[j];
      for (let f = 0; f < NF; f++) s += p[o4 + k * NF + f] * x[IN + k * NF + f];
      z[k] = s;
    }
    return { h, z };
  }
  // 旧形式（JSON）での書き出し・読み込み。いまの保存は weights-io.js の safetensors。形が違えば null（使えない重み）
  toJSON() { return { v: 2, R, H, IN, OUT, p: Array.from(this.p, (v) => Math.round(v * 1e4) / 1e4) }; }
  static fromJSON(o) { // 前の保存の形（数の配列）から作る
    const same = o && o.v === 2 && o.IN === IN && o.H === H && o.OUT === OUT && Array.isArray(o.p) && o.p.length === sizeOf();
    return same ? new Net(Float32Array.from(o.p)) : null;
  }
}

// 印のついた行動だけで softmax（logit z → 確率 p）。temp が小さいほど、点の高い行動に偏る。印のない行動の確率は 0
export function softmax(z, mask, p = new Float32Array(OUT), temp = 1) {
  // いちばん大きい点を引いてから exp を取り、桁あふれを防ぐ。できない手は確率 0
  let mx = -Infinity; for (let k = 0; k < OUT; k++) if (mask[k] && z[k] > mx) mx = z[k];
  let s = 0;
  for (let k = 0; k < OUT; k++) { p[k] = mask[k] ? Math.exp((z[k] - mx) / temp) : 0; s += p[k]; }
  if (s > 0) for (let k = 0; k < OUT; k++) p[k] /= s;
  return p;
}
