// 【テスト用の見本】もとの JavaScript 版（src/puzzle-sim.js。コミット 518da37 までゲームの外で使っていた）。PureScript 版（purs/src/PuzzleSim.purs）が同じ動きかを
// purs/test/compare.mjs が比べるためだけに残している。お題の生成・確かめは PureScript 版（scripts/puzzle-sim.mjs）を使う

// お題解き用の小さなルールシミュレーター（three.js を使わない）
// ゲーム本体（main.js の act / checkMatch）と同じ動きを、お題の条件（沈み始めたサイコロは、次にサイコロを動かす手のあいだだけ残り
// （チェインを繋げられる）、その手が終わると最後まで沈んで消える・湧かない・歩いて登れる1段・1マスジャンプ2段・押せる1段）で再現する。サイコロの上へのサイコロごとジャンプ（積む）は使わない。
// お題の生成（scripts/gen-puzzles.mjs）で最短手順を探すのに使う。

export const DIRS = [[0, -1], [1, 0], [0, 1], [-1, 0]];

function rollFaces(f, dir) {
  switch (dir) {
    case 0: return { t: f.s, n: f.t, b: f.n, s: f.b, e: f.e, w: f.w };
    case 2: return { t: f.n, s: f.t, b: f.s, n: f.b, e: f.e, w: f.w };
    case 1: return { t: f.w, e: f.t, b: f.e, w: f.b, n: f.n, s: f.s };
    default: return { t: f.e, w: f.t, b: f.w, e: f.b, n: f.n, s: f.s };
  }
}

// 24通りの向き。上の目と奥（↑）の目で決まる。ORIENT[i] = {t,n,e,s,w,b}
export const ORIENT = [];
const keyOf = (f) => `${f.t}${f.n}`;
const ORIENT_IDX = new Map();
{
  const base = { t: 1, b: 6, s: 2, n: 5, e: 3, w: 4 }; // main.js の FACES と同じ並び
  const queue = [base]; ORIENT_IDX.set(keyOf(base), 0); ORIENT.push(base);
  while (queue.length) {
    const f = queue.shift();
    for (let d = 0; d < 4; d++) {
      const g = rollFaces(f, d);
      if (!ORIENT_IDX.has(keyOf(g))) { ORIENT_IDX.set(keyOf(g), ORIENT.length); ORIENT.push(g); queue.push(g); }
    }
  }
}
export const orientOf = (t, n) => ORIENT_IDX.get(`${t}${n}`);
const ROLL = ORIENT.map((f) => [0, 1, 2, 3].map((d) => ORIENT_IDX.get(keyOf(rollFaces(f, d)))));
const TOP = ORIENT.map((f) => f.t);

// 盤面：N, cx, cz, cell[N*N] = サイコロ番号+1（0 = 空き）, dx/dz/o/s(0=ふつう 1=沈んでいる 2=消えた)/ch：サイコロごと
export function makeState(N, start, dice) {
  const n = dice.length;
  const S = { N, cx: start[0], cz: start[1], cell: new Int8Array(N * N), x: new Int8Array(n), z: new Int8Array(n), o: new Int8Array(n), s: new Int8Array(n), ch: new Int8Array(n), sunk: 0, maxChain: 0, ones: 0, moved: false };
  dice.forEach(([x, z, o], i) => { S.cell[z * N + x] = i + 1; S.x[i] = x; S.z[i] = z; S.o[i] = o; });
  return S;
}
function clone(S) {
  return { N: S.N, cx: S.cx, cz: S.cz, cell: S.cell.slice(), x: S.x.slice(), z: S.z.slice(), o: S.o.slice(), s: S.s.slice(), ch: S.ch.slice(), sunk: S.sunk, maxChain: S.maxChain, ones: S.ones, moved: false };
}
const inB = (S, x, z) => x >= 0 && z >= 0 && x < S.N && z < S.N;
const dieAt = (S, x, z) => (inB(S, x, z) ? S.cell[z * S.N + x] - 1 : -1);
function moveDie(S, i, x, z) { S.cell[S.z[i] * S.N + S.x[i]] = 0; S.x[i] = x; S.z[i] = z; S.cell[z * S.N + x] = i + 1; S.moved = true; }
function neighbors(S, i) {
  const out = [];
  for (const [dx, dz] of DIRS) { const n = dieAt(S, S.x[i] + dx, S.z[i] + dz); if (n >= 0) out.push(n); }
  return out;
}
function sink(S, list, chain, isOne, area) {
  if (!list.length) return;
  for (const i of list) { S.s[i] = 1; S.ch[i] = chain; }
  S.sunk += list.length; if (chain > S.maxChain) S.maxChain = chain;
  if (isOne) S.ones += list.length;
  else {
    const ones = new Set(), stack = [];
    const add = (n) => { if (S.s[n] === 0 && TOP[S.o[n]] === 1 && !ones.has(n)) { ones.add(n); stack.push(n); } };
    for (const d of area) for (const n of neighbors(S, d)) add(n);
    while (stack.length) for (const n of neighbors(S, stack.pop())) add(n);
    if (ones.size) sink(S, [...ones], chain, true, [...ones]);
  }
}
function checkMatch(S, i) {
  if (S.s[i] !== 0) return;
  const v = TOP[S.o[i]];
  if (v === 1) {
    const sk = neighbors(S, i).find((n) => S.s[n] === 1);
    if (sk !== undefined) sink(S, [i], Math.max(1, S.ch[sk]), true, [i]);
    return;
  }
  const seen = new Set([i]), stack = [i];
  while (stack.length) {
    const c = stack.pop();
    for (const n of neighbors(S, c)) if (!seen.has(n) && TOP[S.o[n]] === v) { seen.add(n); stack.push(n); }
  }
  const group = [...seen];
  const sinking = group.filter((g) => S.s[g] === 1), normals = group.filter((g) => S.s[g] === 0);
  if (sinking.length) {
    let chain = 0; for (const g of sinking) chain = Math.max(chain, S.ch[g]); chain++;
    for (const g of sinking) S.ch[g] = chain;
    sink(S, normals, chain, false, group);
  } else if (normals.length >= v) sink(S, normals, 1, false, group);
}

