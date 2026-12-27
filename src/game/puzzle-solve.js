// お題の専用ソルバー：盤面から、各お題（全部消す／Nチェイン／M個消す）の最短手数と答えを幅優先探索で求める（solve）
// 答えの手順の書き方：u↑ r→ d↓ l←、続く文字でやり方（s 押す・j 2マス跳ぶ・J 1マス跳ぶ・x/X サイコロごと）、* は最後にサイコロが動いた手
import { makeState, act, actAt, MOVESETS, diceKey, allSunk } from './puzzle-sim.js';
import { PZ_KEY } from '../data/puzzle-levels.js';
import { DIRS } from './constants.js';

// 手の文字：方向（DIRCH）とやり方（MODECH：「やり方,距離」→ 文字。読み方の表 PZ_KEY の逆引き）
const DIRCH = 'urdl'; // ↑→↓←
// 動き方と距離 → 答えの文字（PZ_KEY の逆引き）
const MODECH = Object.fromEntries(Object.entries(PZ_KEY).map(([ch, [mode, dist]]) => [`${mode},${dist}`, ch]));

// 今の位置から、サイコロを動かさずに行ける所（と、そこまでの道順）
export function walkable(S, moves) {
  // サイコロを動かさずに行ける所を全部たどる。path は、そこへ行くまでの手の文字
  const res = [[S, '']], seen = new Set([S.cx * 16 + S.cz]);
  for (let q = 0; q < res.length; q++) {
    const [P, path] = res[q];
    for (let dir = 0; dir < 4; dir++) for (const [mode, dist] of moves) {
      const T = act(P, dir, mode, dist);
      if (!T || T.moved) continue; // サイコロが動く手は、ここでは数えない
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
  const free = (x, z) => x >= 0 && z >= 0 && x < N && z < N && S.cell[z * N + x] === 0; // 何も無いマスか
  for (let i = 0; i < S.x.length; i++) {
    if (S.s[i] !== 0) continue;
    const x = S.x[i], z = S.z[i];
    for (let dir = 0; dir < 4; dir++) {
      const [dx, dz] = DIRS[dir];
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
export function goalsOf(S) {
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
  // 1手ずつ深くしながら全部調べる（幅優先）。先に見つかった手数が、その目標の最短
  const found = {}; let frontier = [root], nodes = 0;
  const note = (from, S, depth, node) => { if (S.sunk > from.sunk) for (const g of goalsOf(S)) found[g] ??= { depth, node }; }; // 目標ができたら、最初の1回だけ覚える
  for (let depth = 1; depth <= L.depth[1] && frontier.length; depth++) {
    const next = [], last = depth === L.depth[1];
    for (const node of frontier) {
      const kids = expand(node, last); if (!kids) continue;
      for (const kid of kids) {
        note(node.S, kid.S, depth, kid);
        if (!last && !allSunk(kid.S)) next.push(kid);
      }
      // 広がりすぎたらあきらめる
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
export function eachMove(W, moves, f) {
  for (const [P, wpath] of W) for (let dir = 0; dir < 4; dir++) for (const [mode, dist] of moves) {
    const T = act(P, dir, mode, dist);
    if (T && T.moved) f(T, wpath + moveText(dir, mode, dist));
  }
}
// 手の一覧 acts を、歩く道も含めた答えの文字にする
export function pathOf(S0, acts, moves) {
  // 道順を、実際に動かしてたどり直す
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
