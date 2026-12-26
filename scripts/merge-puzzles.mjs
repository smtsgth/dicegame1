// 生成した問題（難易度ごとの JSON）をまとめて src/data/puzzles.js にする：node scripts/merge-puzzles.mjs 出力先 入力.json...
import fs from 'fs';
const [outFile, ...inputs] = process.argv.slice(2);
const out = Object.fromEntries(Array.from({ length: 10 }, (_, i) => ['l' + (i + 1), []]));
const seen = new Set();
for (const f of inputs) {
  const j = JSON.parse(fs.readFileSync(f, 'utf8'));
  for (const [k, list] of Object.entries(j)) for (const p of list) {
    const key = k + p.N + p.s + p.d.split(' ').sort().join(' ');
    if (seen.has(key)) continue;
    seen.add(key); out[k].push(p);
  }
}
for (const k of Object.keys(out)) {
  if (new Set(out[k].map((p) => p.N)).size > 1) throw new Error(k + ': 盤面の広さがそろっていない');
  out[k].sort((a, b) => (a.m - b.m) || (a.N - b.N) || (a.d.length - b.d.length));
  out[k] = out[k].slice(0, 200);
}
const body = '// お題解きの問題（scripts/gen-puzzles.mjs で生成し scripts/merge-puzzles.mjs でまとめたもの。手で書き換えないでください）\n' +
  '// 難易度 l1〜l10（同じ難易度は同じ広さの盤面）。沈み始めたサイコロは、次にサイコロを動かす手が終わると消える\n' +
  '// N: 盤面の広さ / s: 始めの位置 [x,z] / d: サイコロ「x z 上の目 奥(↑)の目」/ g: お題（all 全部沈める・chainN Nチェイン・clearM M個沈める）/ m: サイコロを動かせる回数\n' +
  '// a: 答え（u↑ r→ d↓ l← ＋ s:Shift j:Space J:Shift+Space x:X X:Shift+X、* はサイコロが動く手）\n' +
  'export const PUZZLES = {\n' + Object.entries(out).map(([k, l]) => `  ${k}: [\n` + l.map((p) => '    ' + JSON.stringify(p) + ',').join('\n') + '\n  ],').join('\n') + '\n};\n';
fs.writeFileSync(outFile, body);
console.log(Object.fromEntries(Object.entries(out).map(([k, l]) => [k, l.length])));
