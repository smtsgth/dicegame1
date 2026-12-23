// お題の専用ソルバーと自動作成：ランダムな盤面を作り、幅優先探索（ルールシミュレーター = PureScript の PuzzleSim）で
// 各お題（全部沈める / Nチェイン / M個沈める）の最短手数と答えを求め、難易度の範囲に入るものを問題にする。
// ブラウザ（Web Worker）でも Node（scripts/gen-puzzles.mjs）でも同じものが動く。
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
const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
const ri = (a, b) => a + Math.floor(rnd() * (b - a + 1));
// ALL：お題を「盤面のサイコロを全部消す」だけにする
let ALL = false;
export const setAll = (v) => { ALL = !!v; for (const L of LEVELS) L.ok = ALL ? (g) => g === 'all' : L.ok0; };

// 難易度は10段階。同じ難易度の問題はみな同じ広さの盤面（N）にする（問題を切り替えても盤面を作り直さない）
// 難易度の定義。N 盤の広さ／dice サイコロの数の範囲／moves 使える手（basic・hop・jump・all）／depth 答えの手数の範囲／
// slack 手数に足す余裕／goals お題の種類ごとの出やすさ／maxNodes 探索の上限／ok この難易度に出してよいお題／walk true なら探索でなく乱数の道で作る
export const LEVELS = [
  { key: 'l1', N: 4, dice: [3, 4], moves: 'basic', depth: [1, 1], slack: 1, goals: { clear: 3, all: 2, chain: 1 }, maxNodes: 20000, ok: (g) => g === 'all' || /^clear([2-9])/.test(g) },
  { key: 'l2', N: 4, dice: [4, 5], moves: 'basic', depth: [2, 2], slack: 1, goals: { clear: 3, all: 2, chain: 2 }, maxNodes: 20000, ok: (g) => g === 'all' || /^clear([2-9])/.test(g) || g === 'chain2' },
  { key: 'l3', N: 5, dice: [4, 6], moves: 'basic', depth: [2, 2], slack: 0, goals: { clear: 2, all: 3, chain: 2 }, maxNodes: 30000, ok: (g) => g === 'all' || /^clear([3-9])/.test(g) || g.startsWith('chain') },
  { key: 'l4', N: 5, dice: [5, 6], moves: 'hop', depth: [2, 2], slack: 0, goals: { clear: 2, all: 3, chain: 3 }, maxNodes: 40000, ok: (g) => g === 'all' || /^clear([3-9])/.test(g) || g.startsWith('chain') },
  { key: 'l5', N: 5, dice: [5, 7], moves: 'hop', depth: [3, 3], slack: 0, goals: { clear: 2, all: 3, chain: 3 }, maxNodes: 40000, ok: (g) => g === 'all' || /^clear([3-9])/.test(g) || g.startsWith('chain') },
  { key: 'l6', N: 5, dice: [6, 7], moves: 'jump', depth: [3, 3], slack: 0, goals: { clear: 1, all: 3, chain: 4 }, maxNodes: 40000, ok: (g) => g === 'all' || /^clear([4-9])/.test(g) || g.startsWith('chain') },
  { key: 'l7', N: 6, dice: [6, 8], moves: 'jump', depth: [3, 4], slack: 0, goals: { clear: 1, all: 3, chain: 4 }, maxNodes: 40000, ok: (g) => g === 'all' || /^clear([4-9])/.test(g) || g.startsWith('chain') },
  { key: 'l8', N: 6, dice: [6, 7], moves: 'all', depth: [4, 4], slack: 0, goals: { clear: 1, all: 4, chain: 5 }, maxNodes: 60000, ok: (g) => g === 'all' || /^clear([5-9])/.test(g) || g.startsWith('chain') },
  { key: 'l9', N: 6, dice: [8, 9], moves: 'all', depth: [4, 4], slack: 0, goals: { clear: 1, all: 4, chain: 5 }, maxNodes: 60000, ok: (g) => g === 'all' || /^clear([6-9]|1\d)/.test(g) || (g.startsWith('chain') && Number(g.slice(5)) >= 3) },
  { key: 'l10', N: 6, dice: [8, 10], moves: 'all', depth: [5, 5], walk: true, slack: 0, goals: { clear: 1, all: 4, chain: 5 }, maxNodes: 100000, ok: (g) => g === 'all' || /^clear([7-9]|1\d)/.test(g) || (g.startsWith('chain') && Number(g.slice(5)) >= 3) },
];
for (const L of LEVELS) L.ok0 = L.ok;
// GOAL=all：お題を「盤面のサイコロを全部消す」だけにする（サイコロの目は、全部消せる組み合わせになりやすいように選ぶ）
// 手の文字：方向（DIRCH）とやり方（MODECH）
const DIRCH = 'urdl'; // ↑→↓←
const MODECH = { 'normal,2': '', 'special,2': 's', 'jump,2': 'j', 'jump,1': 'J', 'flip,2': 'x', 'flip,1': 'X' };

