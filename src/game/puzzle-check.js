// お題の確かめ：答えの手順どおりに打って達成できるか（solves）と、小さい盤面を 8×8 の中へ置くこと（pad）
import { makeState, act, allSunk, ORIENT, orientOf } from './puzzle-sim.js';
import { diceText, parseDice, pzGoalMet, pzSteps } from './puzzle-data.js';

// 盤面を最低 8×8 に広げる：元の問題（4×4〜6×6）を 8×8 の中に置く。置く位置は真ん中を優先し、答えの手順がそのまま通る所を選ぶ。置けなければ null
export const MIN_N = 8; // お題の盤面の最低の広さ
// 問題の位置を (ox,oz) ずらして、広さ N の盤面に置く
const shift = (P, N, ox, oz) => ({ ...P, N, s: [P.s[0] + ox, P.s[1] + oz], d: diceText(parseDice(P.d).map((t) => ({ ...t, x: t.x + ox, z: t.z + oz }))) });
// S から T への手で、新しい連鎖が始まったか（1の目でないサイコロが1連鎖目として沈んだ）
const startsRun = (S, T) => T.sunk > S.sunk && T.s.some((v, i) => v && !S.s[i] && T.ch[i] === 1 && ORIENT[T.o[i]].t !== 1);
// 答えの手順どおりに動かして、お題を達成できるか確かめる
function solves(P) {
  let runs = 0, S = makeState(P.N, P.s, parseDice(P.d).map((t) => [t.x, t.z, orientOf(t.top, t.far)]));
  for (const { dir, mode, dist, dice } of pzSteps(P.a)) {
    const T = act(S, dir, mode, dist);
    if (!T || !!T.moved !== dice) return false;
    if (startsRun(S, T)) runs++;
    S = T;
  }
  return pzGoalMet(P, { all: allSunk(S), sunk: S.sunk, maxChain: S.maxChain, runs });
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
