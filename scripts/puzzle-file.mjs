// お題のデータファイル（src/data/puzzles.js）の書き方。merge-puzzles.mjs・pad-puzzles.mjs が使う
// 並べる順：手数の少ない順（同じなら盤面の広さ・サイコロの数）
export const byMoves = (a, b) => (a.m - b.m) || (a.N - b.N) || (a.d.length - b.d.length);
// 同じ問題かを見分ける文字（サイコロの並び順は問わない）
export const puzzleKey = (p) => p.s + p.d.split(' ').sort().join(' ');
// out（難易度 → 問題の配列）をファイルの中身にする。how：作り方の説明、size：盤面の広さの説明
export const puzzleFile = (out, how, size) => `// お題解きの問題（${how}。手で書き換えないでください）
// 難易度 l1〜l10（${size}）。沈み始めたサイコロは、次にサイコロを動かす手が終わると消える
// N: 盤面の広さ / s: 始めの位置 [x,z] / d: サイコロ「x z 上の目 奥(↑)の目」/ g: お題（all 全部沈める・chainN Nチェイン・clearM M個沈める）/ m: サイコロを動かせる回数
// a: 答え（u↑ r→ d↓ l← ＋ s:Shift j:Space J:Shift+Space x:X X:Shift+X、* はサイコロが動く手）
export const PUZZLES = {
${Object.entries(out).map(([k, list]) => `  ${k}: [\n${list.map((p) => `    ${JSON.stringify(p)},\n`).join('')}  ],\n`).join('')}};
`;
