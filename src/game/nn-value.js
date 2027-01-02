// ニューラルCPUの先読みで使う「価値の見積もり」：模擬の盤面（nn-sim.js）から、この先に稼げそうな得点を小さなネットで見積もる。
// 重みは assets/nn/value.json（scripts/az-leaf.mjs --td 0.7 で学習した。入力 → 隠れ層 → 1つの数）。読み込むまでは、見積もりを使わない。
// 入力は nn-observe.js の observe の「盤面」の部分と同じ並びに、試合の残り時間を足したもの。
import { LEAF_WEIGHT } from '../data/leaf-eval.js';
import { F, IN, R, W } from './nn-net.js';
import { ORIENT } from './nn-sim.js';

const N_IN = IN + 1; // 盤面の数 ＋ 残り時間
export const gameClock = { left: 0.5 }; // 試合の残り時間（0〜1）。試合を進める側（app/update.js）が入れる。制限時間がなければ 0.5
let weights = null, hidden = 0; // 重み（w1[hidden][N_IN]・b1・w2・b2 を1本にした配列）と隠れ層の数
let loading = null;
const x = new Float32Array(N_IN), nz = new Int16Array(N_IN);

export const valueReady = () => !!weights;
// 重みを読み込む（1回だけ。失敗したら、次に呼ばれた時にもう一度）
export function loadValue() {
  loading ||= fetch(new URL('../../assets/nn/value.json', import.meta.url))
    .then((r) => r.json())
    .then(({ n, w }) => {
      const f = new Float32Array(Uint8Array.from(atob(w), (c) => c.charCodeAt(0)).buffer);
      if (n !== N_IN) throw new Error('価値のネットの入力の数が合いません');
      hidden = (f.length - 1) / (N_IN + 2); weights = f;
    })
    .catch(() => { loading = null; });
  return loading;
}
const height = (col) => Math.min(col.length, 4) / 3; // 列の高さ（4段で頭打ち）
const mark = (at, o) => { x[at + ORIENT[o].t] = 1; }; // 上の目の所に印
// マス i（列 col）を x の at 番目から書く
function readCell(S, i, at, other) {
  const col = S.cols[i];
  x[at] = 1; x[at + 1] = height(col);
  if (col.length) { const d = col[col.length - 1]; mark(at + 1, S.o[d]); if (S.s[d] === 1) x[at + 8] = 1; }
  if (other && S.occ[i]) x[at + 9] = 1;
}
// 模擬の盤面 S を、ネットの入力にする
function observeSim(S) {
  x.fill(0);
  const N = S.N;
  let at = 0;
  for (let dz = -R; dz <= R; dz++) for (let dx = -R; dx <= R; dx++, at += F) {
    const cx = S.cx + dx, cz = S.cz + dz;
    if (cx >= 0 && cz >= 0 && cx < N && cz < N) readCell(S, cz * N + cx, at, dx || dz);
  }
  at = W * W * F;
  x[at] = height(S.cols[S.cz * N + S.cx]);
  let filled = 0; for (let i = 0; i < N * N; i++) if (S.cols[i].length) filled++;
  x[at + 1] = filled / (N * N);
  if (S.held >= 0) { x[at + 2] = 1; mark(at + 2, S.o[S.held]); }
  x[IN] = gameClock.left;
}
// ネットの出力。入力はほとんど 0 なので、0 でない所だけ足す
function estimate(S) {
  observeSim(S);
  let m = 0; for (let i = 0; i < N_IN; i++) if (x[i] !== 0) nz[m++] = i;
  const w = weights, o1 = N_IN * hidden, o2 = o1 + hidden;
  let out = w[o2 + hidden];
  for (let j = 0; j < hidden; j++) {
    let s = w[o1 + j]; const b = j * N_IN;
    for (let t = 0; t < m; t++) s += w[b + nz[t]] * x[nz[t]];
    if (s > 0) out += s * w[o2 + j];
  }
  return out;
}
// depth 手の先読みで、盤面の良さに足す値を返す関数（足さない時は null）
export function leafBonus(depth) {
  const k = weights && LEAF_WEIGHT.find(([d]) => depth >= d)?.[1];
  return k ? (S) => k * estimate(S) : null;
}
