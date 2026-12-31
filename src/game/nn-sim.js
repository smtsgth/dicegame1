// ニューラルネットCPUの先読み用シミュレーター。ゲームのルール（Act.purs の decide）を、積んだ列・持つ・投げる・置くまで含めて写したもの。
// 盤面は「列（サイコロの番号の配列）」のマス目。手を打つたびに新しい盤面を返し、元は書き換えない。
// 沈む動きはゲームと同じく時間で進む：そろって沈んだサイコロは sinkTime 秒で消える。手にはそれぞれ時間がかかるので（moveTimes）、
// 消えるまでの間に何手か打って、連鎖を繋ぐ読みができる
//
// ■ 盤面（状態 S）の中身
//   N・cx・cz   盤の一辺／自分（動く生き物）の位置
//   cols        マスごとの「下から順のサイコロ番号の並び」。長さ N×N、番号 = z*N + x
//   o / s / ch  サイコロ番号ごとの向き（ORIENT の番号）／沈み（0 普通・1 沈み中・2 消えた）／連鎖の数
//   r / sk      沈み中のサイコロが消えるまでの残り時間（番号ごと。秒）／沈み中のサイコロの番号の一覧
//   occ         ほかの生き物がいるマス（通れない）／held 持っているサイコロの番号（無ければ -1）
//   sunk・pts・maxChain  この先読みの中で沈めた数・得点（目×個数×連鎖倍率÷10）・最大の連鎖（盤面の良さに使う）
//   tm          手ごとの時間（moveTimes）
//   took・land  いま打っている手にかかる時間（次の手を考えるまで）／その手でサイコロが着くまでの時間
//   live        サイコロが乗ったことのある列の番号（盤面の評価で全マスを見ずに済ませる）
//   cfg         設定から写した数値（登れる高さ・積める段数・押せる数・投げられる距離）
// ■ 使い方：act(S, 方向, やり方) が新しい盤面を返す（S は書き換えない）。value(S, w) で良さを数にする。
// ■ ゲーム本体との一致は scripts/sim-diff.mjs で確かめられる（実際のゲームと同じ手を打って、位置・サイコロ・沈みを比べる）。
//   投げた後の上の面だけはゲームでもランダムなので、act の引数 top で出た目を指定する。
import { ACT_SPEED, DX, DZ, FLIP_TIME, JUMP_TIME, ROLL_TIME, SINK_TIME, SLIDE_TIME, WALK_TIME } from './constants.js';
export { DEEP_DEPTH, DEEP_W, DEFAULT_W } from '../data/nn-weights.js';
import { PLACE, SLIDE, THROW, WALK_UP } from '../data/moves.js';
import { settings } from './settings.js';

const UNIT = 1.05; // 一度に登れる高さの単位（Act.purs の climbUnit）

// サイコロの向きは 24 通り。上の目 t・奥の目 n（ほかに下 b・手前 s・右 e・左 w）の組で決まる。
// rollFaces(f, d)：向き f のサイコロを方向 d（0 奥・1 右・2 手前・3 左）へ1回転がした後の向き
function rollFaces(f, d) {
  return d === 0 ? { t: f.s, n: f.t, b: f.n, s: f.b, e: f.e, w: f.w } : d === 2 ? { t: f.n, s: f.t, b: f.s, n: f.b, e: f.e, w: f.w }
    : d === 1 ? { t: f.w, e: f.t, b: f.e, w: f.b, n: f.n, s: f.s } : { t: f.e, w: f.t, b: f.w, e: f.b, n: f.n, s: f.s };
}
const keyOf = (f) => f.t * 10 + f.n; // 上の目と奥の目から、向きを一意に表す数
// ORIENT：向きの一覧。最初の向き（上1・奥5）から転がしていって、24通りを幅優先で集める。向きは、ここの番号（0〜23）で持ち回る
export const ORIENT = [{ t: 1, b: 6, s: 2, n: 5, e: 3, w: 4 }];
const IDX = new Map([[keyOf(ORIENT[0]), 0]]); // 向き → 0〜23 の番号
for (let i = 0; i < ORIENT.length; i++) for (let d = 0; d < 4; d++) { const g = rollFaces(ORIENT[i], d); if (!IDX.has(keyOf(g))) { IDX.set(keyOf(g), ORIENT.length); ORIENT.push(g); } }
// ROLL[向き*4 + 方向]：転がした後の向き番号（毎回計算しなくて済むように表にしておく）
const ROLL = new Int8Array(ORIENT.length * 4);
ORIENT.forEach((f, i) => { for (let d = 0; d < 4; d++) ROLL[i * 4 + d] = IDX.get(keyOf(rollFaces(f, d))); });
// TOPO[上の目]：その目が上になる向きを1つ（投げた時に出た目を指定するのに使う。向きの残りは先では効かない）
export const TOPO = []; ORIENT.forEach((f, i) => { if (!TOPO[f.t]) TOPO[f.t] = i; });
// 上の目 t・奥の目 n から向き番号を引く（実際のサイコロから模擬の向きを作る時に使う）
export const orientId = (t, n) => IDX.get(t * 10 + n);
// 向き o を方向 d へ k 回転がした後の向き
const rollN = (o, d, k) => { for (let i = 0; i < k; i++) o = ROLL[o * 4 + d]; return o; };

