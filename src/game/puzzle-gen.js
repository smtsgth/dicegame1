// お題の専用ソルバーと自動作成：ランダムな盤面を作り、幅優先探索（ルールシミュレーター = PureScript の PuzzleSim）で
// 各お題（全部沈める / Nチェイン / M個沈める）の最短手数と答えを求め、難易度の範囲に入るものを問題にする。
// ブラウザ（Web Worker）でも Node（scripts/gen-puzzles.mjs）でも同じものが動く。
import { GEN_LEVELS } from '../data/puzzle-levels.js';
import { makeState, act, actAt, MOVESETS, diceKey, allSunk, ORIENT, orientOf } from './puzzle-sim.js';

// ■ 作り方の流れ（generateOne）
//   1. randomBoard：難易度 L の範囲でサイコロの数・位置・向きを乱数で決める（最初からそろっている形は捨てる）
//   2. solve／solveFree／walkGen：幅優先で、各お題（全部消す／Nチェイン／M個消す）の最短手数と答えを求める
//   3. pickGoal：その難易度に合うお題を、重み付きで1つ選ぶ（手数が長いお題・上位のお題を出しやすくする）
//   4. pad：小さい盤面を 8×8 の中に置き直し、答えが同じ手順で通ることを確かめる
// 答えの手順の書き方：u↑ r→ d↓ l←、続く文字でやり方（s 押す・j 2マス跳ぶ・J 1マス跳ぶ・x/X サイコロごと）、* は最後にサイコロが動いた手
// 乱数は自前の線形合同法（種を固定すれば、いつ作っても同じ問題になる）
let seed = 20261209;
export const setSeed = (n) => { seed = (n >>> 0) || 1; };
export const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
export const ri = (a, b) => a + Math.floor(rnd() * (b - a + 1));
// ALL：お題を「盤面のサイコロを全部消す」だけにする
let ALL = false;
export const setAll = (v) => { ALL = !!v; for (const L of LEVELS) L.ok = ALL ? (g) => g === 'all' : L.ok0; };

// 難易度は10段階。同じ難易度の問題はみな同じ広さの盤面（N）にする（問題を切り替えても盤面を作り直さない）
// 難易度の定義は data/puzzle-levels.js。ok(g)：お題 g をこの難易度に出してよいか
const inRange = (g, name, r) => !!r && g.startsWith(name) && Number(g.slice(name.length)) >= r[0] && Number(g.slice(name.length)) <= r[1];
export const LEVELS = GEN_LEVELS.map((L) => ({ ...L, ok: (g) => g === 'all' || inRange(g, 'clear', L.ok.clear) || inRange(g, 'chain', L.ok.chain) }));
for (const L of LEVELS) L.ok0 = L.ok;
// GOAL=all：お題を「盤面のサイコロを全部消す」だけにする（サイコロの目は、全部消せる組み合わせになりやすいように選ぶ）
// 手の文字：方向（DIRCH）とやり方（MODECH）
const DIRCH = 'urdl'; // ↑→↓←
const MODECH = { 'normal,2': '', 'special,2': 's', 'jump,2': 'j', 'jump,1': 'J', 'flip,2': 'x', 'flip,1': 'X' };