// 操作。mode: normal | special(Shift) | jump(dist 1/2) | flip(dist 1/2)。成功したら新しい盤面（moved = サイコロが動いた）、だめなら null
// サイコロが動いた手が終わったら、その手より前から沈んでいたサイコロは消える
export function act(S0, dir, mode = 'normal', dist = 2) {
  const T = act0(S0, dir, mode, dist);
  if (T && T.moved) {
    for (let i = 0; i < S0.s.length; i++) if (S0.s[i] === 1) {
      T.s[i] = 2;
      const k = T.z[i] * T.N + T.x[i];
      if (T.cell[k] === i + 1) T.cell[k] = 0;
    }
  }
  return T;
}
function act0(S0, dir, mode, dist) {
  const [dx, dz] = DIRS[dir];
  const here = dieAt(S0, S0.cx, S0.cz);
  if (mode === 'flip') {
    if (here < 0) return push(S0, dir, 1);
    if (S0.s[here] !== 0) return null;
    const tx = S0.cx + dx * dist, tz = S0.cz + dz * dist;
    if (!inB(S0, tx, tz) || dieAt(S0, tx, tz) >= 0) return null;
    const S = clone(S0);
    let o = S.o[here]; for (let k = 0; k < dist; k++) o = ROLL[o][dir];
    S.o[here] = o; moveDie(S, here, tx, tz); S.cx = tx; S.cz = tz;
    checkMatch(S, here);
    return S;
  }
  if (mode === 'jump') {
    if (dist === 1) {
      const jx = S0.cx + dx, jz = S0.cz + dz;
      if (!inB(S0, jx, jz)) return null;
      const S = clone(S0); S.cx = jx; S.cz = jz; return S;
    }
    if (here < 0) return act(S0, dir, 'normal');
    const jx = S0.cx + dx * 2, jz = S0.cz + dz * 2;
    if (!inB(S0, jx, jz)) return null;
    const S = clone(S0); S.cx = jx; S.cz = jz; return S;
  }
  const nx = S0.cx + dx, nz = S0.cz + dz;
  if (!inB(S0, nx, nz)) return null;
  const there = dieAt(S0, nx, nz);
  if (here >= 0) {
    if (mode === 'special' || there >= 0) { const S = clone(S0); S.cx = nx; S.cz = nz; return S; } // 飛び降りる / 隣のサイコロへ乗り移る
    if (S0.s[here] === 0) { const S = clone(S0); S.o[here] = ROLL[S.o[here]][dir]; moveDie(S, here, nx, nz); S.cx = nx; S.cz = nz; checkMatch(S, here); return S; }
    return null;
  }
  if (there < 0) { const S = clone(S0); S.cx = nx; S.cz = nz; return S; }
  if (mode === 'special') return push(S0, dir, 0);
  const S = clone(S0); S.cx = nx; S.cz = nz; return S; // 登る
}
// 床の上から隣のサイコロを押す。one=1 なら1マスだけ、0 なら何かに当たるまで
function push(S0, dir, one) {
  const [dx, dz] = DIRS[dir];
  const nx = S0.cx + dx, nz = S0.cz + dz;
  const d = dieAt(S0, nx, nz);
  if (d < 0 || S0.s[d] !== 0) return null;
  let dist = 0;
  while (true) {
    const bx = nx + dx * (dist + 1), bz = nz + dz * (dist + 1);
    if (!inB(S0, bx, bz) || dieAt(S0, bx, bz) >= 0) break;
    dist++;
  }
  if (dist === 0) return null;
  if (one) dist = 1;
  const S = clone(S0);
  moveDie(S, d, nx + dx * dist, nz + dz * dist);
  S.cx = nx; S.cz = nz;
  checkMatch(S, d);
  return S;
}

export const MOVESETS = {
  basic: [['normal', 2]],
  hop: [['normal', 2], ['special', 2]],
  jump: [['normal', 2], ['special', 2], ['jump', 2], ['jump', 1]],
  all: [['normal', 2], ['special', 2], ['jump', 2], ['jump', 1], ['flip', 2], ['flip', 1]],
};
// サイコロの並びだけのキー（生き物の位置は含まない）
export function diceKey(S) {
  let k = '';
  for (let i = 0; i < S.cell.length; i++) { const d = S.cell[i] - 1; k += d < 0 ? '.' : String.fromCharCode(65 + S.o[d] + S.s[d] * 24) + (S.s[d] ? S.ch[d] : ''); }
  return k;
}
export const allSunk = (S) => S.s.every((v) => v !== 0);