// ---- 時間 ----
// ゲームは 1/30 秒ごとのコマで進むので、動きはコマ単位に切り上げる
const frames = (t) => Math.max(1, Math.ceil(t * 30 - 1e-6)) / 30;
// 手ごとの時間。生き物の動きの速さ（walkT・rollT・jumpT 秒）と考える時間 delay から作る。
// 自分が動く手は、動き終わってから考える時間のぶん待って次の手になる。place・fly・slide はサイコロが着くまでの時間
export function moveTimes({ walkT = WALK_TIME, rollT = ROLL_TIME, jumpT = JUMP_TIME, delay = 0 } = {}) {
  const a = (t) => frames(t) + delay; // 動きの時間に、考える時間を足したもの（コマの単位に直す）
  return {
    sink: settings.sinkTime ?? SINK_TIME,
    walk: a(walkT), climb: a(walkT * WALK_UP.climb), jump1: a(jumpT * WALK_UP.jump1), jump: a(jumpT), roll: a(rollT), flip: a(FLIP_TIME * (jumpT / JUMP_TIME)),
    hand: a(0), // 持つ・投げる・置く：自分はすぐ次の手を考えられる
    place: frames(PLACE.secs), fly: (k) => frames(THROW.secs + THROW.perSecs * k), slide: (k) => frames(SLIDE_TIME * SLIDE.start + (k * SLIDE.perCell) / ACT_SPEED),
  };
}

// 盤面を作る：N・生き物の位置・列（[[サイコロ番号…] …] マスごと）・サイコロごとの向き・沈み・連鎖・ほかの生き物のいるマス・持っているサイコロの番号（無ければ -1）
//   tm：手ごとの時間（moveTimes）／rem：サイコロごとの、沈み切るまでの残り時間（沈み中でなければ使わない。無指定は sinkTime）
export function makeSim(N, cx, cz, cols, o, s, ch, occ, held, { tm = moveTimes(), rem } = {}) {
  // 高さの設定を、内部の単位に直す
  const { climb, jump1H, pushMax, maxStack, throwMax, chainRate } = settings;
  const cfg = { climbH: climb * UNIT, jump1H: Math.max(jump1H * UNIT, climb * UNIT), pushMax, maxStack, throwMax, chainRate };
  const live = []; // 空でなくなったことのある列（盤面の評価で、全マスを見ずに済ませる）
  for (let k = 0; k < cols.length; k++) if (cols[k].length) live.push(k);
  const r = Array.from(o, (_, i) => (s[i] === 1 ? rem?.[i] ?? tm.sink : 0)), sk = [];
  for (let i = 0; i < s.length; i++) if (s[i] === 1) sk.push(i);
  return { N, cx, cz, cols, live, o: Array.from(o), s: Array.from(s), ch: Array.from(ch), r, sk, occ, held, sunk: 0, pts: 0, maxChain: 0, tm, took: 0, land: 0, cfg };
}

// ---- 盤面を読む小さな関数 ----
// h 高さ（積んだ数）／inB 盤の中か／free 盤の中で、ほかの生き物がいないか／topId いちばん上のサイコロ番号（無ければ -1）
// topV いちばん上の目／still 沈んでいない（動かせる）か／copy 手を打つ前の盤面の複製（列は差し替えで書き換えるので浅いコピーでよい）
// mark サイコロが乗った列を live に足す（live を共有している元の盤面を壊さないよう、足す時だけ新しい配列にする）
const h = (S, x, z) => S.cols[z * S.N + x].length;
const inB = (S, x, z) => x >= 0 && z >= 0 && x < S.N && z < S.N; // 盤の中か
const free = (S, x, z) => inB(S, x, z) && !S.occ[z * S.N + x]; // 入れるマスか（ほかの生き物がいない）
const topId = (S, x, z) => { const c = S.cols[z * S.N + x]; return c.length ? c[c.length - 1] : -1; }; // いちばん上のサイコロの番号（無ければ -1）
const topV = (S, i) => ORIENT[S.o[i]].t; // 上の目
const still = (S, i) => S.s[i] === 0; // 沈み始めていないか
const copy = (S) => ({ ...S, cols: S.cols.slice(), o: S.o.slice(), s: S.s.slice(), ch: S.ch.slice(), r: S.r.slice() }); // sk は足す・減らす時に作り直す
// サイコロ k を、沈んでいくサイコロの一覧 S.live に入れる（もう入っていれば何もしない）
const mark = (S, k) => { if (!S.live.includes(k)) S.live = [...S.live, k]; };

