import { rand } from './rng.js';
// ニューラルネットワークの CPU：周りの盤面（自分を中心に 7×7 マス）を見て、行動の良さを出す小さな多層パーセプトロン
//   入力：マスごとに [盤面の中か・高さ・上の目（6つ）・沈む/湧く最中か・ほかの生き物がいるか] ＋ 自分の足元の高さ・盤面の埋まり具合
//   ＋ 持っているサイコロの有無と上の目
//   行動ごとの手がかり（入力の後ろに並べる）：その行動でサイコロが動くとき、動いた先で同じ目がどれだけつながるか・そろって消えるか・今よりどれだけ進むか
//   出力：行動32個（4方向 × 歩く・降りる・1マス跳ぶ・2マス跳ぶ・サイコロごと1マス/2マス跳ぶ・持つ/投げる・置く）の logit。できない行動は選ばない
// 学習（方策勾配・REINFORCE＋Adam）は src/app/train.js。ここは画面にも DOM にも触れず、盤面を読むだけ
//
// ■ 全体の流れ（1回の思考 nnThink）
//   1. observe：盤面を数の列 x にし、できる行動の印 mask と、行動ごとの手がかり（x の後ろ）も作る
//   2. net.forward：x から行動ごとの点 z（logit）を出す（隠れ層 H=32 の小さな多層パーセプトロン）
//   3. softmax：できる行動だけで確率 p にする（temperature は brain.explore。小さいほど一番良い手に偏る）
//   4. 先読み（nn-search.js）：数手先までで消える・つながる手が見つかれば、その候補の中で p が一番高い手を選ぶ
//   5. 見つからなければ p に従って行動を1つ引く（併用 c.ai.nnMix がオンなら、代わりに通常の CPU の考え方 cpu.js で決める）
// ■ 行動の番号：方向 dir(0〜3) × 8 ＋ やり方 j(0〜7)。nn-sim.js の MV と同じ並び
// ■ 重みの形（Float32Array 1本）：w1[H][IN]・b1[H]・w2[OUT][H]・b2[OUT]・wf[OUT][NF]
//   wf は「行動ごとの手がかり」を足す重み（行動 k の点 ＋＝ wf[k][f] × その手がかり f）
import { N, grid, dice, inBounds, creatureAt } from './board.js';
import { decideAct, grabbable, throwTarget, placeTarget } from './rules.js';
import { faces } from './orient.js';
import { cpuThink } from './cpu.js';
import { plan, searchCfg } from './nn-search.js';

// R：見る範囲の半径（自分を中心に 7×7）／W：一辺／F：1マスあたりの数の個数／EXTRA：マス以外の入力（足元の高さ・盤の埋まり具合・持っているサイコロ）
export const R = 3, W = 2 * R + 1, F = 10, EXTRA = 9;
// IN：隠れ層への入力の数／H：隠れ層の数／OUT：行動の数／NF：行動ごとの手がかりの数（つながった割合・消えるか・増え方・サイコロを動かすか・近づいた分）
export const IN = W * W * F + EXTRA, H = 32, OUT = 32, NF = 5;
export const XN = IN + OUT * NF; // 記録する観測の長さ：隠れ層への入力 IN ＋ 行動ごとの手がかり OUT×NF
// 方向ごとの8行動：歩く/転がす・降りる/押す・1マス跳ぶ・2マス跳ぶ・サイコロごと1マス・2マス跳ぶ・持つ(持っていれば投げる)・置く
const ACTIONS = [0, 1, 2, 3].flatMap((dir) => [
  { dir, mode: 'normal', dist: 2 }, { dir, mode: 'special', dist: 2 }, { dir, mode: 'jump', dist: 1 }, { dir, mode: 'jump', dist: 2 },
  { dir, mode: 'flip', dist: 1 }, { dir, mode: 'flip', dist: 2 }, { dir, mode: 'grab', dist: 1 }, { dir, mode: 'place', dist: 1 }]);

