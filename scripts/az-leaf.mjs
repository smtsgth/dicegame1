// 実験：今の先読み（ビームサーチ）の盤面の評価に、「この先に稼げそうな得点」の見積もり（価値のネット）を足すと強くなるかを試す道具。
//   手本：今の標準の設定（先読み2手）で打つ NN の席 1 つと通常CPU 3 つの試合。思考のたびに、盤面の数（observeSim）と残り時間、
//         その後に実際に稼げた得点の割引合計を集める。価値のネット（入力 → 隠れ層 64 → 1）は、この組を二乗誤差で学ぶ。
//   測る：盤面の良さ ＝ いつもの評価 ＋ λ × 価値（100点を 1 とする数）。同じ種の試合で、λ=0（今のまま）との差を出す。
// 使い方：node scripts/az-leaf.mjs --out value.json [--games 12000]                     学習して書き出す
//         node scripts/az-leaf.mjs --eval value.json [--lambda 1,3,8] [--games 1000] [--depth 2] [--level normal] [--seed 500000]
import { readFileSync, writeFileSync } from 'node:fs';
import { availableParallelism } from 'node:os';
import { parseArgs } from 'node:util';
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import { DEFAULT_NET, meanSe } from './nn-pool.mjs';

const GAMMA = 0.97, SCALE = 100, H = 64; // 割引率／価値の単位（点）／隠れ層の数
// 重みは1本の配列：w1[H][n]・b1[H]・w2[H]・b2（n は入力の数）
const nz = new Int16Array(4096), hid = new Float32Array(H);
let nzCount = 0;
function forward(w, x, n) {
  nzCount = 0; for (let i = 0; i < n; i++) if (x[i] !== 0) nz[nzCount++] = i; // 入力はほとんど 0 なので、0 でない所だけ足す
  let out = w[n * H + H + H];
  for (let j = 0; j < H; j++) {
    let s = w[n * H + j]; const b = j * n;
    for (let t = 0; t < nzCount; t++) s += w[b + nz[t]] * x[nz[t]];
    hid[j] = s > 0 ? s : 0; out += hid[j] * w[n * H + H + j];
  }
  return out;
}

if (isMainThread) await main(); else await work();

function ask(w, msg) { return new Promise((res) => { w.once('message', res); w.postMessage(msg); }); }
async function main() {
  const { values: a } = parseArgs({ options: {
    out: { type: 'string' }, eval: { type: 'string' }, games: { type: 'string' }, lambda: { type: 'string', default: '1,3,8' },
    depth: { type: 'string', default: '2' }, level: { type: 'string', default: 'normal' }, seed: { type: 'string', default: '500000' },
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

async function train(a, spread) {
  const games = Number(a.games || 12000), t0 = Date.now();
  const rs = await spread(Array.from({ length: games }, (_, i) => 2000000 + i), { collect: true });
  const n = rs[0].n, xs = [], zs = [];
  for (const r of rs) for (let i = 0; i < r.z.length; i++) { xs.push(r.x.subarray(i * n, (i + 1) * n)); zs.push(r.z[i] / SCALE); }
  const hold = Math.floor(zs.length / 20), size = zs.length - hold; // 最後の 5% は学習に使わず、当たり具合を測る
  const mean = zs.reduce((s, z) => s + z, 0) / zs.length;
  console.log(`集めた局面 ${zs.length}（${Math.round((Date.now() - t0) / 1000)}秒）`);
  const w = new Float32Array(n * H + H + H + 1), m = new Float32Array(w.length), v = new Float32Array(w.length), g = new Float32Array(w.length);
  for (let i = 0; i < n * H; i++) w[i] = (Math.random() - 0.5) * 0.05;
  for (let j = 0; j < H; j++) w[n * H + H + j] = (Math.random() - 0.5) * 0.2;
  w[w.length - 1] = mean;
  const o1 = n * H, o2 = o1 + H, o3 = o2 + H, STEPS = 40000, B = 128;
  for (let step = 1; step <= STEPS; step++) {
    g.fill(0);
    for (let b = 0; b < B; b++) {
      const k = Math.floor(Math.random() * size), x = xs[k], d = forward(w, x, n) - zs[k];
      g[o3] += d;
      for (let j = 0; j < H; j++) {
        g[o2 + j] += d * hid[j];
        if (hid[j] <= 0) continue;
        const dh = d * w[o2 + j]; g[o1 + j] += dh;
        for (let t = 0; t < nzCount; t++) g[j * n + nz[t]] += dh * x[nz[t]];
      }
    }
    const lr = step < STEPS * 0.7 ? 0.001 : 0.0002, c1 = 1 - 0.9 ** step, c2 = 1 - 0.999 ** step;
    for (let i = 0; i < w.length; i++) {
      const gi = g[i] / B;
      m[i] = 0.9 * m[i] + 0.1 * gi; v[i] = 0.999 * v[i] + 0.001 * gi * gi;
      w[i] -= lr * (m[i] / c1) / (Math.sqrt(v[i] / c2) + 1e-8);
    }
    if (step % 5000 === 0) {
      let e = 0, base = 0;
      for (let k = size; k < zs.length; k++) { e += (forward(w, xs[k], n) - zs[k]) ** 2; base += (mean - zs[k]) ** 2; }
      console.log(`学習 ${step}  誤差 ${Math.round(Math.sqrt(e / hold) * SCALE)}点  説明できた割合 ${(100 * (1 - e / base)).toFixed(1)}%`);
    }
  }
  writeFileSync(a.out, JSON.stringify({ n, w: Buffer.from(w.buffer).toString('base64') }));
}

async function measure(a, spread) {
  const o = JSON.parse(readFileSync(a.eval, 'utf8'));
  const w = new Float32Array(Uint8Array.from(Buffer.from(o.w, 'base64')).buffer);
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

  parentPort.on('message', ({ collect, w, lambda, depth = 2, level = 'normal', seeds }) => {
    if (collect) {
      const xs = [], zs = [];
      for (const seed of seeds) {
        const steps = [];
        brain.probe = (c) => { if (c.id) return; clock(); steps.push({ x: Float32Array.from(observeSim(simOf(c))), score: c.score }); };
        const r = playGame({ kind: 'eval', seed, depth: 2 });
        const ret = returns(steps, r.scores[0], GAMMA);
        steps.forEach((s, i) => { if (Math.random() < 0.25) { xs.push(s.x); zs.push(ret[i]); } }); // 隣り合う局面は似ているので、4分の1だけ残す
      }
      const flat = new Float32Array(xs.length * N_IN); xs.forEach((v, i) => flat.set(v, i * N_IN));
      parentPort.postMessage({ n: N_IN, x: flat, z: Float32Array.from(zs) }, [flat.buffer]);
      return;
    }
    brain.probe = clock;
    searchCfg.extra = lambda ? (S) => lambda * forward(w, observeSim(S), N_IN) : null;
    parentPort.postMessage({ scores: seeds.map((seed) => playGame({ kind: 'eval', level, seed, depth }).scores) });
  });
}