// group：座標 (x0,z0) から、同じ目 v で上下左右につながった塊（床の1段目にあるサイコロだけ。沈んでいるものも含む）
function group(S, v, x0, z0) {
  const N = S.N, seen = new Set([z0 * N + x0]), q = [[x0, z0]], out = [];
  while (q.length) {
    const [x, z] = q.pop(); out.push(topId(S, x, z));
    for (let d = 0; d < 4; d++) {
      const nx = x + DX[d], nz = z + DZ[d]; if (!inB(S, nx, nz) || seen.has(nz * N + nx)) continue;
      const t = topId(S, nx, nz); if (t < 0 || h(S, nx, nz) !== 1 || topV(S, t) !== v) continue; // 積んだサイコロは判定に加わらない
      seen.add(nz * N + nx); q.push([nx, nz]);
    }
  }
  return out;
}
// 沈める：list のサイコロを沈み中（s=1）にして、連鎖の数 chain を付ける。沈めた数と最大の連鎖を数える。
// isOne ＝ 1の目を沈める場合（周りの1の目はさらに巻き込まない）。area は沈んだ塊（その隣の1の目も一緒に沈めるため）
function sink(S, list, chain, isOne, area) {
  if (!list.length) return;
  for (const i of list) { S.s[i] = 1; S.ch[i] = chain; S.r[i] = S.tm.sink + S.land; } // 沈み始めは着いた時（land）。手の終わりに took だけ減る
  S.sk = S.sk.concat(list);
  S.sunk += list.length; if (chain > S.maxChain) S.maxChain = chain;
  S.pts += topV(S, list[0]) * list.length * (1 + (chain - 1) * S.cfg.chainRate) * (isOne ? 2 : 1); // 本当の得点（÷10）。目×個数×連鎖倍率
  if (isOne) return;
  // 隣の1の目（とそれに繋がる1の目）も一緒に沈む
  S.pos = new Map(); // サイコロ → マス。1の目を探す時だけ作る
  // どのサイコロがどのマスにあるか
  for (let k = 0; k < S.cols.length; k++) for (const id of S.cols[k]) S.pos.set(id, [k % S.N, (k / S.N) | 0]);
  const found = [], seen = new Set(), q = [];
  // 沈むものに触れている 1 の目を足す（低い段で、止まっているものだけ）
  const add = (x, z) => {
    const t = inB(S, x, z) && h(S, x, z) === 1 ? topId(S, x, z) : -1;
    if (t < 0 || S.s[t] !== 0 || topV(S, t) !== 1 || seen.has(t)) return;
    seen.add(t); found.push(t); q.push(t);
  };
  const addAround = (i) => { const [x, z] = S.pos.get(i); for (let d = 0; d < 4; d++) add(x + DX[d], z + DZ[d]); }; // サイコロ i の四方を調べる
  // 沈む組のまわりから始め、見つけた 1 の目のまわりも順に見る
  for (const i of area) addAround(i);
  while (q.length) addAround(q.pop());
  if (found.length) sink(S, found, chain, true, found);
}
// サイコロ i（列のいちばん上）が x,z に来た：そろったか確かめる。決まりは本体の判定と同じ：
//   ・沈むのは床の1段目だけ（積んだサイコロは何も起きない）
//   ・1の目：沈み中のサイコロの隣に来たら、それといっしょに沈む（連鎖を引き継ぐ）
//   ・それ以外：同じ目の隣があって、つながった塊が「目の数」以上になれば沈む（塊に沈み中のものがあれば、連鎖が1つ増える）
function checkMatch(S, i, x, z) {
  if (S.s[i] !== 0 || h(S, x, z) !== 1) return;
  const v = topV(S, i);
  const nbs = []; // 隣のマスの、一番上のサイコロ
  for (let d = 0; d < 4; d++) {
    const nx = x + DX[d], nz = z + DZ[d], t = inB(S, nx, nz) ? topId(S, nx, nz) : -1;
    if (t >= 0) nbs.push(t);
  }
  if (v === 1) { const sk = nbs.find((k) => S.s[k] === 1); if (sk !== undefined) sink(S, [i], Math.max(1, S.ch[sk]), true, [i]); return; }
  if (!nbs.some((k) => topV(S, k) === v)) return;
  // つながった組を、沈んでいる途中のもの（連鎖）と、まだのものに分ける
  const g = group(S, v, x, z), sinking = g.filter((k) => S.s[k] === 1), normals = g.filter((k) => S.s[k] === 0);
  if (sinking.length) { const chain = Math.max(...sinking.map((k) => S.ch[k])) + 1; for (const k of sinking) S.ch[k] = chain; sink(S, normals, chain, false, g); }
  else if (normals.length >= v) sink(S, normals, 1, false, g);
}
// 手の時間を決める：took ＝次の手を考えるまで、land ＝サイコロが着くまで（そろったかはここで確かめる）
const timing = (S, took, land = took) => { S.took = took; S.land = land; };
// t 秒後には沈み切っている、沈み中のサイコロを消す（列から抜いて s=2）
function expire(S, t) {
  if (!S.sk.some((i) => S.r[i] <= t + 1e-6)) return;
  const rest = [];
  for (const i of S.sk) {
    if (S.r[i] > t + 1e-6) { rest.push(i); continue; }
    S.s[i] = 2;
    for (let k = 0; k < S.cols.length; k++) { const c = S.cols[k]; const j = c.indexOf(i); if (j >= 0) { S.cols[k] = c.filter((v) => v !== i); break; } }
  }
  S.sk = rest;
}
// 手の最後の仕上げ：手にかかった時間だけ沈みが進み、沈み切ったサイコロは消える
function finish(S) {
  for (const i of S.sk) S.r[i] -= S.took;
  expire(S, 0);
  return S;
}

