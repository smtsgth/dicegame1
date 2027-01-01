// 実験：今の先読み（ビームサーチ）の盤面の評価に、「この先に稼げそうな得点」の見積もり（価値のネット）を足すと強くなるかを試す道具。
//   手本：今の標準の設定（先読み2手）で打つ NN の席 1 つと通常CPU 3 つの試合。思考のたびに、盤面の数（observeSim）と残り時間、
//         その後に実際に稼げた得点の割引合計を集める。価値のネット（入力 → 隠れ層 64 → 1）は、この組を二乗誤差で学ぶ。
//   測る：盤面の良さ ＝ いつもの評価 ＋ λ × 価値（100点を 1 とする数）。同じ種の試合で、λ=0（今のまま）との差を出す。
//   --td λ を付けると、TD学習（DQN と同じく、次の局面の見積もりから学ぶ）にする：局面を全部ためて繰り返し使い、
//         正解は「この手で増えた点 ＋ 割引 × ((1−λ)×写しのネットの次の局面の値 ＋ λ×次の正解)」。写しのネットは 4000 回ごとに入れ替える
// 使い方：node scripts/az-leaf.mjs --out value.json [--games 12000] [--td 0.7]          学習して書き出す
//         node scripts/az-leaf.mjs --eval value.json [--lambda 1,3,8] [--games 1000] [--depth 2] [--level normal] [--seed 500000]
import { readFileSync, writeFileSync } from 'node:fs';
import { availableParallelism } from 'node:os';
import { parseArgs } from 'node:util';
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import { forward, fromB64, makeValue, toB64, trainStep } from './az-value.mjs';
import { DEFAULT_NET, meanSe } from './nn-pool.mjs';

const GAMMA = 0.97, SCALE = 100; // 割引率／価値の単位（点）

if (isMainThread) await main(); else await work();

function ask(w, msg) { return new Promise((res) => { w.once('message', res); w.postMessage(msg); }); }
async function main() {
  const { values: a } = parseArgs({ options: {
    out: { type: 'string' }, eval: { type: 'string' }, games: { type: 'string' }, lambda: { type: 'string', default: '1,3,8' },
    td: { type: 'string' }, depth: { type: 'string', default: '2' }, level: { type: 'string', default: 'normal' }, seed: { type: 'string', default: '500000' },
  } });
  if (!a.out === !a.eval) { console.error('--out（学習）か --eval（測る）のどちらか1つが要ります'); process.exit(1); }
  const workers = Array.from({ length: availableParallelism() }, () => {
    const w = new Worker(new URL(import.meta.url), { workerData: { leaf: true } });
    w.on('error', (e) => { console.error(e); process.exit(1); });
    return w;
  });
  // 種を小分けにして、手の空いた Worker から順に回す
  const spread = async (seeds, msg) => {
    const parts = []; for (let i = 0; i < seeds.length; i += 40) parts.push(seeds.slice(i, i + 40));
    const out = new Array(parts.length); let next = 0;
    await Promise.all(workers.map(async (w) => { while (next < parts.length) { const i = next++; out[i] = await ask(w, { ...msg, seeds: parts[i] }); } }));
    return out;
  };
  if (a.out) await train(a, spread); else await measure(a, spread);
  await Promise.all(workers.map((w) => w.terminate()));
}

// 集めた局面を1つの並びにする：xs 入力、rs この手で増えた点、end 試合の最後の手か、zs 実際に稼げた割引合計（単位は SCALE 点）
function flatten(results) {
  const n = results[0].n, xs = [], rs = [], end = [], zs = [];
  for (const r of results) {
    for (let i = 0, k = 0; i < r.len.length; i++) {
      for (let t = 0; t < r.len[i]; t++, k++) { xs.push(r.x.subarray(k * n, (k + 1) * n)); rs.push(r.r[k] / SCALE); end.push(t === r.len[i] - 1); }
    }
    for (const z of r.z) zs.push(z / SCALE);
  }
  return { n, xs, rs, end, zs };
}
// TD の正解：後ろから順に、この手の点 ＋ 割引 × (次の局面の見積もりと、次の正解の混ぜ合わせ)
function tdTargets(w, { n, xs, rs, end }, lambda, out) {
  let next = 0, nextValue = 0;
  for (let i = xs.length - 1; i >= 0; i--) {
    out[i] = rs[i] + (end[i] ? 0 : GAMMA * ((1 - lambda) * nextValue + lambda * next));
    next = out[i]; nextValue = forward(w, xs[i], n);
  }
}
// 学習に使わなかった局面での、実際の得点との誤差と、説明できた割合
function report(step, net, data, from, mean) {
  let e = 0, base = 0;
  for (let k = from; k < data.zs.length; k++) { e += (forward(net.w, data.xs[k], net.n) - data.zs[k]) ** 2; base += (mean - data.zs[k]) ** 2; }
  console.log(`学習 ${step}  誤差 ${Math.round(Math.sqrt(e / (data.zs.length - from)) * SCALE)}点  説明できた割合 ${(100 * (1 - e / base)).toFixed(1)}%`);
}