// 重み全体の長さ
const sizeOf = () => IN * H + H + H * OUT + OUT + OUT * NF;
// 重み（1本の Float32Array。w1[H][IN], b1[H], w2[OUT][H], b2[OUT], wf[OUT][NF] の順。wf は行動ごとの手がかりへの重み）
const nz = new Int16Array(IN); // 入力のうち 0 でない番号（forward が作り、直後の逆伝播も使う）
let lastNz = 0;
// 重みを持って、前向きの計算（forward）をするだけのクラス。学習は Learner が重みを書き換える
export class Net {
  constructor(p) { this.p = p || new Float32Array(sizeOf()); }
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
  // 旧形式（JSON）での書き出し・読み込み。いまの保存は weights-io.js の safetensors。形が違えば null（使えない重み）
  toJSON() { return { v: 2, R, H, IN, OUT, p: Array.from(this.p, (v) => Math.round(v * 1e4) / 1e4) }; }
  static fromJSON(o) { if (!o || o.v !== 2 || o.IN !== IN || o.H !== H || o.OUT !== OUT || !Array.isArray(o.p) || o.p.length !== sizeOf()) return null; return new Net(Float32Array.from(o.p)); }
}

// 自分のまわりを数にする（x の中身：マスごとの F 個 × 49マス → 足元の高さ・盤の埋まり具合・持っているサイコロ → 行動ごとの手がかり）。
//   マスごとの F 個は [盤の中か, 高さ(4段で頭打ち), 上の目(6つのうち1つ), 沈む/湧く最中か, ほかの生き物か]。mask を渡すと、できる行動の印も同じ時に作る（行動ごとの手がかりを作るのに、できるかの判定を使うので）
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
const scratchMask = new Uint8Array(OUT); // mask を渡されなかった時の置き場

// ---- 行動ごとの手がかり ----
// 「その行動でサイコロを動かしたら、動かした先で同じ目がどれだけつながるか」を、行動ごとに5つの数にして x の後ろに並べる。
// 隠れ層を通らず、行動の点に直接足されるので、少ない学習でも「そろう手」が選びやすい。
// （topDie 一番上のサイコロ／idleTop 止まっているか／seen・stk は塊をたどる作業用の置き場）
const DX = [0, 1, 0, -1], DZ = [-1, 0, 1, 0];
const topDie = (x, z) => { if (!inBounds(x, z)) return null; const col = grid[z * N + x]; return col.length ? col[col.length - 1] : null; };
const idleTop = (d) => d && d.state === 'normal' && !d.anim;
const seen = new Uint8Array(4096), stk = new Int16Array(4096);
// (x,z) に上の目 top のサイコロがあるとして、同じ目で隣どうしにつながった数（skipI のマスは数えない）
// 返すのは塊の大きさ（盤面を書き換えずに調べるだけ）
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
// setFeat：動かしたサイコロの先でのつながり：[つながった割合（数÷目、1で消える）, 消えるか, 今からの増え方, 1, （歩く行動の）近づいた分]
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
// できる行動の印（mask）と、行動ごとの手がかり（x の後ろ）を作る。手がかり 5 つは setFeat・下の枝で次のように入れる：
//   [0] つながった割合（塊の大きさ÷目の数、1 以上で消える）  [1] 消えるなら 1  [2] いまからの増え方  [3] サイコロを動かす行動なら 1
//   [4] 歩く系の行動で、いちばん近いサイコロへ近づいた分（-1〜1）
// 打てるかどうかは、ゲーム本体と同じ decideAct（rules.js）で調べる
function senseActions(c, x, mask) {
  const own = topDie(c.x, c.z), now = { own, here: c.z * N + c.x, frac: fracAt(c.x, c.z, own), near: nearestDie(c.x, c.z, c.x, c.z) }; // いまの足元のサイコロと、そのつながり・近いサイコロまでの道のり
  for (let a = 0; a < OUT; a++) {
    const { mode } = ACTIONS[a];
    mask[a] = (mode === 'grab' || mode === 'place' ? senseHand(c, x, a) : senseMove(c, x, a, now)) ? 1 : 0;
  }
}
// 手の行動 a（持ち上げる・投げる・置く）の手がかり。できなければ false
function senseHand(c, x, a) {
  const { dir, mode } = ACTIONS[a];
  if (mode === 'place' || c.held) { // 持っているサイコロを置く・投げる
    const t = c.held && (mode === 'place' ? placeTarget(c, dir) : throwTarget(c, dir)); if (!t) return false;
    setFeat(x, a, c.held.top, t.x, t.z, -1, 0);
    return true;
  }
  const g = grabbable(c, dir); if (!g) return false;
  const o = IN + a * NF; x[o + 2] = -fracAt(g.x, g.z, g); x[o + 3] = 1;
  return true;
}
const WALKS = new Set(['walk', 'step', 'hop', 'jump', 'jump1', 'climb']); // 生き物だけが動く行動
// 動く行動 a の手がかり。できなければ false。now：いまの足元の様子（senseActions）
function senseMove(c, x, a, now) {
  const { dir, mode, dist } = ACTIONS[a], r = decideAct(c, dir, mode, dist);
  if (!r || r.kind === 'none' || r.kind === 'bump') return false;
  if (r.kind === 'roll' || r.kind === 'flip') { if (now.own) setFeat(x, a, rolledTop(now.own, dir, r.kind === 'roll' ? 1 : r.rolls), r.x, r.z, now.here, now.frac); }
  // サイコロに近づくか（いちばん近いサイコロまでの道のりが縮んだ分。足元のサイコロは数えない）
  else if (WALKS.has(r.kind)) x[IN + a * NF + 4] = Math.max(-1, Math.min(1, (now.near - nearestDie(r.x, r.z, c.x, c.z)) / 2));
  else if (r.kind === 'push') {
    const d = topDie(r.x, r.z); if (d) setFeat(x, a, d.top, r.x + DX[dir] * r.dist, r.z + DZ[dir] * r.dist, r.z * N + r.x, fracAt(r.x, r.z, d));
  }
  return true;
}