// 手を打つ：dir 0〜3、j 0〜7（歩く/転がす・降りる/押す・1マス跳ぶ・2マス跳ぶ・サイコロごと1マス・2マス・持つ・置く）。できなければ null
export const MV = [['normal', 2], ['special', 2], ['jump', 1], ['jump', 2], ['flip', 1], ['flip', 2], ['grab', 1], ['place', 1]]; // nn.js の行動の並びと同じ
// 自分だけが (x,z) へ動く手の結果。took はかかる時間。沈み中のサイコロが無ければ盤面は変わらないので、配列は写さずに使い回す
const moveTo = (S0, x, z, took) => { const S = S0.sk.length ? copy(S0) : { ...S0 }; S.cx = x; S.cz = z; timing(S, took); return finish(S); };
// サイコロ id を向き o で (x,z) の列の上に置いて、そろったか確かめる（着くまでに沈み切るサイコロは先に消す）
function put(S, id, x, z, o) { const k = z * S.N + x; S.o[id] = o; S.cols[k] = [...S.cols[k], id]; mark(S, k); expire(S, S.land); checkMatch(S, id, x, z); }
// (x,z) の列のいちばん上を取り上げて、その番号を返す
function lift(S, x, z) { const k = z * S.N + x, c = S.cols[k]; S.cols[k] = c.slice(0, -1); return c[c.length - 1]; }
// 打てるかは元の盤面 S0 で確かめ、打てると決まってから写しを作る（打てない手が多いので、その分速い）。
// それぞれの手は、ゲーム本体（Act.purs）と同じ条件で打てない時は null を返す
// サイコロを受け止められるか：積める高さで、いちばん上が沈んでいない（t：そのマスのいちばん上。無ければ -1）
const canStack = (S, x, z, t) => h(S, x, z) < S.cfg.maxStack && (t < 0 || still(S, t));
// 手の届く高さか：足元との高さの差が1段まで
const inReach = (S, x, z) => Math.abs(h(S, x, z) - h(S, S.cx, S.cz)) <= 1.01;

