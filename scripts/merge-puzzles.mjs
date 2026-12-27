// 生成した問題（難易度ごとの JSON）をまとめて src/data/puzzles.js にする：node scripts/merge-puzzles.mjs 出力先 入力.json...
import fs from 'fs';
import { byMoves, puzzleFile, puzzleKey } from './puzzle-file.mjs';

// 難しさ l1〜l10 ごとに、同じ問題を除きながら集める
const [outFile, ...inputs] = process.argv.slice(2);
// 段階 → 集めた問題
const out = Object.fromEntries(Array.from({ length: 10 }, (_, i) => ['l' + (i + 1), []]));
// もう入れた問題の印（段階・広さ・中身）
const seen = new Set();
// ファイルを順に読む
for (const f of inputs) {
  const j = JSON.parse(fs.readFileSync(f, 'utf8'));
  for (const [k, list] of Object.entries(j)) for (const p of list) {
    const key = k + p.N + puzzleKey(p);
    if (seen.has(key)) continue;
    seen.add(key); out[k].push(p);
  }
}
// 盤の広さがそろっているのを確かめ、手数の少ない順に 200 問まで
for (const k of Object.keys(out)) {
  if (new Set(out[k].map((p) => p.N)).size > 1) throw new Error(k + ': 盤面の広さがそろっていない');
  out[k] = out[k].sort(byMoves).slice(0, 200);
}
fs.writeFileSync(outFile, puzzleFile(out, 'scripts/gen-puzzles.mjs で生成し scripts/merge-puzzles.mjs でまとめたもの', '同じ難易度は同じ広さの盤面'));
console.log(Object.fromEntries(Object.entries(out).map(([k, l]) => [k, l.length])));
