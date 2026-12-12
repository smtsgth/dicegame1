// お題解きの盤面を最低 8×8 に広げる：node scripts/pad-puzzles.mjs [予備の問題.json...]
// 元の問題（4×4〜6×6）を 8×8 の盤面の中に置く。置く位置は真ん中を優先し、答えの手順がそのまま通り（壁で止まる手などは壁ぎわへ寄せる）
// お題を達成できる所を選ぶ。どこに置いても通らない問題は、予備の問題（同じ難易度・同じく 8×8 で通るもの）と入れ替える。
import fs from 'fs';
// ルールシミュレーター：ふだんは JavaScript 版（src/puzzle-sim.js）。SIM=ps で PureScript 版（purs/src/PuzzleSim.purs。
// 先に purs をビルドしておく）。どちらでも同じ問題ができる（PureScript 版は約4倍遅い）
const { makeState, act, orientOf } = process.env.SIM === 'ps' ? await import('./puzzle-sim.mjs') : await import('../src/puzzle-sim.js');
import { PUZZLES } from '../src/puzzles.js';

const MIN_N = 8;
const KEY = { '': ['normal', 2], s: ['special', 2], j: ['jump', 2], J: ['jump', 1], x: ['flip', 2], X: ['flip', 1] };
const met = (S, g) => g === 'all' ? S.s.every((v) => v) : g.startsWith('chain') ? S.maxChain >= +g.slice(5) : S.sunk >= +g.slice(5);
const shift = (P, NN, ox, oz) => ({ ...P, N: NN, s: [P.s[0] + ox, P.s[1] + oz], d: P.d.split(' ').map((t) => `${+t[0] + ox}${+t[1] + oz}${t[2]}${t[3]}`).join(' ') });
// 答えの手順を再生して、お題を達成できるか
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
function pad(P) {
  if (P.N >= MIN_N) return solves(P) ? P : null;
  const sp = MIN_N - P.N, c = sp / 2, cands = [];
  for (let oz = 0; oz <= sp; oz++) for (let ox = 0; ox <= sp; ox++) cands.push([ox, oz]);
  cands.sort((a, b) => (Math.abs(a[0] - c) + Math.abs(a[1] - c)) - (Math.abs(b[0] - c) + Math.abs(b[1] - c)) || a[1] - b[1] || a[0] - b[0]);
  for (const [ox, oz] of cands) { const Q = shift(P, MIN_N, ox, oz); if (solves(Q)) return Q; }
  return null;
}
const spare = {};
for (const f of process.argv.slice(2)) for (const [k, l] of Object.entries(JSON.parse(fs.readFileSync(f, 'utf8')))) (spare[k] ||= []).push(...l);
const out = {}, report = {};
for (const [k, list] of Object.entries(PUZZLES)) {
  const res = [], keys = new Set(list.map((p) => p.s + p.d.split(' ').sort().join(' ')));
  let replaced = 0;
  for (const P of list) {
    let Q = pad(P);
    while (!Q && spare[k]?.length) { const S = spare[k].shift(); if (keys.has(S.s + S.d.split(' ').sort().join(' '))) continue; Q = pad(S); if (Q) replaced++; }
    if (!Q) throw new Error(`${k}: 8×8 で通らない問題があり、予備も足りない`);
    res.push(Q);
  }
  res.sort((a, b) => (a.m - b.m) || (a.d.length - b.d.length));
  out[k] = res; report[k] = { count: res.length, replaced };
}
const body = '// お題解きの問題（scripts/gen-puzzles.mjs で生成し scripts/merge-puzzles.mjs でまとめ、scripts/pad-puzzles.mjs で 8×8 に広げたもの。手で書き換えないでください）\n' +
  '// 難易度 l1〜l10（盤面はすべて 8×8）。沈み始めたサイコロは、次にサイコロを動かす手が終わると消える\n' +
  '// N: 盤面の広さ / s: 始めの位置 [x,z] / d: サイコロ「x z 上の目 奥(↑)の目」/ g: お題（all 全部沈める・chainN Nチェイン・clearM M個沈める）/ m: サイコロを動かせる回数\n' +
  '// a: 答え（u↑ r→ d↓ l← ＋ s:Shift j:Space J:Shift+Space x:X X:Shift+X、* はサイコロが動く手）\n' +
  'export const PUZZLES = {\n' + Object.entries(out).map(([k, l]) => `  ${k}: [\n` + l.map((p) => '    ' + JSON.stringify(p) + ',').join('\n') + '\n  ],').join('\n') + '\n};\n';
fs.writeFileSync(new URL('../src/puzzles.js', import.meta.url), body);
console.log(JSON.stringify(report));