// 難易度 L のランダムな盤面 { N, start, dice:[[x,z,向き番号]…] }。最初からそろってしまう形などは捨てて null
function randomBoard(L) {
  const N = L.N;
  const n = ri(L.dice[0], L.dice[1]);
  const cells = new Set(), dice = [];
  while (dice.length < n) {
    const x = ri(0, N - 1), z = ri(0, N - 1);
    if (cells.has(x + ',' + z)) continue;
    cells.add(x + ',' + z);
    dice.push([x, z, ri(0, 23)]);
  }
  if (ALL) {
    // 目の組み合わせ：v の目を v 個以上まとめた組（2〜6）と、そばで一緒に消える 1 の目
    const tops = [];
    while (tops.length < n) {
      const left = n - tops.length;
      if (left === 1 || (tops.length && rnd() < 0.15)) { tops.push(1); continue; }
      const v = ri(2, Math.min(6, left));
      const c = Math.min(left, v + (rnd() < 0.2 ? 1 : 0));
      for (let i = 0; i < c; i++) tops.push(v);
    }
    for (let i = tops.length - 1; i > 0; i--) { const j = ri(0, i); [tops[i], tops[j]] = [tops[j], tops[i]]; }
    dice.forEach((d, i) => { const os = ORIENT.map((o, k) => [o, k]).filter(([o]) => o.t === tops[i]); d[2] = os[ri(0, os.length - 1)][1]; });
    // 全部同じ組で 1 がそばにいなければ消えない形を避けるため、1 だけの盤面はやめる
    if (tops.every((t) => t === 1)) return null;
  }
  // 最初から消える形・1 だけのサイコロが多すぎる盤面はやめる
  const topAt = new Map(dice.map(([x, z, o]) => [x + ',' + z, ORIENT[o].t]));
  const seen = new Set();
  for (const [x, z, o] of dice) {
    const v = ORIENT[o].t, k0 = x + ',' + z; if (seen.has(k0) || v === 1) continue;
    const st = [[x, z]], grp = new Set([k0]);
    while (st.length) { const [a, b] = st.pop(); for (const [dx, dz] of [[0, 1], [1, 0], [0, -1], [-1, 0]]) { const k = (a + dx) + ',' + (b + dz); if (!grp.has(k) && topAt.get(k) === v) { grp.add(k); st.push([a + dx, b + dz]); } } }
    for (const k of grp) seen.add(k);
    if (grp.size >= v) return null;
  }
  let start;
  if (rnd() < 0.5) start = dice[ri(0, n - 1)].slice(0, 2);
  else { do { start = [ri(0, N - 1), ri(0, N - 1)]; } while (cells.has(start.join(','))); }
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
// 探索：歩き回れる難易度（hop 以上）用。局面＝サイコロの並びだけなので、動かせるサイコロ（diceActs）を1つずつ幅優先で試す
function solveFree(B, L) {
  const S0 = makeState(B.N, B.start, B.dice);
  const seen = new Set([diceKey(S0)]);
  let frontier = [S0]; S0.acts = [];
  const found = {};
  const record = (g, d, T) => { if (!found[g]) found[g] = { depth: d, state: T }; };
  let nodes = 0;
  for (let depth = 1; depth <= L.depth[1] && frontier.length; depth++) {
    const next = [], last = depth === L.depth[1];
    for (const S of frontier) {
      for (const a of diceActs(S, L)) {
        const T = actAt(S, a[0], a[1], a[2], a[3], a[4]);
        if (!T || !T.moved) continue;
        // いちばん深い手では、この先を探さないので重なりを調べない（速くするため）
        if (last) {
          if (T.sunk > S.sunk) { T.acts = [...S.acts, a]; } else continue;
        } else {
          const k = diceKey(T);
          if (seen.has(k)) continue;
          T.acts = [...S.acts, a];
          seen.add(k);
        }
        if (T.sunk > S.sunk) {
          if (allSunk(T)) record('all', depth, T);
          for (let c = 2; c <= T.maxChain; c++) record('chain' + c, depth, T);
          for (let m = 1; m <= T.sunk; m++) record('clear' + m, depth, T);
        }
        if (!last && !allSunk(T)) next.push(T);
      }
      if (++nodes > L.maxNodes) return { found: {}, overflow: true };
    }
    frontier = next;
    if (depth >= L.depth[0] && Object.entries(found).some(([g, f]) => f.depth === depth && L.ok(g))) break;
  }
  // 答えの手順（歩く道も含める）を作る
  for (const f of Object.values(found)) {
    const acts = f.state.acts;
    let S = S0, path = '';
    for (const a of acts) {
      const W = walkable(S, MOVESETS[L.moves]);
      const w = W.find(([P]) => P.cx === a[0] && P.cz === a[1]);
      if (!w) throw new Error('walk path not found');
      const T = act(w[0], a[2], a[3], a[4]);
      path += w[1] + DIRCH[a[2]] + MODECH[a[3] + ',' + a[4]] + '* ';
      S = T;
    }
    f.path = path; delete f.state;
  }
  return { found, overflow: false };
}
const DIRS4 = [[0, -1], [1, 0], [0, 1], [-1, 0]];

// 探索：basic 用。歩く道（walkable）と、そこからサイコロを動かす手の組み合わせを幅優先で試す。重なる局面は expanded/seen で省く
function solve(B, L) {
  if (L.moves !== 'basic') return solveFree(B, L);
  const S0 = makeState(B.N, B.start, B.dice);
  const moves = MOVESETS[L.moves];
  const seen = new Set([diceKey(S0) + S0.cx + ',' + S0.cz]);
  let frontier = [[S0, '']];
  const found = {};
  const record = (g, d, path) => { if (!found[g]) found[g] = { depth: d, path }; };
  let nodes = 0;
  const expanded = new Set();
  for (let depth = 1; depth <= L.depth[1] && frontier.length; depth++) {
    const next = [];
    for (const [S, p] of frontier) {
      const W = walkable(S, moves);
      // サイコロの並びと行ける所が同じなら、同じ局面
      const ek = diceKey(S) + W.map(([P]) => P.cz * S.size + P.cx).sort((a, b) => a - b).join(',');
      if (expanded.has(ek)) continue;
      expanded.add(ek);
      for (const [P, wpath] of W) {
        for (let dir = 0; dir < 4; dir++) for (const [mode, dist] of moves) {
          const T = act(P, dir, mode, dist);
          if (!T || !T.moved) continue;
          const k = diceKey(T) + T.cx + ',' + T.cz;
          if (seen.has(k)) continue;
          seen.add(k);
          const path = p + wpath + DIRCH[dir] + MODECH[mode + ',' + dist] + '* ';
          if (T.sunk > S.sunk) {
            if (allSunk(T)) record('all', depth, path);
            for (let c = 2; c <= T.maxChain; c++) record('chain' + c, depth, path);
            for (let m = 1; m <= T.sunk; m++) record('clear' + m, depth, path);
          }
          if (allSunk(T)) continue;
          next.push([T, path]);
        }
      }
      if (++nodes > L.maxNodes) return { found, overflow: true, depth };
    }
    frontier = next;
    // この手数で初めて達成できるお題があれば、ここで探索を止める（それより深いお題は出さない）
    if (depth >= L.depth[0] && Object.entries(found).some(([g, f]) => f.depth === depth && L.ok(g))) break;
  }
  return { found, overflow: false };
}

// 深いお題（いちばん上の難易度）：探索しきれないので、サイコロを動かす手をいくつか選んで進め（消える手を優先）、
// 最後にできたお題を出す。ただし それより少ない手数（幅優先で確かめる）でできるものは出さない。手数の上限 = 見つけた手順の長さ
function walkGen(B, L) {
  const moves = MOVESETS[L.moves];
  let S = makeState(B.N, B.start, B.dice), path = '';
  const len = ri(L.depth[0], L.depth[1]);
  const found = {};
  for (let step = 1; step <= len; step++) {
    const cands = [];
    for (const [P, wpath] of walkable(S, moves)) for (let dir = 0; dir < 4; dir++) for (const [mode, dist] of moves) {
      const T = act(P, dir, mode, dist);
      if (T && T.moved) cands.push([T, wpath + DIRCH[dir] + MODECH[mode + ',' + dist] + '* ']);
    }
    if (!cands.length) return null;
    let pick;
    if (rnd() < 0.55) {
      let best = -1;
      for (const c of cands) { const sc = (c[0].sunk - S.sunk) * 2 + (c[0].maxChain - S.maxChain) * 5 + rnd(); if (sc > best) { best = sc; pick = c; } }
    } else pick = cands[Math.floor(rnd() * cands.length)];
    const prev = S;
    [S] = pick; path += pick[1];
    if (S.sunk > prev.sunk) {
      if (allSunk(S)) found.all ??= { depth: step, path };
      for (let c = 2; c <= S.maxChain; c++) found['chain' + c] ??= { depth: step, path };
      for (let m = 1; m <= S.sunk; m++) found['clear' + m] ??= { depth: step, path };
    }
    if (allSunk(S)) break;
  }
  for (const g of Object.keys(found)) if (!L.ok(g) || found[g].depth < L.depth[0]) delete found[g];
  if (!Object.keys(found).length) return null;
  // もっと少ない手数でできてしまうお題は外す
  const shallow = solve(B, { ...L, depth: [99, L.depth[0] - 1] });
  if (shallow.overflow) return null;
  for (const g of Object.keys(found)) if (shallow.found[g] || found[g].depth < L.depth[0]) delete found[g];
  return found;
}

// 解けたお題の中から、出すものを1つ選ぶ（同じ手数でもっと上のお題が取れるなら上を優先）
function pickGoal(found, L, B) {
  const cand = [];
  for (const [g, f] of Object.entries(found)) {
    if (f.depth < L.depth[0] || f.depth > L.depth[1]) continue;
    let w = 0;
    if (!L.ok(g)) continue;
    if (g === 'all') w = L.goals.all * (B.dice.length >= 4 ? 1.5 : 1);
    else if (g.startsWith('chain')) w = L.goals.chain * Number(g.slice(5)) / 2;
    else if (g.startsWith('clear')) { const m = Number(g.slice(5)); if (m < 2) continue; if (found['clear' + (m + 1)]?.depth === f.depth) continue; w = L.goals.clear; }
    else continue;
    // 同じ手数でもっと上のお題が達成できるなら、上のほうを出す
    if (g.startsWith('chain') && found['chain' + (Number(g.slice(5)) + 1)]?.depth === f.depth) continue;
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
const met = (S, g) => g === 'all' ? S.s.every((v) => v) : g.startsWith('chain') ? S.maxChain >= +g.slice(5) : S.sunk >= +g.slice(5);
const shift = (P, NN, ox, oz) => ({ ...P, N: NN, s: [P.s[0] + ox, P.s[1] + oz], d: P.d.split(' ').map((t) => `${+t[0] + ox}${+t[1] + oz}${t[2]}${t[3]}`).join(' ') });
// 答えの手順を再生して、お題を達成できるか
// 答えの手順どおりに動かして、お題を達成できるか確かめる
function solves(P) {
  let S = makeState(P.N, P.s, P.d.split(' ').map((t) => [+t[0], +t[1], orientOf(+t[2], +t[3])]));
  for (const t of P.a.split(' ').filter(Boolean)) {
    const [mode, dist] = KEY[t.slice(1).replace('*', '')];
    const T = act(S, 'urdl'.indexOf(t[0]), mode, dist);
    if (!T || !!T.moved !== t.endsWith('*')) return false;
    S = T;
  }
  return met(S, P.g);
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
