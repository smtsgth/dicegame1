// お題解きの盤面を最低 8×8 に広げる：node scripts/pad-puzzles.mjs [予備の問題.json...]
// 元の問題（4×4〜6×6）を 8×8 の盤面の中に置く。置く位置は真ん中を優先し、答えの手順がそのまま通り（壁で止まる手などは壁ぎわへ寄せる）
// お題を達成できる所を選ぶ。どこに置いても通らない問題は、予備の問題（同じ難易度・同じく 8×8 で通るもの）と入れ替える。
import fs from 'fs';
// ルールシミュレーターは PureScript（purs/src/PuzzleSim.purs。窓口は scripts/puzzle-sim.mjs）。先に cd purs && npm run build でビルドしておく
import { MIN_N, pad } from '../src/game/puzzle-check.js';
import { PUZZLES } from '../src/data/puzzles.js';
import { byMoves, puzzleFile, puzzleKey } from './puzzle-file.mjs';

const spare = {}; // 予備の問題（引数の JSON から）
for (const f of process.argv.slice(2)) for (const [k, l] of Object.entries(JSON.parse(fs.readFileSync(f, 'utf8')))) (spare[k] ||= []).push(...l);
// 広げた問題と、段階ごとの数・入れ替えた数
const out = {}, report = {};
for (const [k, list] of Object.entries(PUZZLES)) {
  const res = [], keys = new Set(list.map(puzzleKey));
  let replaced = 0;
  for (const P of list) {
    // 広げると答えが通らなくなる問題は、予備と入れ替える
    let Q = pad(P);
    while (!Q && spare[k]?.length) {
      const S = spare[k].shift(); if (keys.has(puzzleKey(S))) continue;
      Q = pad(S); if (Q) replaced++;
    }
    if (!Q) throw new Error(`${k}: 8×8 で通らない問題があり、予備も足りない`);
    res.push(Q);
  }
  res.sort(byMoves);
  out[k] = res; report[k] = { count: res.length, replaced };
}
// puzzles.js の頭に書く、作り方の説明
const how = 'scripts/gen-puzzles.mjs で生成し scripts/merge-puzzles.mjs でまとめ、scripts/pad-puzzles.mjs で 8×8 に広げたもの';
fs.writeFileSync(new URL('../src/data/puzzles.js', import.meta.url), puzzleFile(out, how, '盤面はすべて 8×8'));
console.log(JSON.stringify(report));
