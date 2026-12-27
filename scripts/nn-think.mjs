// 先読み 1 回にかかる時間を測る：実際の試合の局面で、設定ごとに plan() の時間を計る。
// 使い方：node scripts/nn-think.mjs [--cfg 深さ:幅]... [--games 6] [--every 4]
//   --cfg    測る設定（何個でも。無指定は、今の標準と、ほかの深さ）
//   --every  何回の思考ごとに 1 回測るか（全部測ると時間がかかる）
// 表の時間はこのマシンの Node でのもの。スマートフォンのブラウザでは、ふつうもっと遅い。
import { readFileSync } from 'node:fs';
import { parseArgs } from 'node:util';
import { playGame } from '../src/app/selfplay.js';
import { brain, setBrain } from '../src/game/nn.js';
import { plan, searchCfg } from '../src/game/nn-search.js';
import { netFromB64 } from '../src/game/weights-io.js';
import { DEFAULT_NET } from './nn-pool.mjs';

const { values: a } = parseArgs({ options: { cfg: { type: 'string', multiple: true }, games: { type: 'string', default: '6' }, every: { type: 'string', default: '4' } } });
// w ゲームで使っている幅。--cfg を書かなければ、この幅で 2〜4 手を測る
const w = searchCfg.width;
const cfgs = (a.cfg || [`2:${w}`, `3:${w}`, `4:${w}`]).map((c) => c.split(':').map(Number)); // [深さ, 幅] の一覧
setBrain(netFromB64(JSON.parse(readFileSync(DEFAULT_NET, 'utf8')).st));
// 考えるたびに呼ばれる所（brain.probe）で、設定ごとの時間を測る。every 回に1回だけ
const times = cfgs.map(() => []), every = Number(a.every);
// n 考えた回数
let n = 0;
brain.probe = (c) => {
  if (n++ % every) return;
  cfgs.forEach(([depth, width], i) => { const t = performance.now(); plan(c, depth, width); times[i].push(performance.now() - t); });
};
// ふつうの試合を回して、実際に出てくる局面で測る
for (let g = 0; g < Number(a.games); g++) playGame({ kind: 'eval', level: 'normal', seed: 300 + g, depth: 2 });
brain.probe = null;
const q = (s, p) => s[Math.min(s.length - 1, Math.floor(s.length * p))]; // 小さい順に並べた列の、割合 p の所
console.log('深さ:幅  局面の数  平均  中央値  95%  最大（ミリ秒）');
cfgs.forEach(([depth, width], i) => {
  const s = times[i].sort((x, y) => x - y), mean = s.reduce((t, x) => t + x, 0) / s.length;
  console.log(`${depth}:${width}  ${s.length}  ${mean.toFixed(2)}  ${q(s, 0.5).toFixed(2)}  ${q(s, 0.95).toFixed(2)}  ${q(s, 1).toFixed(1)}`);
});
