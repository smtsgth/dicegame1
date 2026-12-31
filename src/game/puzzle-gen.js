// お題の自動作成：ランダムな盤面を作り、専用ソルバー（puzzle-solve.js）で各お題（全部沈める / Nチェイン / M個沈める）の
// 最短手数と答えを求め、難易度の範囲に入るものを問題にする。手数や連鎖の条件を決めて作るのは puzzle-plan-gen.js
// ブラウザ（Web Worker）でも Node（scripts/gen-puzzles.mjs）でも同じものが動く。
import { GEN_LEVELS } from '../data/puzzle-levels.js';
import { makeState, MOVESETS, allSunk, ORIENT } from './puzzle-sim.js';
import { diceText } from './puzzle-data.js';
import { pick, ri, rnd, shuffle } from './puzzle-rand.js';
import { DIRS } from './constants.js';
import { eachMove, goalsOf, solve, walkable } from './puzzle-solve.js';

// ■ 作り方の流れ（generateOne）
//   1. randomBoard：難易度 L の範囲でサイコロの数・位置・向きを乱数で決める（最初からそろっている形は捨てる）
//   2. solve（いちばん上の難易度は walkGen）：各お題（全部消す／Nチェイン／M個消す）の最短手数と答えを求める
//   3. pickGoal：その難易度に合うお題を、重み付きで1つ選ぶ（手数が長いお題・上位のお題を出しやすくする）
//   4. 呼んだ側が pad（puzzle-check.js）で、小さい盤面を 8×8 の中に置き直し、答えが同じ手順で通ることを確かめる
// ALL：お題を「盤面のサイコロを全部消す」だけにする（サイコロの目は、全部消せる組み合わせになりやすいように選ぶ）
let ALL = false;
export const setAll = (v) => { ALL = !!v; for (const L of LEVELS) L.ok = ALL ? (g) => g === 'all' : L.ok0; }; // 「全部消す」だけを目標にする（公開用の問題を作るとき）

// 難易度は10段階。同じ難易度の問題はみな同じ広さの盤面（N）にする（問題を切り替えても盤面を作り直さない）
// 難易度の定義は data/puzzle-levels.js。ok(g)：お題 g をこの難易度に出してよいか
const inRange = (g, name, r) => !!r && g.startsWith(name) && Number(g.slice(name.length)) >= r[0] && Number(g.slice(name.length)) <= r[1];
// ok：この目標 g を、その難しさで使ってよいか
export const LEVELS = GEN_LEVELS.map((L) => ({ ...L, ok: (g) => g === 'all' || inRange(g, 'clear', L.ok?.clear) || inRange(g, 'chain', L.ok?.chain) }));
for (const L of LEVELS) L.ok0 = L.ok;

// n 個のサイコロを重ならないマスに、乱数の向きで置く [[x, z, 向き番号]…]
function scatter(N, n) {
  const cells = new Set(), dice = [];
  while (dice.length < n) {
    const x = ri(0, N - 1), z = ri(0, N - 1);
    if (cells.has(x + ',' + z)) continue;
    cells.add(x + ',' + z);
    dice.push([x, z, ri(0, 23)]);
  }
  return dice;
}
// 全部消せる見込みのある目の組み合わせ n 個：v の目を v 個以上まとめた組（2〜6）と、そばで一緒に消える 1 の目を、混ぜて並べる
function clearableTops(n) {
  const tops = [];
  while (tops.length < n) {
    const left = n - tops.length;
    if (left === 1 || (tops.length && rnd() < 0.15)) { tops.push(1); continue; }
    const v = ri(2, Math.min(6, left));
    const c = Math.min(left, v + (rnd() < 0.2 ? 1 : 0));
    for (let i = 0; i < c; i++) tops.push(v);
  }
  return shuffle(tops);
}
// 上の目 → その目が上になる向き番号の一覧
export const BY_TOP = [0, 1, 2, 3, 4, 5, 6].map((v) => ORIENT.flatMap((f, o) => (f.t === v ? [o] : [])));
// 始めの盤面のサイコロ [[x, z, 向き番号]…] を、問題の文字に
export const boardText = (dice) => diceText(dice.map(([x, z, o]) => ({ x, z, top: ORIENT[o].t, far: ORIENT[o].n })));
// 最初から消える形（同じ目が目の数以上つながっている所）があるか
export function alreadyMatched(dice) {
  const topAt = new Map(dice.map(([x, z, o]) => [x + ',' + z, ORIENT[o].t])), seen = new Set();
  return dice.some(([x, z, o]) => {
    const v = ORIENT[o].t; if (v === 1 || seen.has(x + ',' + z)) return false;
    const group = [[x, z]]; seen.add(x + ',' + z); // 塊のマス。前から順に、隣の同じ目を後ろへ足していく
    for (const [a, b] of group) for (const [dx, dz] of DIRS) {
      const k = (a + dx) + ',' + (b + dz);
      if (!seen.has(k) && topAt.get(k) === v) { seen.add(k); group.push([a + dx, b + dz]); }
    }
    return group.length >= v;
  });
}
// 難易度 L のランダムな盤面 { N, start, dice:[[x,z,向き番号]…] }。最初からそろってしまう形などは捨てて null
function randomBoard(L) {
  const N = L.N, n = ri(L.dice[0], L.dice[1]), dice = scatter(N, n);
  if (ALL) {
    const tops = clearableTops(n);
    dice.forEach((d, i) => { d[2] = pick(BY_TOP[tops[i]]); });
    if (tops.every((t) => t === 1)) return null; // 全部同じ組で 1 がそばにいなければ消えない形を避けるため、1 だけの盤面はやめる
  }
  if (alreadyMatched(dice)) return null;
  if (rnd() < 0.5) return { N, start: pick(dice).slice(0, 2), dice }; // 半分は、サイコロの上から始める
  let start; do { start = [ri(0, N - 1), ri(0, N - 1)]; } while (dice.some(([x, z]) => x === start[0] && z === start[1]));
  return { N, start, dice };
}

