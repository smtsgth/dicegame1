// 先読みの評価の係数（src/data/nn-weights.js の DEFAULT_W。--depth が DEEP_DEPTH 以上なら DEEP_W）を、CEM（クロスエントロピー法）で調整する。
// 毎世代、今の分布（項目ごとの平均と広がり）から候補を引き、同じ種の試合で比べて、上位の平均へ分布を寄せる。
// 種は世代ごとに変えるので、特定の盤面に合わせ込みにくい。比べる値は「NN の得点 − 0.5 × CPU の平均」。
// 終わったら、最後の 6 世代の平均を、調整に使っていない種で今の係数と比べて、係数の行を表示する（ソースは書き換えない）。
// 使い方：node scripts/nn-tune.mjs [--gens 18] [--pop 16] [--elite 5] [--games 100] [--depth 2] [--cfg JSON]
//                                  [--validate 400] [--out 途中結果のファイル] [--resume] [--net 重みのファイル] [--workers 数]
//   --cfg    調整中の読み方や相手を変える（例 {"width":32} や {"level":"hard"}。w は使えない。係数は調整の対象なので）
//   --out    世代ごとの途中結果（無指定は一時フォルダの nn-tune.json）。--resume で、その続きの世代から回せる
// 時間の目安（4 コア・深さ 2）：1 世代 約 4 分、18 世代で 1 時間強。
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { parseArgs } from 'node:util';
import { DEEP_DEPTH, DEEP_W, DEFAULT_W } from '../src/game/nn-sim.js';
import { checkCfg, createPool, pairedDiff } from './nn-pool.mjs';

const { values: a } = parseArgs({ options: {
  gens: { type: 'string', default: '18' }, pop: { type: 'string', default: '16' }, elite: { type: 'string', default: '5' },
  games: { type: 'string', default: '100' }, depth: { type: 'string', default: '2' }, cfg: { type: 'string', default: '{}' },
  validate: { type: 'string', default: '400' }, out: { type: 'string', default: join(tmpdir(), 'nn-tune.json') },
  resume: { type: 'boolean', default: false }, net: { type: 'string' }, workers: { type: 'string' },
} });
const gens = Number(a.gens), pop = Number(a.pop), elite = Math.min(Number(a.elite), Number(a.pop)), games = Number(a.games); // 世代の数・1世代の案の数・残す案の数・1案の試合の数
let cfg;
try { // 書き間違いは、試合を始める前に止める
  const extra = JSON.parse(a.cfg);
  if (extra.w) throw new Error('w は指定できません（係数は調整の対象です）');
  cfg = await checkCfg({ depth: Number(a.depth), ...extra });
} catch (e) { console.error(`--cfg ${a.cfg}：${e.message}`); process.exit(1); }
// 調整するのは、指定の手数の先読みで実際に使う係数
const [wName, startW] = cfg.depth >= DEEP_DEPTH ? ['DEEP_W', DEEP_W] : ['DEFAULT_W', DEFAULT_W];
const keys = Object.keys(startW); // 調整する係数の名前
// 最初の広がり（項目ごと）。ここに無い項目は、今の値の半分（最低 0.3）
const STD0 = { sunk: 1.5, chain: 2, phi: 0.5, pairs: 1.5, near: 0.03, held: 0.3, pts: 0.3, phi2: 0.5, d1: 0.5, nd1: 0.05, heldfit: 0.5, link: 0.5, stack: 0.3 };
const std0 = keys.map((k) => STD0[k] ?? Math.max(0.3, Math.abs(startW[k]) * 0.5)); // はじめの散らばり（表に無い係数は、値の半分）
const toW = (v) => Object.fromEntries(keys.map((k, i) => [k, Number(v[i].toFixed(4))])); // 数の列 → 係数の名前つきの形
const gauss = () => Math.sqrt(-2 * Math.log(Math.random() || 1e-9)) * Math.cos(2 * Math.PI * Math.random()); // 平均 0・ばらつき 1 の乱数（正規分布）
const score = (r) => r.nn - 0.5 * r.cpu; // 比べる値：自分の点から、相手の平均の半分を引く

