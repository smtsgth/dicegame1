// もとの JavaScript 版（src/puzzle-sim.js。コミット 518da37 まで）と PureScript 版（purs/src/PuzzleSim.purs をコンパイルした output/PuzzleSim）の動きが同じかを確かめる
//   node purs/test/compare.mjs [乱数で試す回数]
import * as J from './ref/puzzle-sim.js';
import * as P from '../output/PuzzleSim/index.js';
import { PUZZLES } from '../../src/data/puzzles.js';

let fails = 0; // 違った数
// 失敗を数えて、最初の10個だけ表示する
const fail = (msg) => { if (fails++ < 10) console.log('NG', msg); };
// 盤面を比べやすい形に
const normJ = (S) => S && { cx: S.cx, cz: S.cz, cell: [...S.cell], x: [...S.x], z: [...S.z], o: [...S.o], s: [...S.s], ch: [...S.ch], sunk: S.sunk, maxChain: S.maxChain, ones: S.ones, moved: !!S.moved };
// 比べやすいように盤面を同じ形にする
const normP = (S) => S && { cx: S.cx, cz: S.cz, cell: S.cell, x: S.x, z: S.z, o: S.o, s: S.s, ch: S.ch, sunk: S.sunk, maxChain: S.maxChain, ones: S.ones, moved: S.moved };
// JSON で同じか比べる
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

// 1. 24通りの向き
if (!same(J.ORIENT, P.orient)) fail('ORIENT');
for (let t = 1; t <= 6; t++) for (let n = 1; n <= 6; n++) if ((J.orientOf(t, n) ?? null) !== P.orientOfJs(t)(n)) fail(`orientOf ${t}${n}`);
if (!same(J.MOVESETS.all.map(([mode, dist]) => ({ mode, dist })), P.movesets.all)) fail('MOVESETS');

// 2. お題を全部、答えの手順どおりに打って比べる
const KEY = { '': ['normal', 2], s: ['special', 2], j: ['jump', 2], J: ['jump', 1], x: ['flip', 2], X: ['flip', 1] };
let puzzles = 0, steps = 0; // お題の数・比べた手の数
for (const [lv, list] of Object.entries(PUZZLES)) for (const [k, Q] of list.entries()) {
  const dice = Q.d.split(' ').map((t) => [+t[0], +t[1], J.orientOf(+t[2], +t[3])]);
  let a = J.makeState(Q.N, Q.s, dice), b = P.makeState(Q.N)(Q.s)(dice);
  for (const t of Q.a.split(' ').filter(Boolean)) {
    const [mode, dist] = KEY[t.slice(1).replace('*', '')], dir = 'urdl'.indexOf(t[0]);
    a = J.act(a, dir, mode, dist); b = P.actJs(b)(dir)(mode)(dist); steps++;
    if (!same(normJ(a), normP(b))) { fail(`${lv}#${k} ${t}`); break; }
    if (J.diceKey(a) !== P.diceKey(b)) fail(`${lv}#${k} diceKey`);
  }
  if (J.allSunk(a) !== P.allSunk(b)) fail(`${lv}#${k} allSunk`);
  puzzles++;
}

// 3. 乱数の盤面で、ありとあらゆる手を打って比べる（できない手も含めて null になるかまで）
let seed = 12345;
// mulberry32（毎回同じ並びになる乱数）
const rnd = (n) => { seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return Math.floor((((t ^ (t >>> 14)) >>> 0) / 4294967296) * n); };
const RUNS = +(process.argv[2] || 3000); // 乱数で試す回数
let rsteps = 0, rmoved = 0, rsunk = 0; // 打った手・サイコロが動いた手・沈んだ手の数
for (let r = 0; r < RUNS; r++) {
  const N = 4 + rnd(5), cnt = 2 + rnd(Math.min(14, N * N - 2)), used = new Set(), dice = [];
  while (dice.length < cnt) { const x = rnd(N), z = rnd(N); if (used.has(x + ',' + z)) continue; used.add(x + ',' + z); dice.push([x, z, rnd(24)]); }
  const start = [rnd(N), rnd(N)];
  let a = J.makeState(N, start, dice), b = P.makeState(N)(start)(dice);
  for (let k = 0; k < 40; k++) {
    const [mode, dist] = J.MOVESETS.all[rnd(6)], dir = rnd(4);
    const a2 = J.act(a, dir, mode, dist), b2 = P.actJs(b)(dir)(mode)(dist);
    rsteps++;
    if (!same(normJ(a2), normP(b2))) { fail(`乱数 ${r}-${k} ${mode}${dist} ${dir}`); break; }
    // 生き物の位置を変えて打つ（actAt）：位置だけ変えた写しで打つのと同じか
    const px = rnd(N), pz = rnd(N);
    const a3 = J.act({ ...a, cx: px, cz: pz, cell: a.cell.slice(), x: a.x.slice(), z: a.z.slice(), o: a.o.slice(), s: a.s.slice(), ch: a.ch.slice() }, dir, mode, dist);
    if (!same(normJ(a3), normP(P.actAtJs(b)(px)(pz)(dir)(mode)(dist)))) { fail(`乱数 actAt ${r}-${k} ${mode}${dist} ${dir}`); break; }
    if (a2) { if (a2.moved) rmoved++; a = a2; b = b2; if (J.diceKey(a) !== P.diceKey(b)) { fail(`乱数 ${r}-${k} diceKey`); break; } }
  }
  rsunk += a.sunk;
}
console.log(JSON.stringify({ puzzles, steps, randomBoards: RUNS, randomSteps: rsteps, diceMoved: rmoved, diceSunk: rsunk, fails }));
process.exit(fails ? 1 : 0);