// ふつうのCPUの行動 { dir, mode, dist } に近い行動の番号（まねの学習の正解に使う）。対応が無ければ -1。push1（1マスだけ押す）は、サイコロごと1マス（flip 1）と同じ扱い
export function actionIndex(mv) {
  const j = mv.mode === 'normal' ? 0 : mv.mode === 'special' ? 1 : mv.mode === 'jump' ? (mv.dist === 1 ? 2 : 3)
    : mv.mode === 'flip' || mv.mode === 'push1' ? (mv.dist === 2 ? 5 : 4) : mv.mode === 'grab' ? 6 : mv.mode === 'place' ? 7 : -1;
  return j < 0 ? -1 : mv.dir * 8 + j;
}

// 印のついた行動だけで softmax（logit z → 確率 p）。temp が小さいほど、点の高い行動に偏る。印のない行動の確率は 0
export function softmax(z, mask, p = new Float32Array(OUT), temp = 1) {
  let mx = -Infinity; for (let k = 0; k < OUT; k++) if (mask[k] && z[k] > mx) mx = z[k];
  let s = 0;
  for (let k = 0; k < OUT; k++) { p[k] = mask[k] ? Math.exp((z[k] - mx) / temp) : 0; s += p[k]; }
  if (s > 0) for (let k = 0; k < OUT; k++) p[k] /= s;
  return p;
}

// ---- 使う重み（学習が差し替える）----
// brain：いま使っている重みと、学習・計測のための差し込み口（普段は全部 null）
//   record(c,x,mask,a)  選んだ行動を記録（方策勾配の学習用）   watch  ふつうのCPUが決めた行動を見る（まね）
//   teach(c,x,mask)  この局面で正解を聞く（DAgger）   pick(c,x,mask,a)  先読みが選んだ行動を記録（蒸留）   vrec  価値関数の学習用
//   probe(c)  先読みの直前に呼ぶ、計測用（scripts/nn-think.mjs が、実際の局面で先読みの時間を計る）
//   explore  softmax の温度（1＝学習用に幅広く試す、0.4＝遊ぶ・測る時）
export const brain = { net: null, record: null, watch: null, teach: null, pick: null, vrec: null, probe: null, explore: 0.4 }; // watch：ふつうのCPUの決めた行動を見ている（まねの学習用）
export const setBrain = (net) => { brain.net = net; };
export const nets = new Map(); // 名前を付けて保存した重み（id → Net）。CPU ごとに選べる
// 思考のたびに作らない作業用の置き場（観測・できる印・確率）
let bx = new Float32Array(XN), bm = new Uint8Array(OUT), bp = new Float32Array(OUT);