// 投げる：着いたサイコロの上の面はランダム。top（1〜6）で出た目を指定する（0なら向きそのまま）
function throwDie(S0, dir, top) {
  const { cx, cz } = S0, dx = DX[dir], dz = DZ[dir]; let best = 0; // 届く範囲で、いちばん遠い置ける所
  for (let k = 1; k <= S0.cfg.throwMax; k++) { const x = cx + dx * k, z = cz + dz * k; if (!inB(S0, x, z)) break; if (free(S0, x, z) && canStack(S0, x, z, topId(S0, x, z))) best = k; }
  if (!best) return null;
  const S = copy(S0); timing(S, S.tm.hand, S.tm.fly(best));
  put(S, S.held, cx + dx * best, cz + dz * best, top ? TOPO[top] : S.o[S.held]); S.held = -1;
  return finish(S);
}
// 持つ：隣の列のいちばん上を取り上げる
function pickUp(S0, dir) {
  const nx = S0.cx + DX[dir], nz = S0.cz + DZ[dir];
  if (!free(S0, nx, nz)) return null; const t = topId(S0, nx, nz);
  if (t < 0 || !still(S0, t) || !inReach(S0, nx, nz)) return null;
  // 写しを作ってから変える（元の盤面 S0 は、ほかの手でも使う）
  const S = copy(S0); S.held = lift(S, nx, nz); timing(S, S.tm.hand, 0);
  const below = topId(S, nx, nz);
  if (below >= 0) { // 下のサイコロが顔を出し、そろえば沈む。ただし得点はそのサイコロを最後に動かした生き物のものなので、数えない
    const { sunk, pts, maxChain } = S; checkMatch(S, below, nx, nz); Object.assign(S, { sunk, pts, maxChain });
  }
  return finish(S);
}
// 置く：持っているサイコロを隣に置く
function placeDie(S0, dir) {
  const nx = S0.cx + DX[dir], nz = S0.cz + DZ[dir];
  if (S0.held < 0 || !free(S0, nx, nz) || !canStack(S0, nx, nz, topId(S0, nx, nz)) || !inReach(S0, nx, nz)) return null;
  const S = copy(S0); timing(S, S.tm.hand, S.tm.place); put(S, S.held, nx, nz, S.o[S.held]); S.held = -1;
  return finish(S);
}
// サイコロごと跳ぶ：自分の足元のサイコロを転がしながら、dist マス先へ
function flip(S0, dir, dist) {
  if (S0.held >= 0) return null;
  const { cx, cz } = S0, own = topId(S0, cx, cz);
  if (own < 0) { // 床の上：隣が空なら歩くだけ、サイコロがあれば1マスだけ押す
    const nx = cx + DX[dir], nz = cz + DZ[dir]; if (!free(S0, nx, nz)) return null;
    return topId(S0, nx, nz) < 0 ? step(S0, dir, 'normal') : push(S0, dir, true);
  }
  if (!still(S0, own)) return null;
  const tx = cx + DX[dir] * dist, tz = cz + DZ[dir] * dist; if (!free(S0, tx, tz)) return null;
  // サイコロの上へ積むなら1回転、床へ下りるなら跳んだ距離ぶん回る
  const th = h(S0, tx, tz);
  if (th > 0 && !(th <= h(S0, cx, cz) && canStack(S0, tx, tz, topId(S0, tx, tz)))) return null;
  const S = copy(S0); timing(S, S.tm.flip); lift(S, cx, cz); put(S, own, tx, tz, rollN(S.o[own], dir, th > 0 ? 1 : dist)); S.cx = tx; S.cz = tz;
  return finish(S);
}
// 跳ぶ：サイコロは動かさず、1マス（高さ制限がゆるい）または2マス先へ。床の上の2マスは、ふつうに進むのと同じ
function jump(S0, dir, dist) {
  const { cx, cz, cfg, tm } = S0;
  if (dist === 2 && topId(S0, cx, cz) < 0) return step(S0, dir, 'normal');
  const x = cx + DX[dir] * dist, z = cz + DZ[dir] * dist;
  return !free(S0, x, z) || h(S0, x, z) - h(S0, cx, cz) > (dist === 1 ? cfg.jump1H : cfg.climbH) ? null : moveTo(S0, x, z, dist === 1 ? tm.jump1 : tm.jump);
}
// 手を打つ。戻り値は新しい盤面（打てなければ null）。top は投げる時だけ使う（1〜6 ＝ 着いたサイコロの上の目。0 なら向きはそのまま）
export function act(S0, dir, j, top = 0) {
  const [mode, dist] = MV[j];
  switch (mode) {
    case 'grab': return S0.held >= 0 ? throwDie(S0, dir, top) : pickUp(S0, dir);
    case 'place': return placeDie(S0, dir);
    case 'flip': return flip(S0, dir, dist);
    case 'jump': return jump(S0, dir, dist);
    case 'special': if (S0.held >= 0 && topId(S0, S0.cx, S0.cz) < 0) return null; // 持っている間は、床の上で押し飛ばせない
  }
  return step(S0, dir, mode);
}
// 歩く（mode='normal'）・降りる/押す（'special'）：隣へ1マス進む。
//   自分がサイコロに乗っている時：隣が同じ高さ以上なら乗り移る／低ければ足元のサイコロを転がして落とす。
//   床にいる時：隣が空なら歩く／サイコロがあれば（special なら）押す、（normal なら）登る
function step(S0, dir, mode) {
  const { cx, cz, cfg } = S0, nx = cx + DX[dir], nz = cz + DZ[dir];
  if (!free(S0, nx, nz)) return null;
  const own = topId(S0, cx, cz), sc = h(S0, cx, cz), there = topId(S0, nx, nz), hn = h(S0, nx, nz);
  const walk = () => moveTo(S0, nx, nz, hn > sc ? S0.tm.climb : S0.tm.walk); // 歩く（高い所へは登る時間）
  if (own >= 0) {
    if (mode === 'special') return there >= 0 && hn - sc > cfg.climbH ? null : walk();
    if (hn >= sc) return hn - sc > cfg.climbH ? null : walk(); // 隣が同じ高さ以上：乗り移る
    if (!still(S0, own) || (there >= 0 && !still(S0, there)) || hn >= cfg.maxStack) return there >= 0 ? walk() : null;
    // 転がす
    const S = copy(S0); timing(S, S.tm.roll); lift(S, cx, cz); put(S, own, nx, nz, ROLL[S.o[own] * 4 + dir]); S.cx = nx; S.cz = nz;
    return finish(S);
  }
  if (there < 0) return walk();
  if (mode === 'special') return push(S0, dir, false);
  return hn > cfg.climbH ? null : walk();
}
// 床の上から隣の列を押す：列をまるごと、何かに当たるまで（one なら1マス）滑らせる
// （one ＝ 1マスだけ滑らせる。flip を床の上で使った時）
function push(S0, dir, one) {
  const { cx, cz, cfg } = S0, dx = DX[dir], dz = DZ[dir], nx = cx + dx, nz = cz + dz;
  if (S0.held >= 0 || !free(S0, nx, nz)) return null;
  const col = S0.cols[nz * S0.N + nx]; if (!col.length || col.length > cfg.pushMax || col.some((i) => !still(S0, i))) return null;
  // 何かに当たる手前まで、何マス空いているか
  let far = 0; while (free(S0, nx + dx * (far + 1), nz + dz * (far + 1)) && !h(S0, nx + dx * (far + 1), nz + dz * (far + 1))) far++;
  if (!far) return null;
  const k = one ? 1 : far, tx = nx + dx * k, tz = nz + dz * k, S = copy(S0);
  S.cols[nz * S.N + nx] = []; S.cols[tz * S.N + tx] = col; mark(S, tz * S.N + tx); S.cx = nx; S.cz = nz;
  timing(S, S.tm.walk, S.tm.slide(k)); expire(S, S.land); // 自分は歩く時間、サイコロは滑り終わってから着く
  checkMatch(S, col[col.length - 1], tx, tz);
  return finish(S);
}

