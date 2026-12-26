// お題解きの問題を作る：node scripts/gen-puzzles.mjs > src/data/puzzles.js
// ランダムな盤面を作り、幅優先探索で各お題（全部沈める / Nチェイン / M個消す）の最短手数を求め、
// 手数 = サイコロを動かした回数（転がす・サイコロごとジャンプ・押す）。歩く・跳ぶ・飛び降りるは数えない。
// 難易度ごとの手数の範囲に入るものを選ぶ。答え（最短手順）も一緒に保存する。
// ルールシミュレーターは PureScript（purs/src/PuzzleSim.purs。窓口は scripts/puzzle-sim.mjs）。先に cd purs && npm run build でビルドしておく
import { LEVELS, generateOne, pad, setAll, setSeed } from '../src/game/puzzle-gen.js';

setSeed(Number(process.env.SEED || 20261209));
setAll(process.env.GOAL === 'all');
const COUNT = Number(process.env.COUNT || 200);

const out = {};
const t0 = Date.now();
for (const L of LEVELS.filter((l) => !process.env.ONLY || l.key === process.env.ONLY)) {
  const list = [], keys = new Set();
  let tries = 0;
  while (list.length < COUNT) {
    tries++;
    const P = generateOne(L); if (!P) continue;
    const k = P.N + P.s.join(',') + P.d.split(' ').sort().join('|');
    if (keys.has(k)) continue;
    keys.add(k); list.push(P);
  }
  // 手数の少ない順（同じなら盤面の広さ・サイコロの数）に並べる
  list.sort((a, b) => (a.m - b.m) || (a.N - b.N) || (a.d.length - b.d.length));
  out[L.key] = list;
  console.error(L.key, list.length, 'tries', tries, ((Date.now() - t0) / 1000).toFixed(1) + 's',
    'goals', JSON.stringify(list.reduce((o, p) => (o[p.g] = (o[p.g] || 0) + 1, o), {})), 'moves', JSON.stringify(list.reduce((o, p) => (o[p.m] = (o[p.m] || 0) + 1, o), {})));
}
if (process.env.JSON) { console.log(JSON.stringify(out)); process.exit(0); }
console.log('// お題解きの問題（scripts/gen-puzzles.mjs で生成。手で書き換えないでください）');
console.log('// N: 盤面の広さ / s: 始めの位置 [x,z] / d: サイコロ「x z 上の目 奥の目」/ g: お題 / m: 手数（サイコロを動かす回数）/ a: 答え（u↑ r→ d↓ l← ＋ s:Shift j:Space J:Shift+Space x:X X:Shift+X、* はサイコロが動く手）');
console.log('export const PUZZLES = ' + JSON.stringify(out) + ';');