async function train(a, spread) {
  const games = Number(a.games || 12000), td = a.td === undefined ? null : Number(a.td), t0 = Date.now();
  const data = flatten(await spread(Array.from({ length: games }, (_, i) => 2000000 + i), { collect: true, keep: td === null ? 0.25 : 1 }));
  const total = data.zs.length, size = total - Math.floor(total / 20), mean = data.zs.reduce((s, z) => s + z, 0) / total; // 最後の 5% は学習に使わない
  console.log(`集めた局面 ${total}（${Math.round((Date.now() - t0) / 1000)}秒）`);
  const net = makeValue(data.n, td === null ? mean : data.rs.reduce((s, r) => s + r, 0) / total / (1 - GAMMA));
  const target = td === null ? data.zs : new Float32Array(total);
  const STEPS = td === null ? 40000 : 80000;
  for (let step = 1; step <= STEPS; step++) {
    if (td !== null && step % 4000 === 1) tdTargets(Float32Array.from(net.w), data, td, target); // 写しのネットで正解を作り直す
    trainStep(net, 128, () => { const k = Math.floor(Math.random() * size); return [data.xs[k], target[k]]; }, step < STEPS * 0.7 ? 0.001 : 0.0002);
    if (step % 8000 === 0) report(step, net, data, size, mean);
  }
  writeFileSync(a.out, JSON.stringify({ n: data.n, w: toB64(net.w) }));
}

async function measure(a, spread) {
  const o = JSON.parse(readFileSync(a.eval, 'utf8'));
  const w = fromB64(o.w);
  const games = Number(a.games || 1000), seeds = Array.from({ length: games }, (_, i) => Number(a.seed) + i);
  let base = null;
  for (const lambda of [0, ...a.lambda.split(',').map(Number)]) {
    const rs = await spread(seeds, { w, lambda, depth: Number(a.depth), level: a.level });
    const all = rs.flatMap((r) => r.scores), nn = meanSe(all.map((s) => s[0]));
    const wins = all.filter((s) => s[0] > Math.max(...s.slice(1))).length;
    let line = `λ=${lambda}  NN ${Math.round(nn.mean)} ±${Math.round(nn.se)}  1位 ${((100 * wins) / all.length).toFixed(1)}%`;
    if (base) { const d = meanSe(all.map((s, i) => s[0] - base[i][0])); line += `  今との差 ${d.mean.toFixed(1)} ±${d.se.toFixed(1)}`; }
    base ||= all;
    console.log(line);
  }
}

// ---- Worker の側 ----
async function work() {
  if (!workerData?.leaf) return;
  const { setBrain, brain } = await import('../src/game/nn.js');
  const { netFromB64 } = await import('../src/game/weights-io.js');
  const { IN, F, R, W } = await import('../src/game/nn-net.js');
  const { searchCfg, simOf } = await import('../src/game/nn-search.js');
  const { ORIENT } = await import('../src/game/nn-sim.js');
  const { playGame, GAME } = await import('../src/app/selfplay.js');
  const { G } = await import('../src/app/state.js');
  const { returns } = await import('../src/game/nn-learn.js');
  setBrain(netFromB64(JSON.parse(readFileSync(DEFAULT_NET, 'utf8')).st));
  const N_IN = IN + 1; // 盤面の数 ＋ 残り時間
  const x = new Float32Array(N_IN);
  let left = 0; // いまの残り時間（0〜1）

  // nn-sim の盤面を、nn-observe.js の「盤面」の部分と同じ並びの数にする。最後に残り時間
  function observeSim(S) {
    x.fill(0);
    const N = S.N, height = (i) => Math.min(S.cols[i].length, 4) / 3, mark = (at, o) => { x[at + ORIENT[o].t] = 1; };
    let at = 0;
    for (let dz = -R; dz <= R; dz++) for (let dx = -R; dx <= R; dx++, at += F) {
      const cx = S.cx + dx, cz = S.cz + dz;
      if (cx < 0 || cz < 0 || cx >= N || cz >= N) continue;
      const i = cz * N + cx, col = S.cols[i];
      x[at] = 1; x[at + 1] = height(i);
      if (col.length) { const d = col[col.length - 1]; mark(at + 1, S.o[d]); if (S.s[d] === 1) x[at + 8] = 1; }
      if ((dx || dz) && S.occ[i]) x[at + 9] = 1;
    }
    at = W * W * F;
    x[at] = height(S.cz * N + S.cx);
    let filled = 0; for (let i = 0; i < N * N; i++) if (S.cols[i].length) filled++;
    x[at + 1] = filled / (N * N);
    if (S.held >= 0) { x[at + 2] = 1; mark(at + 2, S.o[S.held]); }
    x[IN] = left;
    return x;
  }
  const clock = () => { left = Math.max(0, 1 - G.elapsed / GAME.time); };

  parentPort.on('message', ({ collect, keep, w, lambda, depth = 2, level = 'normal', seeds }) => {
    if (collect) {
      const xs = [], zs = [], rs = [], len = [];
      for (const seed of seeds) {
        const steps = [];
        brain.probe = (c) => { if (c.id) return; clock(); steps.push({ x: Float32Array.from(observeSim(simOf(c))), score: c.score }); };
        const r = playGame({ kind: 'eval', seed, depth: 2 });
        const ret = returns(steps, r.scores[0], GAMMA);
        // TD は次の局面が要るので全部残す（keep=1）。そうでなければ、隣り合う局面は似ているので一部だけ残す
        let kept = 0;
        steps.forEach((s, i) => {
          if (keep < 1 && Math.random() >= keep) return;
          xs.push(s.x); zs.push(ret[i]); rs.push((steps[i + 1]?.score ?? r.scores[0]) - s.score); kept++;
        });
        if (kept) len.push(kept);
      }
      const flat = new Float32Array(xs.length * N_IN); xs.forEach((v, i) => flat.set(v, i * N_IN));
      parentPort.postMessage({ n: N_IN, x: flat, z: Float32Array.from(zs), r: Float32Array.from(rs), len }, [flat.buffer]);
      return;
    }
    brain.probe = clock;
    searchCfg.extra = lambda ? (S) => lambda * forward(w, observeSim(S), N_IN) : null;
    parentPort.postMessage({ scores: seeds.map((seed) => playGame({ kind: 'eval', level, seed, depth }).scores) });
  });
}