// 選んだ行動を、学習用に記録する（観測・印は使い回すので写しを渡す）
const note = (c, x, mask, a) => { if (brain.record) brain.record(c, Float32Array.from(x), Uint8Array.from(mask), a); };
// 先読み：depth 手先までで消える・つながる動きが見つかったら、そのうちで重みがいちばん好む行動（番号）。無ければ -1
function searchPick(c, depth, mask, p) {
  const pl = plan(c, depth); let pick = -1;
  if (pl) for (const [a, v] of pl.best) {
    if (v < pl.vmax - searchCfg.band) continue; // 一番よい手と同じ価値（band 以内。標準 0＝同点）の手だけを候補にし、重みの好みで選ぶ
    if (mask[a] && (pick < 0 || p[a] > p[pick])) pick = a;
  }
  return pick;
}
// 確率 p に従って行動を1つ引く（乱数 r を、できる行動の確率で順に引いていく）
function sample(mask, p, r) {
  let a = OUT - 1;
  for (let k = 0; k < OUT; k++) { if (!mask[k]) continue; a = k; r -= p[k]; if (r <= 0) break; }
  return a;
}
// c（CPU の生き物）の次の行動 { dir, mode, dist }（動けない・重みがない時は null）。学習中は brain.record があれば（観測・印・選んだ行動）を残す
export function nnThink(c, rng = rand) {
  const net = nets.get(c.ai?.nnw) || brain.net; // CPU ごとに選んだ重み（c.ai.nnw）があればそれ、無ければ標準の重み
  if (!net) return null;
  const x = observe(c, bx, bm), mask = bm;
  if (!mask.some((v) => v)) return null;
  if (brain.teach) brain.teach(c, x, mask); // 学習用：この局面でふつうのCPUならどうするかを聞く
  const p = softmax(net.forward(x).z, mask, bp, brain.explore);
  if (brain.vrec) brain.vrec(c); // 価値関数の学習用：この局面の特徴を記録する
  if (brain.probe) brain.probe(c);
  const depth = c.ai?.nnDepth === undefined ? 2 : c.ai.nnDepth | 0; // 決めていなければ 2 手先まで（幅 24 なら、以前の 4 手・幅 8 より速くて強い。3 手以上はさらに強いが、時間が増える）
  if (depth > 0) {
    const a = searchPick(c, depth, mask, p);
    if (a >= 0) { if (brain.pick) brain.pick(c, x, mask, a); note(c, x, mask, a); return ACTIONS[a]; }
    // 先読みで決まらなかった時（併用）：重みの代わりに、通常の CPU がこの席の強さ・性格の設定で考える（動かないと決めたら null のまま、次の思考まで待つ）。
    // 先読みなし（depth 0）では使わない（いつも通常の CPU と同じ動きになってしまう）
    if (c.ai?.nnMix) return cpuThink(c);
  }
  const a = sample(mask, p, rng());
  note(c, x, mask, a);
  return ACTIONS[a];
}

// ---- 学習（REINFORCE + Adam） ----

// 割引累積得点：1試合ぶんの記録（steps：{ x, mask, a, score }）から、行動ごとの「そのあとの得点の割引合計」を出す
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

// 学習器。方策勾配（REINFORCE）＋ Adam で、選んだ行動の確率を、結果のよかった（優位が高い）行動ほど上げる。
//   lr 学習率／beta 探索を保つためのエントロピーの重み（大きいほど確率が偏らない）／clip 優位の外れ値の切り詰め
//   raw = true の時は「正解の行動を当てる」まね学習（交差エントロピー）で、優位は使わない
// 優位 adv の平均とばらつき
function spread(samples) {
  const n = samples.length;
  let mean = 0; for (const s of samples) mean += s.adv; mean /= n;
  let varr = 0; for (const s of samples) varr += (s.adv - mean) ** 2;
  return [mean, Math.sqrt(varr / n) + 1e-6];
}
// 確率 pr のエントロピー（ばらけ具合。大きいほど、いろいろな行動を試す）
function entropy(pr) { let e = 0; for (let k = 0; k < OUT; k++) if (pr[k] > 1e-9) e -= pr[k] * Math.log(pr[k]); return e; }

export class Learner {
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
