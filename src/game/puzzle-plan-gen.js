// お題の自動作成（条件つき）：手数・連鎖数・連鎖の本数を決めて、その通りに解ける問題を組み立てる。
// 手数が多い（最大30手）と幅優先探索（puzzle-solve.js）では調べきれないので、先に答えの手順を決め、それに合うサイコロを1つずつ足していく。
//
// ■ 作り方の流れ（generatePlanned）
//   1. makePlan：何本の連鎖を、それぞれ何連鎖させるか・消す前の下準備を何手入れるかを決める
//   2. startBlock（消し始め）／extendBlock（続きの連鎖）：動かした後の置き場所から逆向きにたどって、始めの置き場所と向きを決める
//   3. replay：サイコロを足すたびに答えを最初から打ち直し、思ったとおりに消えるか確かめる。だめなら別の案、続けてだめなら少し戻る
//   4. pathOf：歩く道も含めた答えの文字にする
// 用語：1本 = 消え始めてから、続きが途切れるまで（1回で終わっても1本）
import { makeState, actAt, allSunk, MOVESETS, ORIENT, orientOf } from './puzzle-sim.js';
import { BY_TOP, alreadyMatched, boardText, generateOne } from './puzzle-gen.js';
import { pick, ri, rnd, shuffle } from './puzzle-rand.js';
import { DIRS } from './constants.js';
import { pathOf, solve } from './puzzle-solve.js';
import { parseDice } from './puzzle-data.js';

// 条件 { m 手数, c 連鎖数, k 本数 }（0 は無効）に最低いる手数。1手で進むのは「1本始める」か「1つ繋げる」のどちらかだけ
export const planMin = ({ c, k }) => Math.max(1, c) + Math.max(1, k) - 1;
export const hasPlan = (o) => !!o && (o.m > 0 || o.c > 0 || o.k > 0); // 条件が1つでも付いているか

// 向き o を方向 d へ1回転がした後の向き（TURN[o][d]）
const TURN = ORIENT.map((f) => [orientOf(f.s, f.t), orientOf(f.w, f.n), orientOf(f.n, f.b), orientOf(f.e, f.n)]);

// 連鎖の割り振り：[{ len 連鎖数, prep 下準備の手数 }…]。余った手は、新しい連鎖・連鎖の続き・下準備に散らす
function makePlan({ m, c, k }, lv) {
  const list = Array.from({ length: Math.max(1, k) }, (_, i) => ({ len: i === 0 && c ? c : 1, prep: 0 }));
  let rest = m ? m - planMin({ c, k }) : ri(0, Math.floor(lv / 3));
  for (; rest > 0; rest--) {
    const longer = list.filter((p, i) => (c ? i > 0 && p.len < c : p.len < 6)); // 連鎖数を決めた時は、それより長い連鎖は作らない
    const r = rnd() * (3 + lv * 0.15);
    if (!k && r < 1) list.push({ len: 1, prep: 0 });
    else if (longer.length && r < 2.5) pick(longer).len++;
    else pick(list).prep++;
  }
  // 連鎖が多いほど、少ない数で消える目にする（盤面に入りきらなくなるため）
  const vmax = Math.max(2, Math.min(lv <= 2 ? 3 : lv <= 4 ? 4 : lv <= 7 ? 5 : 6, Math.floor(24 / list.length)));
  for (const p of list) p.v = Math.min(6, Math.max(ri(2, vmax), Math.ceil(p.prep / 3)));
  return shuffle(list);
}

// 動かし方：1手前の置き場所・向きと、打つ手 [生き物の x, z, 方向, やり方, 距離]
const KINDS = {
  roll: (x, z, o, d) => { const [dx, dz] = DIRS[d]; return { x: x - dx, z: z - dz, o: TURN[o][(d + 2) % 4], act: [x - dx, z - dz, d, 'normal', 2] }; },
  flip: (x, z, o, d) => { const [dx, dz] = DIRS[d], b = (d + 2) % 4; return { x: x - dx * 2, z: z - dz * 2, o: TURN[TURN[o][b]][b], act: [x - dx * 2, z - dz * 2, d, 'flip', 2] }; },
  push: (x, z, o, d) => { const [dx, dz] = DIRS[d]; return { x: x - dx, z: z - dz, o, act: [x - dx * 2, z - dz * 2, d, 'flip', 1] }; },
  slide: (x, z, o, d) => { const [dx, dz] = DIRS[d], n = ri(1, 3); return { x: x - dx * n, z: z - dz * n, o, act: [x - dx * (n + 1), z - dz * (n + 1), d, 'special', 2] }; },
};
const kindsOf = (moves) => (moves === 'all' ? ['roll', 'roll', 'flip', 'push', 'slide'] : ['roll', 'roll', 'slide']); // 使ってよい動きの種類（同じものを2つ書くと、出やすくなる）