// 盤面 S で、歩いて行ける所から打てる「サイコロを動かす手」を1つ選ぶ [打った後の盤面, 手の文字]。無ければ null
// 半分くらいは、よく消える・つながる手を優先し、残りはでたらめに選ぶ
function pickMove(S, moves) {
  const cands = [];
  eachMove(walkable(S, moves), moves, (T, text) => cands.push([T, text]));
  if (!cands.length) return null;
  if (rnd() >= 0.55) return cands[Math.floor(rnd() * cands.length)];
  let best = -1, pick;
  for (const c of cands) { const sc = (c[0].sunk - S.sunk) * 2 + (c[0].maxChain - S.maxChain) * 5 + rnd(); if (sc > best) { best = sc; pick = c; } }
  return pick;
}
// 深いお題（いちばん上の難易度）：探索しきれないので、サイコロを動かす手をいくつか選んで進め（消える手を優先）、
// 最後にできたお題を出す。ただし それより少ない手数（幅優先で確かめる）でできるものは出さない。手数の上限 = 見つけた手順の長さ
function walkGen(B, L) {
  // でたらめに len 手動かし、途中でできたことを「目標の候補」として、かかった手数と一緒に覚える
  const moves = MOVESETS[L.moves], len = ri(L.depth[0], L.depth[1]), found = {};
  let S = makeState(B.N, B.start, B.dice), path = '';
  for (let step = 1; step <= len && !allSunk(S); step++) {
    const mv = pickMove(S, moves); if (!mv) return null;
    const [T, text] = mv; path += text;
    if (T.sunk > S.sunk) for (const g of goalsOf(T)) found[g] ??= { depth: step, path };
    S = T;
  }
  const drop = (bad) => { for (const g of Object.keys(found)) if (bad(g)) delete found[g]; }; // 条件に合わない候補を外す
  // 難しさの範囲に合わない目標と、早くできすぎた目標を外す
  drop((g) => !L.ok(g) || found[g].depth < L.depth[0]);
  if (!Object.keys(found).length) return null;
  // もっと少ない手数でできてしまうお題は外す
  const shallow = solve(B, { ...L, depth: [99, L.depth[0] - 1] });
  if (shallow.overflow) return null;
  drop((g) => shallow.found[g]);
  return found;
}

// お題 g の出やすさ（0 なら出さない）。同じ手数でもっと上のお題（M+1 個・N+1 チェイン）が取れるなら、上のほうを出す
function goalWeight(g, found, L, B) {
  if (g === 'all') return L.goals.all * (B.dice.length >= 4 ? 1.5 : 1);
  const [, kind, num] = /^(chain|clear)(\d+)$/.exec(g) || [], n = Number(num);
  if (!kind || found[kind + (n + 1)]?.depth === found[g].depth) return 0;
  if (kind === 'chain') return L.goals.chain * n / 2;
  return n < 2 ? 0 : L.goals.clear;
}
// 解けたお題の中から、出すものを1つ選ぶ [お題, { depth, path }, 重み]
function pickGoal(found, L, B) {
  // 候補に重みを付けて、くじ引きで1つ選ぶ（手数の多いものほど当たりやすい）
  const cand = [];
  for (const [g, f] of Object.entries(found)) {
    if (f.depth < L.depth[0] || f.depth > L.depth[1] || !L.ok(g)) continue;
    const w = goalWeight(g, found, L, B);
    if (w > 0) cand.push([g, f, w * (1 + f.depth / 10)]);
  }
  if (ALL) { const c = cand.find((x) => x[0] === 'all'); return c || null; }
  if (!cand.length) return null;
  let r = rnd() * cand.reduce((a, c) => a + c[2], 0);
  // 0〜合計 の乱数から順に重みを引き、0 を切った所が当たり
  for (const c of cand) { r -= c[2]; if (r <= 0) return c; }
  return cand[cand.length - 1];
}

// 1 問つくる（作れなければ null）。小さい盤面で解いてから 8×8 の中に置く
export function generateOne(L) {
  // 盤を作る → 解き方を探す → 目標を選ぶ。どこかで駄目ならやり直してもらう（null）
  const B = randomBoard(L); if (!B) return null;
  const { found, overflow } = L.walk ? { found: walkGen(B, L) || {}, overflow: false } : solve(B, L);
  if (overflow) return null;
  const goal = pickGoal(found, L, B); if (!goal) return null;
  const [g, f] = goal;
  return { N: B.N, s: B.start, d: boardText(B.dice), g, m: f.depth + L.slack, a: f.path.trim() };
}
