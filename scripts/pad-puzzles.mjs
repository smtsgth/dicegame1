// お題解きの盤面を最低 8×8 に広げる：node scripts/pad-puzzles.mjs [予備の問題.json...]
// 元の問題（4×4〜6×6）を 8×8 の盤面の中に置く。置く位置は真ん中を優先し、答えの手順がそのまま通り（壁で止まる手などは壁ぎわへ寄せる）
// お題を達成できる所を選ぶ。どこに置いても通らない問題は、予備の問題（同じ難易度・同じく 8×8 で通るもの）と入れ替える。
import fs from 'fs';
// ルールシミュレーターは PureScript（purs/src/PuzzleSim.purs。窓口は scripts/puzzle-sim.mjs）。先に cd purs && npm run build でビルドしておく
import { MIN_N, pad } from '../src/game/puzzle-gen.js';
import { PUZZLES } from '../src/data/puzzles.js';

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
fs.writeFileSync(new URL('../src/data/puzzles.js', import.meta.url), body);
console.log(JSON.stringify(report));
