// ニューラルCPUの強さを測る：NN の席 1 つと通常CPU 3 つの試合を、決まった乱数の種で回して、得点と 1 位の回数を出す。
// 4 人戦なので、強さが同じなら 1 位は 25% 前後になる。
// 使い方：node scripts/nn-eval.mjs [--games 400] [--seed 500000] [--cfg JSON]... [--net 重みのファイル] [--workers 数]
//   --cfg  比べる設定（何個でも。1 個目が基準で、2 個目以降には、同じ種での得点の差も出す。無指定は、今の標準の設定だけ）
//          depth 先読みの手数（無指定は 2）／mix 先読みで決まらない時に、重みではなく通常CPUの考え方で動く（true。無指定は false）
//          width・band・rival（相手の手を読む強さ）など読み方（src/game/nn-search.js の searchCfg）
//          w 評価の係数の一部（例 {"w":{"chain":3}}）／level 相手の強さ（easy・normal・hard・oni・tatsujin）
//          nnLevel NN の席の強さ（考える時間などが変わる。無指定は level と同じ）
//          ai CPU の細かい設定（level のプリセットに上書きして全員の席にかける。値を指定した項目は「無効」が外れる。
//             例 {"level":"oni","ai":{"delay":0,"trick":false}}）
//   例：node scripts/nn-eval.mjs --cfg '{"depth":4,"width":8,"band":0.25}' --cfg '{}'
//       node scripts/nn-eval.mjs --cfg '{"level":"oni"}' --cfg '{"level":"oni","nnLevel":"normal"}'
// 時間の目安（4 コア）：深さ 2 で 400 試合が 1 分ほど。差が ± の 2 倍より小さければ、ばらつきと見分けがつかない。
import { parseArgs } from 'node:util';
import { checkCfg, createPool, pairedDiff } from './nn-pool.mjs';

const { values: a } = parseArgs({ options: {
  games: { type: 'string', default: '400' }, seed: { type: 'string', default: '500000' },
  cfg: { type: 'string', multiple: true, default: ['{}'] }, net: { type: 'string' }, workers: { type: 'string' },
} });
const seeds = Array.from({ length: Number(a.games) }, (_, i) => Number(a.seed) + i); // どの設定も同じ種の試合で比べる
const cfgs = [];
for (const c of a.cfg) { // 書き間違いは、試合を始める前に止める
  try { cfgs.push(await checkCfg(JSON.parse(c))); } catch (e) { console.error(`--cfg ${c}：${e.message}`); process.exit(1); }
}
const pool = await createPool({ ...(a.net && { net: a.net }), ...(a.workers && { workers: Number(a.workers) }) }); // 並列に回す係
const sign = (x) => (x >= 0 ? `+${Math.round(x)}` : `${Math.round(x)}`); // ＋・− を付けた数
let first = null; // 最初の設定の結果（2つ目からは、これとの差を出す）
console.log(`${seeds.length} 試合ずつ（種 ${seeds[0]}〜）。NN得点 ±標準誤差`);
for (const [i, cfg] of cfgs.entries()) {
  const r = await pool.evaluate(cfg, seeds);
  // 1行に、得点と誤差・CPU の平均・1位になった割合を並べる。2つ目からは、最初の設定との差も
  let line = `${i + 1}: ${a.cfg[i].padEnd(36)} NN ${Math.round(r.nn)} ±${Math.round(r.se)}  CPU平均 ${Math.round(r.cpu)}  1位 ${r.wins}/${r.n}（${Math.round((100 * r.wins) / r.n)}%）  ${Math.round(r.msGame)}ms/試合`;
  if (first) { const d = pairedDiff(first, r); line += `  差 ${sign(d.mean)} ±${Math.round(d.se)}`; }
  first ||= r;
  console.log(line);
}
await pool.close();
