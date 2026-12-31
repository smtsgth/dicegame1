// CPU の思考ルーチン（purs/src/AI.purs の think。入口は AI/Js.purs）が、記録しておいた答え（ai-golden.json）と同じ手を選ぶかを確かめる
//   node purs/test/check-ai.mjs [試す盤面の数（最大は記録した数）]
// 答えは、JavaScript 版の think（PureScript へ移す前の src/ai.js。git の履歴にある）で記録したもの。
// 乱数の盤面・生き物・性格を作って続けて6手ずつ考えさせ、選んだ手・覚えていること（履歴・目標・気まぐれの残りなど）・
// 計測・乱数の種を盤面ごとにまとめて比べる。
//   node purs/test/check-ai.mjs --record … 今の思考ルーチンの答えで記録し直す（考え方をわざと変えたとき）
//   AI_BIG=1 AI_LEVEL=oni node purs/test/check-ai.mjs 150 … 広い盤面・強さ「おに」で速さだけを測る（答えとは比べない）
import { readFileSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import * as Js from '../output/AI.Js/index.js';
import * as Types from '../output/AI.Types/index.js';
import { makeWorld, makeParams, ri, conv, jsWorld } from './world.mjs';

const golden = JSON.parse(readFileSync(new URL('./ai-golden.json', import.meta.url), 'utf8')); // 記録した正解
const bench = !!(process.env.AI_BIG || process.env.AI_LEVEL); // 速さだけを測るか
const RECORD = process.argv.includes('--record'); // 記録し直すか
const RUNS = RECORD ? golden.boards : Math.min(+(process.argv[2] || golden.boards), bench ? Infinity : golden.boards); // 試す盤面の数
// 結果を短い指紋にして、記録した答え（ai-golden.json）と比べる
const hash = (s) => createHash('sha1').update(s).digest('hex').slice(0, 12);

// 1回の思考の結果を1行に（記録した時と同じ形）
export const line = (move, mind, modes, think, explore, seed) => JSON.stringify([
  move ? { dir: move.dir, mode: move.mode, dist: move.dist ?? null } : null,
  { hist: mind.hist, target: mind.target ?? null, planned: mind.planned, lastFlip: mind.lastFlip, whimLeft: mind.whimLeft, next: mind.next ?? null },
  Object.entries(modes).sort(), think, explore, seed]);

let fails = 0, thinks = 0, moves = 0, tPS = 0; // 違った数・考えた回数・手が出た回数・かかった時間
// 始めた時刻
const t0 = Date.now();
for (let r = 0; r < RUNS; r++) {
  const { G, me } = makeWorld();
  const p = makeParams();
  const seed = 1 + ri(0x7ffffffe);
  let ctx = { seed, mind: Types.emptyMind, stats: Types.emptyStats };
  const lines = [];
  // 続けて何手か考える（覚えていることを持ち越す）。行き先が盤面の中なら、そこへ移って次を考える
  for (let k = 0; k < 6; k++) {
    ctx = { ...ctx, stats: Types.emptyStats };
    const t = performance.now();
    const res = Js.thinkJs(jsWorld(G, me))({ x: me.x, z: me.z, held: conv(me.held) })(p)(ctx);
    tPS += performance.now() - t;
    ctx = res.ctx;
    thinks++;
    if (res.move) moves++;
    const mind = Js.mindJs(ctx);
    lines.push(line(res.move, mind, Object.fromEntries(Js.modesJs(ctx).map((o) => [o.key, o.n])), ctx.stats.think, ctx.stats.explore, ctx.seed));
    // 次に行くつもりのマスへ動かして、続きを考えさせる
    const nx = mind.next;
    if (nx && G.inBounds(nx[0], nx[1]) && !G.creatureAt(nx[0], nx[1], me)) { me.x = nx[0]; me.z = nx[1]; }
  }
  // 速さを測るだけの時は比べない。記録し直す時は書き込み、ふだんは記録と比べる
  if (bench) continue;
  // 答えは盤面ごとの sha1 で持つ。違った時は、中身を残してある盤面だけ、何手目が違うかを出す
  const text = lines.join('\n');
  if (RECORD) { golden.hashes[r] = hash(text); if (r in golden.full) golden.full[r] = text; continue; }
  if (hash(text) !== golden.hashes[r]) {
    if (fails++ < 10) {
      console.log(`NG 盤面${r}`);
      const want = golden.full[r];
      if (want) { const w = want.split('\n'); lines.forEach((l, k) => { if (l !== w[k]) console.log(`  ${k}手目\n    答え ${w[k]}\n    今   ${l}`); }); }
    }
  }
}
if (RECORD) {
  golden.note = 'PureScript 版の think で記録した答え（もとは JavaScript 版。「連鎖に1つずつ繋ぐ」をなくし、遠い手の割り引き・狙いの続けやすさ・狙いの無い持ち上げをやめた時、着く前に沈みきる連鎖を追わない・見込みの低い持ち上げをしない・すぐ戻る手を控えるようにした時に記録し直した）。盤面ごとに6手の結果の sha1（先頭12文字）。先頭の盤面は中身も（違った時に見比べる用）';
  writeFileSync(new URL('./ai-golden.json', import.meta.url), JSON.stringify(golden));
}
console.log(JSON.stringify({ boards: RUNS, thinks, moves, sec: (Date.now() - t0) / 1000, msPerThink: +(tPS / thinks).toFixed(3), fails: bench ? null : fails }));
process.exit(fails ? 1 : 0);