export const DIRS4 = [[0, -1], [1, 0], [0, 1], [-1, 0]];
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
  for (let i = tops.length - 1; i > 0; i--) { const j = ri(0, i); [tops[i], tops[j]] = [tops[j], tops[i]]; }
  return tops;
}
// 上の目が top になる向き番号を1つ選ぶ
function orientFor(top) { const os = ORIENT.map((o, k) => [o, k]).filter(([o]) => o.t === top); return os[ri(0, os.length - 1)][1]; }
// 最初から消える形（同じ目が目の数以上つながっている所）があるか
export function alreadyMatched(dice) {
  const topAt = new Map(dice.map(([x, z, o]) => [x + ',' + z, ORIENT[o].t])), seen = new Set();
  return dice.some(([x, z, o]) => {
    const v = ORIENT[o].t; if (v === 1 || seen.has(x + ',' + z)) return false;
    const group = [[x, z]]; seen.add(x + ',' + z); // 塊のマス。前から順に、隣の同じ目を後ろへ足していく
    for (const [a, b] of group) for (const [dx, dz] of DIRS4) {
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
    dice.forEach((d, i) => { d[2] = orientFor(tops[i]); });
    if (tops.every((t) => t === 1)) return null; // 全部同じ組で 1 がそばにいなければ消えない形を避けるため、1 だけの盤面はやめる
  }
  if (alreadyMatched(dice)) return null;
  if (rnd() < 0.5) return { N, start: dice[ri(0, n - 1)].slice(0, 2), dice }; // 半分は、サイコロの上から始める
  let start; do { start = [ri(0, N - 1), ri(0, N - 1)]; } while (dice.some(([x, z]) => x === start[0] && z === start[1]));
  return { N, start, dice };
}

// 今の位置から、サイコロを動かさずに行ける所（と、そこまでの道順）
function walkable(S, moves) {
  const res = [[S, '']], seen = new Set([S.cx * 16 + S.cz]);
  for (let q = 0; q < res.length; q++) {
    const [P, path] = res[q];
    for (let dir = 0; dir < 4; dir++) for (const [mode, dist] of moves) {
      const T = act(P, dir, mode, dist);
      if (!T || T.moved) continue;
      const k = T.cx * 16 + T.cz; if (seen.has(k)) continue;
      seen.add(k); res.push([T, path + DIRCH[dir] + MODECH[mode + ',' + dist] + ' ']);
    }
  }
  return res;
}
// 歩き回れる設定（飛び降り・ジャンプあり）では盤面のどこへでも行けるので、局面 = サイコロの並びだけ。
// サイコロを動かす手：サイコロの上から転がす／サイコロごとジャンプ、床から押す（滑らせる／1マス）
function diceActs(S, L) {
  const out = [], N = S.size, flip = L.moves === 'all';
  const free = (x, z) => x >= 0 && z >= 0 && x < N && z < N && S.cell[z * N + x] === 0;
  for (let i = 0; i < S.x.length; i++) {
    if (S.s[i] !== 0) continue;
    const x = S.x[i], z = S.z[i];
    for (let dir = 0; dir < 4; dir++) {
      const [dx, dz] = DIRS4[dir];
      if (free(x + dx, z + dz)) out.push([x, z, dir, 'normal', 2]);
      if (flip && free(x + dx * 2, z + dz * 2)) out.push([x, z, dir, 'flip', 2]);
      if (flip && free(x + dx, z + dz)) out.push([x, z, dir, 'flip', 1]);
      // 反対側の床から押す
      if (free(x - dx, z - dz) && free(x + dx, z + dz)) {
        out.push([x - dx, z - dz, dir, 'special', 2]);
        if (flip) out.push([x - dx, z - dz, dir, 'flip', 1]);
      }
    }
  }
  return out;
}
// 盤面 S で達成しているお題の一覧：全部消す・c 連鎖・m 個消す
function goalsOf(S) {
  const out = allSunk(S) ? ['all'] : [];
  for (let c = 2; c <= S.maxChain; c++) out.push('chain' + c);
  for (let m = 1; m <= S.sunk; m++) out.push('clear' + m);
  return out;
}
// この手数 depth で初めて達成できるお題があるか（あれば探索を止める。それより深いお題は出さない）
const reached = (found, depth, L) => depth >= L.depth[0] && Object.entries(found).some(([g, f]) => f.depth === depth && L.ok(g));
// 動かす手の文字（方向とやり方。サイコロが動いた印の * を付ける）
const moveText = (dir, mode, dist) => DIRCH[dir] + MODECH[mode + ',' + dist] + '* ';
// 幅優先の探索：局面（{ S：盤面, … }）の集まりを1手ずつ進め、お題ごとに、初めて達成できた手数と局面を集める。
// expand(node, last)：node から1手で行ける局面の一覧（もう調べた局面なら null。last：いちばん深い手＝その先は探さない）
// 戻り値は { found：お題 → { depth, node }, overflow：調べる数の上限を超えたか }
function search(root, L, expand) {
  const found = {}; let frontier = [root], nodes = 0;
  for (let depth = 1; depth <= L.depth[1] && frontier.length; depth++) {
    const next = [], last = depth === L.depth[1];
    for (const node of frontier) {
      const kids = expand(node, last); if (!kids) continue;
      for (const kid of kids) {
        if (kid.S.sunk > node.S.sunk) for (const g of goalsOf(kid.S)) found[g] ??= { depth, node: kid };
        if (!last && !allSunk(kid.S)) next.push(kid);
      }
      if (++nodes > L.maxNodes) return { found, overflow: true };
    }
    frontier = next;
    if (reached(found, depth, L)) break;
  }
  return { found, overflow: false };
}
// 歩き回れる難易度（hop 以上）：局面＝サイコロの並びだけなので、動かせるサイコロ（diceActs）を1つずつ試す。局面の acts は、ここまでの手の一覧
function freeExpander(S0, L) {
  const seen = new Set([diceKey(S0)]);
  return ({ S, acts }, last) => {
    const kids = [];
    for (const a of diceActs(S, L)) {
      const T = actAt(S, a[0], a[1], a[2], a[3], a[4]);
      if (!T || !T.moved) continue;
      // いちばん深い手では、この先を探さないので重なりを調べない（速くするため）
      if (last) { if (T.sunk <= S.sunk) continue; } else { const k = diceKey(T); if (seen.has(k)) continue; seen.add(k); }
      kids.push({ S: T, acts: [...acts, a] });
    }
    return kids;
  };
}
// basic：歩く道（walkable）と、そこからサイコロを動かす手の組み合わせを試す。局面の path は、ここまでの手の文字
function basicExpander(S0, L) {
  const moves = MOVESETS[L.moves], seen = new Set([diceKey(S0) + S0.cx + ',' + S0.cz]), expanded = new Set();
  return ({ S, path }) => {
    const W = walkable(S, moves);
    // サイコロの並びと行ける所が同じなら、同じ局面
    const ek = diceKey(S) + W.map(([P]) => P.cz * S.size + P.cx).sort((a, b) => a - b).join(',');
    if (expanded.has(ek)) return null;
    expanded.add(ek);
    const kids = [];
    eachMove(W, moves, (T, text) => { const k = diceKey(T) + T.cx + ',' + T.cz; if (!seen.has(k)) { seen.add(k); kids.push({ S: T, path: path + text }); } });
    return kids;
  };
}
// 歩いて行ける所 W（[盤面, 歩く道]）から打てる「サイコロを動かす手」ごとに、f(打った後の盤面, 手の文字) を呼ぶ
function eachMove(W, moves, f) {
  for (const [P, wpath] of W) for (let dir = 0; dir < 4; dir++) for (const [mode, dist] of moves) {
    const T = act(P, dir, mode, dist);
    if (T && T.moved) f(T, wpath + moveText(dir, mode, dist));
  }
}
// 手の一覧 acts を、歩く道も含めた答えの文字にする
export function pathOf(S0, acts, moves) {
  let S = S0, path = '';
  for (const [x, z, dir, mode, dist] of acts) {
    const w = walkable(S, moves).find(([P]) => P.cx === x && P.cz === z);
    if (!w) throw new Error('walk path not found');
    path += w[1] + moveText(dir, mode, dist);
    S = act(w[0], dir, mode, dist);
  }
  return path;
}

// 盤面 B で達成できるお題と、その最短の手順を探す { found：お題 → { depth 手数, path 手の文字 }, overflow }
export function solve(B, L) {
  const S0 = makeState(B.N, B.start, B.dice), basic = L.moves === 'basic';
  const { found, overflow } = search(basic ? { S: S0, path: '' } : { S: S0, acts: [] }, L, (basic ? basicExpander : freeExpander)(S0, L));
  if (!overflow) for (const f of Object.values(found)) { f.path = basic ? f.node.path : pathOf(S0, f.node.acts, MOVESETS[L.moves]); delete f.node; }
  return { found, overflow };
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
  const moves = MOVESETS[L.moves], len = ri(L.depth[0], L.depth[1]), found = {};
  let S = makeState(B.N, B.start, B.dice), path = '';
  for (let step = 1; step <= len && !allSunk(S); step++) {
    const mv = pickMove(S, moves); if (!mv) return null;
    const [T, text] = mv; path += text;
    if (T.sunk > S.sunk) for (const g of goalsOf(T)) found[g] ??= { depth: step, path };
    S = T;
  }
  const drop = (bad) => { for (const g of Object.keys(found)) if (bad(g)) delete found[g]; };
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
  const cand = [];
  for (const [g, f] of Object.entries(found)) {
    if (f.depth < L.depth[0] || f.depth > L.depth[1] || !L.ok(g)) continue;
    const w = goalWeight(g, found, L, B);
    if (w > 0) cand.push([g, f, w * (1 + f.depth / 10)]);
  }
  if (ALL) { const c = cand.find((x) => x[0] === 'all'); return c || null; }
  if (!cand.length) return null;
  let r = rnd() * cand.reduce((a, c) => a + c[2], 0);
  for (const c of cand) { r -= c[2]; if (r <= 0) return c; }
  return cand[cand.length - 1];
}

// 1 問つくる（作れなければ null）。小さい盤面で解いてから 8×8 の中に置く
export function generateOne(L) {
  const B = randomBoard(L); if (!B) return null;
  const { found, overflow } = L.walk ? { found: walkGen(B, L) || {}, overflow: false } : solve(B, L);
  if (overflow) return null;
  const pick = pickGoal(found, L, B); if (!pick) return null;
  const [goal, f] = pick;
  return { N: B.N, s: B.start, d: B.dice.map(([x, z, o]) => `${x}${z}${ORIENT[o].t}${ORIENT[o].n}`).join(' '), g: goal, m: f.depth + L.slack, a: f.path.trim() };
}
// 盤面を最低 8×8 に広げる：元の問題（4×4〜6×6）を 8×8 の中に置く。置く位置は真ん中を優先し、答えの手順がそのまま通る所を選ぶ。置けなければ null
export const MIN_N = 8; // お題の盤面の最低の広さ
// KEY：答えの文字 → [やり方, 距離]／met：お題を達成したか／shift：問題の位置を (ox,oz) ずらす
const KEY = { '': ['normal', 2], s: ['special', 2], j: ['jump', 2], J: ['jump', 1], x: ['flip', 2], X: ['flip', 1] };
// お題 P を達成したか（runs：始めた連鎖の本数。P.c 連鎖数・P.k 本数の条件は、自動作成で付けた時だけある）
const met = (S, P, runs) => metGoal(S, P.g) && S.maxChain >= (P.c || 0) && runs >= (P.k || 0);
const metGoal = (S, g) => g === 'all' ? S.s.every((v) => v) : g.startsWith('chain') ? S.maxChain >= +g.slice(5) : S.sunk >= +g.slice(5);
const shift = (P, NN, ox, oz) => ({ ...P, N: NN, s: [P.s[0] + ox, P.s[1] + oz], d: P.d.split(' ').map((t) => `${+t[0] + ox}${+t[1] + oz}${t[2]}${t[3]}`).join(' ') });
// 答えの手順どおりに動かして、お題を達成できるか確かめる
function solves(P) {
  let runs = 0, S = makeState(P.N, P.s, P.d.split(' ').map((t) => [+t[0], +t[1], orientOf(+t[2], +t[3])]));
  for (const t of P.a.split(' ').filter(Boolean)) {
    const [mode, dist] = KEY[t.slice(1).replace('*', '')];
    const T = act(S, 'urdl'.indexOf(t[0]), mode, dist);
    if (!T || !!T.moved !== t.endsWith('*')) return false;
    // 1の目でないサイコロが1連鎖目として消えたら、新しい連鎖の始まり
    if (T.sunk > S.sunk && T.s.some((v, i) => v && !S.s[i] && T.ch[i] === 1 && ORIENT[T.o[i]].t !== 1)) runs++;
    S = T;
  }
  return met(S, P, runs);
}
// 小さい盤面を 8×8 の中に置く。置く位置は真ん中に近い順に試し、答えがそのまま通る最初の位置に決める。置けなければ null
export function pad(P) {
  if (P.N >= MIN_N) return solves(P) ? P : null;
  const sp = MIN_N - P.N, c = sp / 2, cands = [];
  for (let oz = 0; oz <= sp; oz++) for (let ox = 0; ox <= sp; ox++) cands.push([ox, oz]);
  cands.sort((a, b) => (Math.abs(a[0] - c) + Math.abs(a[1] - c)) - (Math.abs(b[0] - c) + Math.abs(b[1] - c)) || a[1] - b[1] || a[0] - b[0]);
  for (const [ox, oz] of cands) { const Q = shift(P, MIN_N, ox, oz); if (solves(Q)) return Q; }
  return null;
}
