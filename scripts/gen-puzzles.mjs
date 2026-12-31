// お題解きの問題を作る：node scripts/gen-puzzles.mjs > src/data/puzzles.js
// ランダムな盤面を作り、幅優先探索で各お題（全部沈める / Nチェイン / M個消す）の最短手数を求め、
// 手数 = サイコロを動かした回数（転がす・サイコロごとジャンプ・押す）。歩く・跳ぶ・飛び降りるは数えない。
// 難易度ごとの手数の範囲に入るものを選ぶ。答え（最短手順）も一緒に保存する。
// ルールシミュレーターは PureScript（purs/src/PuzzleSim.purs。窓口は scripts/puzzle-sim.mjs）。先に cd purs && npm run build でビルドしておく
import { LEVELS, setAll } from '../src/game/puzzle-gen.js';
import { setSeed } from '../src/game/puzzle-rand.js';
import { generateLevel } from '../src/game/puzzle-plan-gen.js';
import { byMoves } from './puzzle-file.mjs';

setSeed(Number(process.env.SEED || 20261209));
setAll(process.env.GOAL === 'all');
const COUNT = Number(process.env.COUNT || 200); // 難しさごとの問題の数

// 段階 → 作った問題
const out = {};
// 始めた時刻（進み具合に、かかった秒を出す）
const t0 = Date.now();
// 難しさごとに、ちがう問題が COUNT 問そろうまで作る
for (const L of LEVELS.filter((l) => !process.env.ONLY || l.key === process.env.ONLY)) {
  const list = [], keys = new Set();
  let tries = 0;
  while (list.length < COUNT) {
    tries++;
    const P = generateLevel(L); if (!P) continue;
    // サイコロの並び順だけがちがうものは、同じ問題とみなす
    const k = P.N + P.s.join(',') + P.d.split(' ').sort().join('|');
    if (keys.has(k)) continue;
    keys.add(k); list.push(P);
  }
  out[L.key] = list.sort(byMoves);
  // 作った数・試した数・目標と手数の散らばりを、画面（標準エラー）に出す
  console.error(L.key, list.length, 'tries', tries, ((Date.now() - t0) / 1000).toFixed(1) + 's',
    'goals', JSON.stringify(list.reduce((o, p) => (o[p.g] = (o[p.g] || 0) + 1, o), {})), 'moves', JSON.stringify(list.reduce((o, p) => (o[p.m] = (o[p.m] || 0) + 1, o), {})));
}
if (process.env.JSON) { console.log(JSON.stringify(out)); process.exit(0); }
console.log('// お題解きの問題（scripts/gen-puzzles.mjs で生成。手で書き換えないでください）');
console.log('// N: 盤面の広さ / s: 始めの位置 [x,z] / d: サイコロ「x z 上の目 奥の目」/ g: お題 / m: 手数（サイコロを動かす回数）/ a: 答え（u↑ r→ d↓ l← ＋ s:Shift j:Space J:Shift+Space x:X X:Shift+X、* はサイコロが動く手）');
console.log('export const PUZZLES = ' + JSON.stringify(out) + ';');