// 組み立て中の問題 W：{ N, dice 始めの並び, acts 手の一覧, kinds, used 一度でもサイコロが来たマス, S 最後まで打った盤面 }
const inside = (W, x, z) => x >= 0 && z >= 0 && x < W.N && z < W.N;
const fresh = (W, x, z) => inside(W, x, z) && !W.used.has(z * W.N + x);     // 始めから置いてよいマス
const open = (W, x, z) => inside(W, x, z) && W.S.cell[z * W.N + x] === 0;   // いま空いているマス

// (x,z) に向き o で着くサイコロを、steps 手ぶん逆にたどる。始めの置き場所が使えなければ null
function traceBack(W, x, z, o, steps) {
  const acts = [];
  for (let i = 0; i < steps; i++) {
    const p = KINDS[pick(W.kinds)](x, z, o, ri(0, 3));
    if (!inside(W, p.x, p.z) || !inside(W, p.act[0], p.act[1])) return null;
    acts.unshift({ a: p.act, x, z, sunk: 0, chain: 0 });
    ({ x, z, o } = p);
  }
  return fresh(W, x, z) ? { die: [x, z, o], acts } : null;
}
// 続きの連鎖：いま沈んでいるサイコロの隣へ、同じ目を上にして1つ動かす。ときどき、隣に同じ目をもう1つ置いておく
function extendBlock(W, v, extra) {
  // 沈んでいる組の隣のマス (x, z) に、同じ目のサイコロを合流させる
  const S = W.S, from = pick(S.s.flatMap((s, i) => (s === 1 && ORIENT[S.o[i]].t === v ? [i] : [])));
  const [dx, dz] = pick(DIRS), x = S.x[from] + dx, z = S.z[from] + dz;
  if (!open(W, x, z)) return null;
  const mover = traceBack(W, x, z, pick(BY_TOP[v]), 1); if (!mover) return null;
  const dice = [mover.die];
  if (rnd() < extra) { const [ex, ez] = pick(DIRS); if (fresh(W, x + ex, z + ez)) dice.push([x + ex, z + ez, pick(BY_TOP[v])]); }
  return { dice, acts: mover.acts.map((s) => ({ ...s, die: 0, sunk: dice.length, chain: W.chain + 1 })) };
}
// 消し始め：目 v のサイコロ v 個のかたまりを作る。最後の1つは動かして着ける。下準備 prep 手は、それぞれのサイコロを運ぶ手に割り振る
function startBlock(W, v, prep) {
  const cells = [[ri(0, W.N - 1), ri(0, W.N - 1)]];
  for (let t = 0; cells.length < v && t < 30; t++) {
    const [cx, cz] = pick(cells), [dx, dz] = pick(DIRS), x = cx + dx, z = cz + dz;
    if (open(W, x, z) && !cells.some(([a, b]) => a === x && b === z)) cells.push([x, z]);
  }
  if (cells.length < v || !open(W, ...cells[0])) return null;
  const steps = cells.map((_, i) => (i === v - 1 ? 1 : 0));
  for (let i = 0; i < prep; i++) { const low = Math.min(...steps); steps[pick(steps.flatMap((n, j) => (n <= low + 1 ? [j] : [])))]++; }
  const traced = cells.map(([x, z], i) => traceBack(W, x, z, pick(BY_TOP[v]), steps[i]));
  if (traced.some((t) => !t)) return null;
  // 手の順：サイコロごとの順は守って混ぜ、着けて消す手だけ最後にする
  const queues = traced.map((t, i) => t.acts.map((s) => ({ ...s, die: i }))), last = queues[v - 1].pop(), acts = [];
  for (let live = queues.filter((q) => q.length); live.length; live = queues.filter((q) => q.length)) acts.push(pick(live).shift());
  return { dice: traced.map((t) => t.die), acts: [...acts, { ...last, sunk: v, chain: 1 }] };
}
// 答えを最初から打つ。どの手も、決めたサイコロが決めた所へ動き、決めた数だけ決めた連鎖で消えれば、終わりの盤面を返す
function replay(N, dice, acts) {
  let S = makeState(N, [0, 0], dice);
  for (const { a, die, x, z, sunk, chain } of acts) {
    const T = actAt(S, a[0], a[1], a[2], a[3], a[4]);
    if (!T || !T.moved || T.x[die] !== x || T.z[die] !== z || T.sunk - S.sunk !== sunk) return null;
    if (sunk && T.ch[die] !== chain) return null;
    S = T;
  }
  return S;
}
// かたまり B を足した問題。サイコロが重なる・始めから消える・答えが変わってしまう時は null
function addBlock(W, B) {
  const base = W.dice.length, dice = [...W.dice, ...B.dice];
  if (new Set(dice.map(([x, z]) => z * W.N + x)).size < dice.length || alreadyMatched(dice)) return null;
  const acts = [...W.acts, ...B.acts.map((s) => ({ ...s, die: s.die + base }))], S = replay(W.N, dice, acts);
  if (!S) return null;
  const used = new Set(W.used);
  for (const [x, z] of B.dice) used.add(z * W.N + x);
  for (const { x, z } of B.acts) used.add(z * W.N + x);
  return { ...W, dice, acts, S, used, chain: B.acts.at(-1).chain };
}
// 計画どおりに、かたまりを順に足していく。行き詰まったら少し戻ってやり直す
function build(plan, N, moves, extra) {
  // jobs：沈ませる回ごとの仕事。1本の連鎖の最初（first）は新しい組、続きは1個ずつ足す
  const jobs = plan.flatMap((p) => Array.from({ length: p.len }, (_, i) => ({ v: p.v, prep: p.prep, first: i === 0 })));
  // 1回ぶんうまくいくたびに盤面を積む。行きづまったら何段か戻ってやり直す
  const stack = [{ N, dice: [], acts: [], used: new Set(), S: makeState(N, [0, 0], []), kinds: kindsOf(moves), chain: 0 }];
  for (let fails = 0; stack.length <= jobs.length;) {
    const W = stack.at(-1), { v, prep, first } = jobs[stack.length - 1];
    let next = null;
    // 1つの仕事につき 80 回まで試す
    for (let t = 0; t < 80 && !next; t++) {
      const B = first ? startBlock(W, v, prep) : extendBlock(W, v, extra);
      next = B && addBlock(W, B);
    }
    if (next) { stack.push(next); continue; }
    if (++fails > 40) return null; // 40 回行きづまったら、この計画をあきらめる
    stack.length = Math.max(1, stack.length - ri(1, 3));
  }
  return stack.at(-1);
}

