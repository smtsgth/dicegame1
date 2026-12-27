// ニューラルネットワークの入力：まわりの盤面と行動ごとの手がかりを数にする（observe）、行動の番号。全体の説明は nn.js
import { DX, DZ } from './constants.js';
import { N, grid, inBounds, creatureAt, dice } from './board.js';
import { F, IN, NF, OUT, R, W, XN } from './nn-net.js';
import { faces } from './orient.js';
import { decideAct, grabbable, placeTarget, throwTarget } from './rules.js';

// 方向ごとの8行動：歩く/転がす・降りる/押す・1マス跳ぶ・2マス跳ぶ・サイコロごと1マス・2マス跳ぶ・持つ(持っていれば投げる)・置く
export const ACTIONS = [0, 1, 2, 3].flatMap((dir) => [
  { dir, mode: 'normal', dist: 2 }, { dir, mode: 'special', dist: 2 }, { dir, mode: 'jump', dist: 1 }, { dir, mode: 'jump', dist: 2 },
  { dir, mode: 'flip', dist: 1 }, { dir, mode: 'flip', dist: 2 }, { dir, mode: 'grab', dist: 1 }, { dir, mode: 'place', dist: 1 }]);

// 自分のまわりを数にする（x の中身：マスごとの F 個 × 49マス → 足元の高さ・盤の埋まり具合・持っているサイコロ → 行動ごとの手がかり）。
//   マスごとの F 個は [盤の中か, 高さ(4段で頭打ち), 上の目(6つのうち1つ), 沈む/湧く最中か, ほかの生き物か]。mask を渡すと、できる行動の印も同じ時に作る（行動ごとの手がかりを作るのに、できるかの判定を使うので）
export function observe(c, x = new Float32Array(XN), mask = scratchMask) {
  x.fill(0);
  let k = 0;
  // 自分のまわり (2R+1)×(2R+1) マスを、1マス F 個の数で表す
  for (let dz = -R; dz <= R; dz++) for (let dx = -R; dx <= R; dx++, k += F) {
    const cx = c.x + dx, cz = c.z + dz;
    if (!inBounds(cx, cz)) continue;
    readCell(x, k, grid[cz * N + cx]);
    if ((dx || dz) && creatureAt(cx, cz, c)) x[k + 9] = 1;
  }
  // まわりの後に、足元の高さ・盤の埋まり具合・持っているサイコロの目
  k = W * W * F;
  x[k] = height01(grid[c.z * N + c.x]);
  let filled = 0; for (let i = 0; i < grid.length; i++) if (grid[i].length) filled++;
  x[k + 1] = filled / grid.length;
  if (c.held) { x[k + 2] = 1; markTop(x, k + 2, c.held.top); }
  senseActions(c, x, mask);
  return x;
}
const height01 = (col) => Math.min(col.length, 4) / 3; // 列の高さ（4段で頭打ち）
const markTop = (x, k, top) => { if (top >= 1 && top <= 6) x[k + top] = 1; }; // 上の目の所に印（x[k+1]〜x[k+6]）
// マス1つ分（列 col）を x の k 番目から書く。k：盤の中か／k+1：高さ／k+2〜7：いちばん上の目／k+8：沈み・湧きの途中／（k+9：ほかの生き物は observe で）
function readCell(x, k, col) {
  x[k] = 1; x[k + 1] = height01(col);
  if (!col.length) return;
  const d = col[col.length - 1];
  markTop(x, k + 1, d.top);
  if (d.state === 'sinking' || d.state === 'rising') x[k + 8] = 1;
}
const scratchMask = new Uint8Array(OUT); // mask を渡されなかった時の置き場

// ---- 行動ごとの手がかり ----
// 「その行動でサイコロを動かしたら、動かした先で同じ目がどれだけつながるか」を、行動ごとに5つの数にして x の後ろに並べる。
// 隠れ層を通らず、行動の点に直接足されるので、少ない学習でも「そろう手」が選びやすい。
// （topDie 一番上のサイコロ／idleTop 止まっているか／seen・stk は塊をたどる作業用の置き場）
const topDie = (x, z) => { if (!inBounds(x, z)) return null; const col = grid[z * N + x]; return col.length ? col[col.length - 1] : null; };
const idleTop = (d) => d && d.state === 'normal' && !d.anim; // 止まっているサイコロか
const seen = new Uint8Array(4096), stk = new Int16Array(4096); // 塊をたどるときの「見た」印・これから見るマス
// (x,z) に上の目 top のサイコロがあるとして、同じ目で隣どうしにつながった数（skipI のマスは数えない）
// 返すのは塊の大きさ（盤面を書き換えずに調べるだけ）
function groupSize(x, z, top, skipI) {
  const n = N * N; if (seen.length < n) return 1;
  seen.fill(0, 0, n);
  // skipI は、これから動かすサイコロの元のマス（もう無いものとして数える）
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
  // 転がした後の面を、向きごとの入れ替えで求める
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
  // 行った先で、目の数に対して何割そろうか
  const frac = Math.min(groupSize(dx, dz, top, from), top) / top, o = IN + a * NF;
  x[o] = frac; x[o + 1] = frac >= 1 ? 1 : 0; x[o + 2] = frac - before; x[o + 3] = 1;
}
const fracAt = (x, z, d) => (idleTop(d) ? Math.min(groupSize(x, z, d.top, -1), d.top) / d.top : 0); // そのサイコロが、今の場所で何割そろっているか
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
  // 持ち上げる：元の場所のそろい具合を失うぶんは、引いて表す
  const g = grabbable(c, dir); if (!g) return false;
  const o = IN + a * NF; x[o + 2] = -fracAt(g.x, g.z, g); x[o + 3] = 1;
  return true;
}
const WALKS = new Set(['walk', 'step', 'hop', 'jump', 'jump1', 'climb']); // 生き物だけが動く行動
// 動く行動 a の手がかり。できなければ false。now：いまの足元の様子（senseActions）
function senseMove(c, x, a, now) {
  // 実際のルール（decideAct）に聞いて、できる手かと行き先を知る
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
