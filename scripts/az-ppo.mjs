// 実験：PPO（方策が1回で変わりすぎないように切り詰める方策勾配）で、ニューラルCPUの重みを学び直す道具。
//   試合：4 体とも学習中の重みで打つ自己対戦（先読みなし）。
//   基準：価値のネット（az-value.mjs。盤面の数と残り時間 → この先の得点）も同時に学び、GAE(λ=0.95) で「見込みより良かった分」を出す。
//   更新：新しい確率 ÷ 集めた時の確率 が 1±0.2 を外れて、さらに外れる向きには直さない。集めた局面を 4 周使う。
// 方策の重みの形はゲームと同じなので、書き出した重みはそのまま nn-eval.mjs --net で比べられる。
// 使い方：node scripts/az-ppo.mjs --out 出力フォルダ [--minutes 60] [--games 64] [--lr 0.0003]
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { availableParallelism } from 'node:os';
import { join } from 'node:path';
import { parseArgs } from 'node:util';
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import { forward, makeValue, toB64, trainStep } from './az-value.mjs';
import { DEFAULT_NET } from './nn-pool.mjs';
import { softmax, H, IN, OUT, lastNz } from '../src/game/nn-net.js';
import { Learner } from '../src/game/nn-learn.js';

const GAMMA = 0.97, LAMBDA = 0.95, SCALE = 100, CLIP = 0.2, BETA = 0.01, BATCH = 512, EPOCHS = 4;

if (isMainThread) await main(); else await work();

// PPO の更新。勾配の流し方と Adam は、ゲームの学習器（Learner）のものを使う
function ppoUpdate(learner, batch) {
  const { net } = learner, h = new Float32Array(H), z = new Float32Array(OUT), pr = new Float32Array(OUT), dz = new Float32Array(OUT), dh = new Float32Array(H);
  learner.g.fill(0);
  let ent = 0;
  for (const s of batch) {
    net.forward(s.x, h, z); const m = lastNz; softmax(z, s.mask, pr);
    let e = 0; for (let k = 0; k < OUT; k++) if (pr[k] > 1e-9) e -= pr[k] * Math.log(pr[k]);
    ent += e;
    const ratio = pr[s.a] / s.old, live = !((s.adv > 0 && ratio > 1 + CLIP) || (s.adv < 0 && ratio < 1 - CLIP));
    const g = live ? s.adv * ratio : 0;
    for (let k = 0; k < OUT; k++) dz[k] = s.mask[k] ? g * (pr[k] - (k === s.a ? 1 : 0)) + BETA * pr[k] * (Math.log(pr[k] + 1e-9) + e) : 0;
    learner._backOut(s.x, h, dz, dh);
    learner._backHidden(s.x, h, dh, m);
  }
  learner._step(batch.length);
  return ent / batch.length;
}
// 1人分の記録から、GAE の優位と、価値の正解を作って samples に足す
function addSamples(samples, value, steps, left, final) {
  const n = IN + 1, vs = steps.map((s, i) => { const x = new Float32Array(n); x.set(s.x.subarray(0, IN)); x[IN] = left[i]; return { x, v: forward(value.w, x, n) }; });
  let adv = 0;
  for (let i = steps.length - 1; i >= 0; i--) {
    const s = steps[i], last = i === steps.length - 1;
    const r = ((last ? final : steps[i + 1].score) - s.score) / SCALE;
    adv = r + (last ? 0 : GAMMA * vs[i + 1].v) - vs[i].v + (last ? 0 : GAMMA * LAMBDA * adv);
    samples.push({ x: s.x, mask: s.mask, a: s.a, adv, vx: vs[i].x, ret: adv + vs[i].v, mc: 0 });
  }
}
function shuffle(a) { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } }

async function main() {
  const { values: a } = parseArgs({ options: { out: { type: 'string' }, minutes: { type: 'string', default: '60' }, games: { type: 'string', default: '64' }, lr: { type: 'string', default: '0.0003' } } });
  if (!a.out) { console.error('--out 出力フォルダ が要ります'); process.exit(1); }
  mkdirSync(a.out, { recursive: true });
  const { netFromB64, netToB64 } = await import('../src/game/weights-io.js');
  const net = netFromB64(JSON.parse(readFileSync(DEFAULT_NET, 'utf8')).st); // 標準の重みから始める
  const learner = new Learner(net, { lr: Number(a.lr) }), value = makeValue(IN + 1);
  const workers = Array.from({ length: availableParallelism() }, () => {
    const w = new Worker(new URL(import.meta.url), { workerData: { ppo: true } });
    w.on('error', (e) => { console.error(e); process.exit(1); });
    return w;
  });
  const ask = (w, msg) => new Promise((res) => { w.once('message', res); w.postMessage(msg); });
  const per = Math.ceil(Number(a.games) / workers.length), until = Date.now() + Number(a.minutes) * 60000, t0 = Date.now();
  const save = (name) => writeFileSync(join(a.out, name), JSON.stringify({ st: netToB64(net), v: toB64(value.w) }));
  let seed = 3000000, iter = 0;
  while (Date.now() < until) {
    const rs = await Promise.all(workers.map((w) => ask(w, { p: net.p, seeds: Array.from({ length: per }, () => seed++) })));
    const samples = [], scores = [];
    for (const games of rs) for (const r of games) {
      scores.push(r.scores.reduce((s, x) => s + x, 0) / r.scores.length);
      r.trajs.forEach((steps, i) => { if (steps.length) addSamples(samples, value, steps, r.left[i], r.shaped[i]); });
    }
    // 集めた時の確率を控え、優位は平均 0・ばらつき 1 にそろえる
    const pr = new Float32Array(OUT); let mean = 0, sq = 0, err = 0;
    for (const s of samples) { softmax(net.forward(s.x).z, s.mask, pr); s.old = pr[s.a]; mean += s.adv; sq += s.adv * s.adv; err += (s.ret - forward(value.w, s.vx, IN + 1)) ** 2; }
    mean /= samples.length;
    const sd = Math.sqrt(sq / samples.length - mean * mean) + 1e-6;
    for (const s of samples) s.adv = Math.max(-5, Math.min(5, (s.adv - mean) / sd));
    let ent = 0;
    // 価値を先に直すと、この回の優位には影響しない（優位は作り終えている）
    for (let i = 0; i < Math.ceil(samples.length / 128); i++) trainStep(value, 128, () => { const s = samples[Math.floor(Math.random() * samples.length)]; return [s.vx, s.ret]; }, 0.001);
    for (let ep = 0; ep < EPOCHS; ep++) {
      shuffle(samples);
      for (let i = 0; i + BATCH <= samples.length; i += BATCH) ent = ppoUpdate(learner, samples.slice(i, i + BATCH));
    }
    iter++;
    save('ppo.json');
    if (iter % 100 === 0) save(`ppo-${iter}.json`);
    console.log(`回 ${iter}  試合 ${iter * per * workers.length}  局面 ${samples.length}  平均得点 ${Math.round(scores.reduce((s, x) => s + x, 0) / scores.length)}  価値の誤差 ${(err / samples.length).toFixed(3)}  ばらけ ${ent.toFixed(2)}  ${Math.round((Date.now() - t0) / 1000)}秒`);
  }
  await Promise.all(workers.map((w) => w.terminate()));
}

// ---- Worker の側：自己対戦を回し、行動の記録と、その時の残り時間を返す ----
async function work() {
  if (!workerData?.ppo) return;
  const { setBrain, brain } = await import('../src/game/nn.js');
  const { Net } = await import('../src/game/nn-net.js');
  const { playGame, GAME } = await import('../src/app/selfplay.js');
  const { G } = await import('../src/app/state.js');
  const { unpack } = await import('../src/app/packing.js');
  parentPort.on('message', ({ p, seeds }) => {
    setBrain(new Net(p));
    parentPort.postMessage(seeds.map((seed) => {
      const left = [[], [], [], []];
      brain.probe = (c) => left[c.id].push(Math.max(0, 1 - G.elapsed / GAME.time)); // 記録と同じ順に呼ばれる
      return { ...unpack(playGame({ kind: 'self', seed })), left };
    }));
  });
}