// 始めの位置 [x, z]：半分はサイコロの上、半分は床
function startSpot(dice, N) {
  const at = new Set(dice.map(([x, z]) => z * N + x)), floor = Array.from({ length: N * N }, (_, i) => i).filter((i) => !at.has(i));
  const f = pick(floor); // サイコロの上から始める時も引いておく（乱数の順番を変えると、同じ種から違う問題になる）
  return rnd() < 0.5 ? pick(dice).slice(0, 2) : [f % N, Math.floor(f / N)];
}
// 手数だけを決めた短い問題（2〜4手）が、もっと少ない手数で全部消せてしまうか（調べきれない時は、消せないとみなす）
const hasShorter = (P, L, m) => m > 1 && m <= 4 && solve(P, { ...L, depth: [99, m - 1], maxNodes: 1500 }).found.all;
// 条件つきの問題を1つ作る（作れなければ null）。L：難易度、o：条件 { m, c, k }
export function generatePlanned(L, o) {
  if (o.m && o.m < planMin(o)) return null;
  // 沈むサイコロから降りられないと続けられないので、Lv.1〜3 でも飛び降り・押しは使う
  const lv = Number(L.key.slice(1)), moves = L.moves === 'basic' ? 'hop' : L.moves, plan = makePlan(o, lv);
  // サイコロの数に合う広さの盤
  const n = plan.reduce((a, p) => a + p.v + p.len - 1, 0), N = n <= 20 ? 8 : n <= 32 ? 9 : 10;
  const W = build(plan, N, moves, lv * 0.02);
  if (!W || !allSunk(W.S)) return null;
  const start = startSpot(W.dice, N), m = W.acts.length;
  if (!o.c && !o.k && hasShorter({ N, start, dice: W.dice }, { ...L, moves }, m)) return null;
  const P = { N, s: start, d: boardText(W.dice), g: 'all', m };
  if (o.c > 1) P.c = o.c;
  if (o.k > 0) P.k = o.k;
  P.a = pathOf(makeState(N, start, W.dice), W.acts.map((s) => s.a), MOVESETS[moves]).trim();
  return P;
}

// 条件を決めていない難易度のうち、L.plan のあるもの（上の段階）：その条件で組み立て、短い手数（3手まで。調べる数は絞る）で全部消せてしまうものは捨てる
function generateDeep(L) {
  const P = generatePlanned(L, L.plan); if (!P || P.N > 8) return null; // お題の盤面は 8×8 なので、入りきらないものは捨てる
  const dice = parseDice(P.d).map((t) => [t.x, t.z, orientOf(t.top, t.far)]);
  return solve({ N: P.N, start: P.s, dice }, { ...L, depth: [99, 3], maxNodes: 3000 }).found.all ? null : P;
}
// 難易度 L の問題を1つ作る（作れなければ null）。o：使う人が決めた条件（無ければ難易度ごとの作り方）
export const generateLevel = (L, o) => (hasPlan(o) ? generatePlanned(L, o) : L.plan ? generateDeep(L) : generateOne(L));