// 盤面の指紋：自分の位置・持っているサイコロの向き・サイコロの並び（向きと沈み）・ここまでの得が同じなら、同じ数になる。
// 先読みで、違う手順でたどり着いた同じ盤面をまとめるのに使う。マスを見る順番によらないよう、サイコロごとの値を足し合わせる
export function hashOf(S) {
  // 盤面を1つの数にまとめる（同じ盤面を2度調べないため）。a と b は混ぜ方の違う2つの数
  let a = Math.imul(S.cz * S.N + S.cx + 1, 0x9e3779b1) ^ Math.imul(S.held >= 0 ? S.o[S.held] + 1 : 0, 0x5bd1e995);
  let b = Math.imul(S.sunk * 64 + S.maxChain + 1, 0x85ebca6b) ^ Math.imul(Math.round(S.pts * 64) + 1, 0xc2b2ae35);
  for (let li = 0; li < S.live.length; li++) {
    const k = S.live[li], c = S.cols[k];
    for (let i = 0; i < c.length; i++) {
      const id = c[i], s = S.s[id];
      let m = Math.imul(((k * 16 + i) * 24 + S.o[id]) * 64 + (s === 1 ? 1 + (S.ch[id] & 31) : 0), 0x2c1b3c6d); m ^= m >>> 15; m = Math.imul(m, 0x297a2d39); m ^= m >>> 13;
      a = (a + m) | 0; b ^= Math.imul(m, 0x9e3779b1);
    }
  }
  return (a >>> 0) * 2097152 + ((b ^ (b >>> 16)) & 2097151); // 53 ビットまでの整数（32 ビット ＋ 21 ビット）
}