// mean 今の案の真ん中・std 係数ごとの広がり・history 世代ごとの記録・g0 始める世代
let mean = keys.map((k) => startW[k]), std = std0.slice(), history = [], g0 = 0;
// 前の続きから（--resume）
if (a.resume && existsSync(a.out)) {
  const o = JSON.parse(readFileSync(a.out, 'utf8'));
  mean = keys.map((k) => o.mean[k] ?? startW[k]); std = keys.map((k, i) => o.std[k] ?? std0[i]); history = o.history; g0 = history.length;
  console.log(`${a.out} の ${g0} 世代の続きから`);
}
// 試合を並列に回す係
const pool = await createPool({ ...(a.net && { net: a.net }), ...(a.workers && { workers: Number(a.workers) }) });
// 上位の重み（順位が上ほど大きい）
const lw = Array.from({ length: elite }, (_, i) => Math.log(elite + 0.5) - Math.log(i + 1)), lws = lw.reduce((s, x) => s + x, 0);
for (let g = g0; g < gens; g++) {
  // 同じ世代の案どうしは、同じ種の試合で比べる
  const seeds = Array.from({ length: games }, (_, i) => 300000 + g * 1000 + i);
  const cands = [mean.slice(), ...Array.from({ length: pop - 1 }, () => mean.map((m, i) => m + std[i] * gauss()))]; // 0 番は今の平均
  const rs = await Promise.all(cands.map((c) => pool.evaluate({ ...cfg, w: toW(c) }, seeds)));
  // よい順に並べ、上位 elite 個の重み付きの平均を、次の世代の真ん中にする
  const ranked = cands.map((c, i) => ({ c, s: score(rs[i]) })).sort((x, y) => y.s - x.s);
  const top = ranked.slice(0, elite);
  const next = mean.map((_, k) => top.reduce((s, t, i) => s + lw[i] * t.c[k], 0) / lws);
  // 広がりは、上位が前の平均からどれだけ離れたかで決め直す（前の値も少し残し、0 にはしない）
  std = std.map((old, k) => Math.max(0.15 * std0[k], 0.7 * Math.sqrt(top.reduce((s, t, i) => s + lw[i] * (t.c[k] - mean[k]) ** 2, 0) / lws) + 0.3 * old));
  mean = next;
  history.push({ mean: toW(mean), base: Math.round(score(rs[0])), best: Math.round(top[0].s), avg: Math.round(ranked.reduce((s, x) => s + x.s, 0) / pop) });
  writeFileSync(a.out, JSON.stringify({ mean: toW(mean), std: toW(std), history, cfg }));
  const h = history[g];
  console.log(`世代 ${g + 1}/${gens}  前の平均 ${h.base}（NN ${Math.round(rs[0].nn)} / CPU ${Math.round(rs[0].cpu)}）  最良 ${h.best}  全体の平均 ${h.avg}`);
}
if (!history.length) { console.log('調整する世代がありません'); await pool.close(); process.exit(1); }
// 最後の 6 世代の平均（1 世代ぶんの平均より、ばらつきが小さい）を、今の係数と比べる
const last = history.slice(-6).map((h) => h.mean);
// found 調整した係数（有効数字4桁）、vseeds 確かめる試合の種（調整に使った種と重ならない番号）
const found = Object.fromEntries(keys.map((k) => [k, Number((last.reduce((s, m) => s + m[k], 0) / last.length).toPrecision(4))]));
const vseeds = Array.from({ length: Number(a.validate) }, (_, i) => 400000 + i);
// 調整に使った試合では良く見えすぎるので、別の試合で確かめる
console.log(`\n調整に使っていない種の ${vseeds.length} 試合で、今の係数と比べます`);
// now 今の係数・tuned 調整した係数 の成績。d NN の得点の差、sc 比べる値の差
const now = await pool.evaluate(cfg, vseeds), tuned = await pool.evaluate({ ...cfg, w: found }, vseeds);
const d = pairedDiff(now, tuned), sc = pairedDiff(now, tuned, (x) => x[0] - 0.5 * x[1]);
const show = (name, r) => console.log(`  ${name}  NN ${Math.round(r.nn)}  CPU平均 ${Math.round(r.cpu)}  1位 ${r.wins}/${r.n}`);
show('今の係数  ', now);
show('調整した係数', tuned);
console.log(`  NN得点の差 ${Math.round(d.mean)} ±${Math.round(d.se)}／比べる値の差 ${Math.round(sc.mean)} ±${Math.round(sc.se)}（±の 2 倍より小さければ、ばらつきと見分けがつかない）`);
console.log(`\n良ければ src/data/nn-weights.js の ${wName} を次の行にする：\nexport const ${wName} = { ${keys.map((k) => `${k}: ${found[k]}`).join(', ')} };`);
await pool.close();