// ほかの生き物（S.rivals＝[{x, z, held}]）が、この盤面から 1 手で取れる分のうち、いちばん大きいもの（評価 value と同じ物差し）。
// 投げる手は出る目が決まらないので数えない
export function rivalGain(S, w) {
  const me = S.cz * S.N + S.cx; let best = 0;
  for (const r of S.rivals) {
    const occ = S.occ.slice(); occ[r.z * S.N + r.x] = 0; occ[me] = 1; // その生き物から見ると、自分のいたマスは空き、こちらのマスは通れない
    const T = { ...S, cx: r.x, cz: r.z, held: r.held, occ };
    for (let dir = 0; dir < 4; dir++) for (let j = 0; j < 8; j++) {
      if (j === 6 && r.held >= 0) continue;
      const X = act(T, dir, j); if (!X) continue;
      const g = w.sunk * (X.sunk - S.sunk) + w.pts * (X.pts - S.pts);
      if (g > best) best = g;
    }
  }
  return best;
}

// 盤面の良さ（数が大きいほどよい）。先読みで、どの盤面を残すかを決める物差し：
//   sunk  この先読みで沈めた数        chain  最大の連鎖
//   phi   同じ目の塊ごとの「塊の大きさ÷目の数」の合計（そろいかけの進み具合。上限 1）
//   pairs 塊ごとの「大きさ−1」の合計（塊の大きさの代わりになる細かい手がかり）
//   near  自分から一番近いサイコロまでの距離（近いほど少し得）      held  サイコロを持っていると少し得
//   pts   この先読みで沈めた本当の得点（目×個数×連鎖倍率。÷10。1 の目のおまけは 2 倍）
//   phi2  塊の進み具合の2乗の合計（そろいかけの塊を強く評価）   stack  積んだ列の数（多いと損）
//   d1    あと1つでそろう塊（目が2以上で、大きさが目−1）の数   nd1  そのうち一番近い塊までの距離（近いほど得）
//   heldfit  持っているサイコロを足すとそろう塊があるとき、その進み具合
//   link  沈み中のサイコロの隣にある同じ目の普通のサイコロの数（置くと連鎖がつながる）
//   （新しい項目は 0 なら使わない。係数は、ビームの幅 24・深さ 2・つよい相手で、NN 席の得点 − 0.5×CPU の平均得点が高くなるよう、
//    CEM で調整した（scripts/nn-tune.mjs。18 世代。世代ごとに乱数の種を変え、候補 16 個を 100 試合ずつ比べる）。
//    phi が負なのは phi2 と組で、小さなかけらを多く持つより、大きくそろいかけた塊を作る方を優先する形。
//    heldfit と link も負になったが、ほかの項目と組で働く値なので、符号や大きさを単独では読まない）
//   この調整は、沈みを時間で数える前の先読みで行った。時間で数えるようにした後も、この係数のまま強くなった（下の行は調整した時の比較）
//   調整に使っていない種の 1200 試合×2 組で再調整の前の係数と比べると、1位の割合は つよい・おに相手で約 5 ポイント上がり、
//   ふつう相手はほぼ同じ。ただし、ふつう相手では NN の得点が約 5% 下がる（CPU の得点も下がる）
// 係数は w（先読みの手数で DEFAULT_W か DEEP_W を使い分ける）。沈んでいるサイコロは、塊にも距離にも数えない。
// 作業用の置き場は使い回す（呼ぶ回数が多いので、毎回作ると遅い）：SEEN は調べ済みの印（STAMP と同じ値なら調べ済み。毎回配列を埋め直さずに済む）、QUE は塊をたどる時の積み木
let SEEN = new Int32Array(1024), QUE = new Int32Array(1024), STAMP = 0; // 盤が大きければ作り直す
// 塊を調べ始める（調べ済みの印を消す）
function startScan(S) {
  const n = S.N * S.N; if (n > SEEN.length) { SEEN = new Int32Array(n); QUE = new Int32Array(n); STAMP = 0; } // 印の番号 STAMP を進めるだけで、前の「見た」印を全部消したことになる
  STAMP++;
}
const scanned = (i) => SEEN[i] === STAMP; // 数え済みのマスか
let clusterNear = 99; // 直前の cluster の塊で、自分からいちばん近いサイコロまでの距離（足元は除く。無ければ 99）
// マス i から、同じ目 v で上下左右につながった、沈んでいないサイコロの塊の大きさ（積んだ列は、いちばん上の目で見る）
function cluster(S, i, v) {
  // つながった組の大きさと、そのうち自分にいちばん近いものまでの距離
  const N = S.N, seen = SEEN, q = QUE; let size = 0, qn = 0, near = 99;
  // q これから見るマスの列、seen 見た印（毎回消さずに済むよう、今回の番号 STAMP を書く）
  q[qn++] = i; seen[i] = STAMP;
  while (qn) {
    const j = q[--qn]; size++; const jx = j % N, jz = (j - jx) / N;
    const dj = Math.abs(jx - S.cx) + Math.abs(jz - S.cz); if (dj && dj < near) near = dj;
    for (let d = 0; d < 4; d++) {
      const nx = jx + DX[d], nz = jz + DZ[d]; if (!inB(S, nx, nz)) continue;
      const k = nz * N + nx; if (seen[k] === STAMP) continue;
      // となりの、いちばん上のサイコロが同じ目で、沈んでいなければ仲間に入れる
      const u = topId(S, nx, nz); if (u < 0 || S.s[u] !== 0 || topV(S, u) !== v) continue;
      seen[k] = STAMP; q[qn++] = k;
    }
  }
  clusterNear = near;
  return size;
}
// 沈み中のサイコロの隣にある、同じ目の普通のサイコロの数（置くだけで連鎖がつながる）
function countLinks(S) {
  // 沈んでいるサイコロの隣にある、同じ目の数（連鎖につなげられる所）
  const N = S.N; let link = 0;
  for (let li = 0; li < S.live.length; li++) {
    const i = S.live[li], c = S.cols[i], t = c.length ? c[c.length - 1] : -1; if (t < 0 || S.s[t] !== 1) continue;
    const x = i % N, z = (i / N) | 0, v = topV(S, t);
    for (let d = 0; d < 4; d++) {
      const nx = x + DX[d], nz = z + DZ[d]; if (!inB(S, nx, nz)) continue;
      const u = topId(S, nx, nz); if (u >= 0 && S.s[u] === 0 && topV(S, u) === v) link++;
    }
  }
  return link;
}
const term = (k, x) => (k ? k * x : 0); // 係数 k が無い・0 の項目は使わない
// 盤面 S の良さを、係数 w（data/nn-weights.js）で点数にする。先読みの中で最も多く呼ばれるので、速さを優先して1つにまとめてある
export function value(S, w) {
  startScan(S);
  // 盤面の良さの部品：phi そろい具合、phi2 その二乗、near 近さ、pairs 隣り合う数、d1・nd1 あと1個の組とその近さ、heldfit 持っている目が合うか、stack 積み
  const N = S.N, heldV = S.held >= 0 ? topV(S, S.held) : 0;
  let phi = 0, phi2 = 0, near = 99, pairs = 0, d1 = 0, nd1 = 99, heldfit = 0, stack = 0;
  for (let li = 0; li < S.live.length; li++) {
    const i = S.live[li], col = S.cols[i]; if (col.length > 1) stack++;
    const t = col.length ? col[col.length - 1] : -1; if (t < 0 || S.s[t] !== 0) continue;
    const dd = Math.abs(i % N - S.cx) + Math.abs(((i / N) | 0) - S.cz); if (dd && dd < near) near = dd;
    if (scanned(i)) continue;
    const v = topV(S, t), size = cluster(S, i, v); pairs += size - 1;
    const fr = Math.min(size, v) / v; phi += fr; phi2 += fr * fr;
    if (v >= 2 && size === v - 1) { d1++; if (clusterNear < nd1) nd1 = clusterNear; } // あと1つでそろう塊
    if (v === heldV) { const f = size + 1 >= v ? 1 : (size + 1) / v; if (f > heldfit) heldfit = f; } // 持っているサイコロを足すとそろう塊
  }
  return w.sunk * S.sunk + w.chain * S.maxChain + w.phi * phi + w.pairs * pairs - w.near * (near === 99 ? 0 : near) + (S.held >= 0 ? w.held : 0)
    + term(w.pts, S.pts) + term(w.phi2, phi2) + term(w.d1, d1) - (nd1 < 99 ? term(w.nd1, nd1) : 0)
    + term(w.heldfit, heldfit) + (w.link ? w.link * countLinks(S) : 0) - term(w.stack, stack);
}
