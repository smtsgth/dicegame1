// 実験：AlphaZero の考え方（探索の結果を正解にして学び直す・局面の先行きを「価値」のネットで見積もる）を、ニューラルCPUの学習に試す道具。
// このゲームは全員が同時に動き、湧き上がりに運があるので、木探索（MCTS）ではなく次の形にしている。
//   探索：いまの盤面を nn-sim.js に写し、DEPTH 手先まで（各手で良い順に WIDTH 個を残して）読む。
//         最初の一手ごとの良さ Q ＝ そこまでに取れる得点 ＋ 割引 × 価値（読んだ先の盤面）。ほかの生き物は動かないものとする
//   方策の正解：π ∝ 重みの確率 p × exp(K × Q のそろえた値)。π から行動を1つ引いて打ち、その行動を当てるように学ぶ（引いた行動を正解にすると、平均は π への学習になる）
//   価値の正解：実際の試合で、その局面の後に稼げた得点の割引合計
// 方策の重みの形はゲームと同じなので、書き出した重みはそのまま nn-eval.mjs で比べられ、ゲームでも使える。価値のネットは学習の時だけ使う。
// 使い方：node scripts/az-train.mjs --out 出力フォルダ [--minutes 60] [--workers 4] [--games 8] [--depth 3] [--width 8] [--k 3] [--lr 0.0003] [--init az.json]
//   測る：node scripts/az-train.mjs --eval az.json [--games 400]（価値と探索で打つ席 1 つと、通常CPU 3 つ。重みと価値のネットは az.json のもの）
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { availableParallelism } from 'node:os';
import { join } from 'node:path';
import { parseArgs } from 'node:util';
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import { DEFAULT_NET } from './nn-pool.mjs';

const GAMMA = 0.97, SCALE = 100; // 割引率／価値のネットが出す値の単位（点）
const H = 64; // 価値のネットの隠れ層の数

// ---- 価値のネット（入力 → 隠れ層 H → 1つの数）。重みは1本の配列：w1[H][IN]・b1[H]・w2[H]・b2 ----
const vSize = (IN) => IN * H + H + H + 1;
const nzv = new Int16Array(4096), hv = new Float32Array(H);
function vForward(w, x, IN) {
  let m = 0; for (let i = 0; i < IN; i++) if (x[i] !== 0) nzv[m++] = i; // 入力はほとんど 0 なので、0 でない所だけ足す
  let out = w[IN * H + H + H];
  for (let j = 0; j < H; j++) {
    let s = w[IN * H + j]; const b = j * IN;
    for (let t = 0; t < m; t++) s += w[b + nzv[t]] * x[nzv[t]];
    hv[j] = s > 0 ? s : 0; out += hv[j] * w[IN * H + H + j];
  }
  return { out, m };
}

if (isMainThread) await main(); else await work();

async function main() {
  const { values: a } = parseArgs({ options: {
    out: { type: 'string' }, minutes: { type: 'string', default: '60' }, workers: { type: 'string', default: String(availableParallelism()) },
    games: { type: 'string' }, depth: { type: 'string', default: '3' }, width: { type: 'string', default: '8' },
    k: { type: 'string', default: '3' }, lr: { type: 'string', default: '0.0003' },
    init: { type: 'string' }, eval: { type: 'string' },
  } });
  if (a.eval) return measure(a);
  if (!a.out) { console.error('--out 出力フォルダ が要ります'); process.exit(1); }
  mkdirSync(a.out, { recursive: true });
  const { netFromB64, netToB64 } = await import('../src/game/weights-io.js');
  const { Learner, returns } = await import('../src/game/nn-learn.js');
  const { IN } = await import('../src/game/nn-net.js');
  const init = a.init ? JSON.parse(readFileSync(a.init, 'utf8')) : null;
  const net = netFromB64((init || JSON.parse(readFileSync(DEFAULT_NET, 'utf8'))).st); // 標準の重み（--init があれば、その続き）から始める
  const learner = new Learner(net, { lr: Number(a.lr), beta: 0 });
  const v = new Float32Array(vSize(IN));
  for (let i = 0; i < IN * H; i++) v[i] = (Math.random() - 0.5) * 0.05;
  for (let j = 0; j < H; j++) v[IN * H + H + j] = (Math.random() - 0.5) * 0.2;
  if (init?.v) v.set(fromB64(init.v));
  const save = (name) => writeFileSync(join(a.out, name), JSON.stringify({ st: netToB64(net), v: toB64(v) }));
  const adam = { m: new Float32Array(v.length), v: new Float32Array(v.length), t: 0 };
  const workers = startWorkers(a);
  const per = Math.ceil(Number(a.games || 8) / workers.length);
  const buffer = []; // 価値の学習に使う、新しい局面の置き場 { x, z }
  const until = Date.now() + Number(a.minutes) * 60000, t0 = Date.now();
  let seed = 1000, iter = 0, games = 0;
  while (Date.now() < until) {
    const search = iter >= 3 || !!init?.v; // はじめの 3 回は探索せず、価値のネットだけを育てる
    const rs = await Promise.all(workers.map((w) => ask(w, { p: net.p, v, search, seeds: Array.from({ length: per }, () => seed++) })));
    const samples = [], scores = [];
    for (const { raws, pi } of rs) for (const r of raws) {
      games++; scores.push(r.scores.reduce((s, x) => s + x, 0) / r.scores.length);
      r.trajs.forEach((steps, i) => {
        const G = returns(steps, r.shaped[i], GAMMA);
        steps.forEach((s, n) => { buffer.push({ x: s.x.slice(0, IN), z: G[n] / SCALE }); if (pi) samples.push({ x: s.x, mask: s.mask, a: s.a }); });
      });
    }
    buffer.splice(0, Math.max(0, buffer.length - 200000));
    const vloss = trainValue(v, adam, buffer, IN, Math.min(400, Math.ceil(buffer.length / 64)));
    let ent = 0;
    if (search) { // 方策：引いた行動を当てる（小分けにして何度か直す）
      shuffle(samples);
      for (let i = 0; i < samples.length; i += 256) ent = learner.update(samples.slice(i, i + 256), true);
    }
    iter++;
    console.log(`回 ${iter}  試合 ${games}  局面 ${samples.length}  平均得点 ${Math.round(scores.reduce((s, x) => s + x, 0) / scores.length)}  価値の誤差 ${vloss.toFixed(3)}  ばらけ ${ent.toFixed(2)}  ${Math.round((Date.now() - t0) / 1000)}秒`);
    save('az.json');
    if (iter % 200 === 0) save(`az-${iter}.json`); // 途中の重みも残す
  }
  await Promise.all(workers.map((w) => w.terminate()));
}
function toB64(f) { return Buffer.from(f.buffer).toString('base64'); }
function fromB64(t) { return new Float32Array(Uint8Array.from(Buffer.from(t, 'base64')).buffer); }
function startWorkers(a) {
  return Array.from({ length: Number(a.workers) }, () => {
    const w = new Worker(new URL(import.meta.url), { workerData: { depth: Number(a.depth), width: Number(a.width), k: Number(a.k) } });
    w.on('error', (e) => { console.error(e); process.exit(1); });
    return w;
  });
}
function ask(w, msg) { return new Promise((res) => { w.once('message', res); w.postMessage(msg); }); }
// 価値と探索で打つ席の強さを測る（nn-eval.mjs と同じ種・同じ数え方）
async function measure(a) {
  const { netFromB64 } = await import('../src/game/weights-io.js');
  const o = JSON.parse(readFileSync(a.eval, 'utf8')), p = netFromB64(o.st).p, v = fromB64(o.v), games = Number(a.games || 400);
  const workers = startWorkers(a), per = Math.ceil(games / workers.length);
  const rs = await Promise.all(workers.map((w, i) => ask(w, { p, v, eval: true, seeds: Array.from({ length: per }, (_, n) => 500000 + i * per + n) })));
  const all = rs.flatMap((r) => r.scores), n = all.length, me = all.map((s) => s[0]), mean = me.reduce((s, x) => s + x, 0) / n;
  const se = Math.sqrt(me.reduce((s, x) => s + (x - mean) ** 2, 0) / (n - 1) / n);
  const cpu = all.reduce((s, x) => s + (x[1] + x[2] + x[3]) / 3, 0) / n, wins = all.filter((x) => x[0] > Math.max(x[1], x[2], x[3])).length;
  console.log(`${n} 試合  探索 ${Math.round(mean)} ±${Math.round(se)}  CPU平均 ${Math.round(cpu)}  1位 ${Math.round((100 * wins) / n)}%`);
  await Promise.all(workers.map((w) => w.terminate()));
}
function shuffle(a) { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } }
// 価値のネットを、置き場から引いた 64 局面ずつ steps 回直す（二乗誤差・Adam）。平均の誤差を返す
function trainValue(w, adam, data, IN, steps) {
  const g = new Float32Array(w.length), o1 = IN * H, o2 = o1 + H, o3 = o2 + H; let loss = 0;
  for (let n = 0; n < steps; n++) {
    g.fill(0);
    for (let b = 0; b < 64; b++) {
      const s = data[Math.floor(Math.random() * data.length)], { out, m } = vForward(w, s.x, IN), d = out - s.z;
      loss += d * d; g[o3] += d;
      for (let j = 0; j < H; j++) {
        g[o2 + j] += d * hv[j];
        if (hv[j] <= 0) continue;
        const dh = d * w[o2 + j]; g[o1 + j] += dh;
        for (let t = 0; t < m; t++) g[j * IN + nzv[t]] += dh * s.x[nzv[t]];
      }
    }
    adam.t++;
    const c1 = 1 - 0.9 ** adam.t, c2 = 1 - 0.999 ** adam.t;
    for (let i = 0; i < w.length; i++) {
      const gi = g[i] / 64;
      adam.m[i] = 0.9 * adam.m[i] + 0.1 * gi; adam.v[i] = 0.999 * adam.v[i] + 0.001 * gi * gi;
      w[i] -= 0.001 * (adam.m[i] / c1) / (Math.sqrt(adam.v[i] / c2) + 1e-8);
    }
  }
  return loss / (steps * 64);
}

// ---- Worker の側：頼まれた種の自己対戦を回す ----
async function work() {
  const { setBrain, brain } = await import('../src/game/nn.js');
  const { Net, IN, F, R, W } = await import('../src/game/nn-net.js');
  const { simOf } = await import('../src/game/nn-search.js');
  const { act, hashOf, ORIENT } = await import('../src/game/nn-sim.js');
  const { playGame } = await import('../src/app/selfplay.js');
  const { unpack } = await import('../src/app/packing.js');
  const { depth, width, k } = workerData;
  const x = new Float32Array(IN);
  let value = null; // 価値のネットの重み

  // nn-sim の盤面を、nn-observe.js の「盤面」の部分と同じ並びの数にする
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
    return x;
  }
  const leaf = (S) => vForward(value, observeSim(S), IN).out * SCALE;
  // 最初の一手ごとの良さ Q（打てない手は -Infinity）
  function search(S0) {
    const Q = new Float64Array(32).fill(-Infinity), seen = new Set([hashOf(S0)]);
    let beam = [{ S: S0, root: -1 }];
    for (let d = 1; d <= depth && beam.length; d++) {
      const next = [];
      for (const node of beam) for (let a = 0; a < 32; a++) {
        const S = act(node.S, a >> 3, a & 7); if (!S) continue;
        const root = node.root < 0 ? a : node.root, q = S.pts * 10 + GAMMA ** d * leaf(S); // pts は本当の得点の 1/10
        if (q > Q[root]) Q[root] = q;
        const key = hashOf(S);
        if (d < depth && !seen.has(key)) { seen.add(key); next.push({ S, root, q }); }
      }
      next.sort((p, q) => q.q - p.q); beam = next.slice(0, width);
    }
    return Q;
  }
  // 重みの確率 p と Q から π を作り、行動を1つ引く
  let greedy = false; // 測る時は、π がいちばん大きい行動を打つ
  function choose(c, mask, p) {
    const Q = search(simOf(c));
    let lo = Infinity, hi = -Infinity, sum = 0, n = 0;
    for (let a = 0; a < 32; a++) if (mask[a] && Q[a] > -Infinity) { lo = Math.min(lo, Q[a]); hi = Math.max(hi, Q[a]); sum += Q[a]; n++; }
    if (!n) return -1;
    const mean = sum / n, range = Math.max(hi - lo, 20), pi = new Float64Array(32); // 差がごく小さい時は、大きく扱わない
    let total = 0;
    for (let a = 0; a < 32; a++) {
      if (!mask[a]) continue;
      const q = Q[a] > -Infinity ? Q[a] : mean;
      pi[a] = p[a] * Math.exp(k * (q - mean) / range); total += pi[a];
    }
    if (greedy) return pi.reduce((best, x, a) => (x > pi[best] ? a : best), 0);
    let r = Math.random() * total;
    for (let a = 0; a < 32; a++) { if (!pi[a]) continue; r -= pi[a]; if (r <= 0) return a; }
    return -1;
  }
  parentPort.on('message', ({ p, v, search: on, eval: test, seeds }) => {
    setBrain(new Net(p)); value = v; greedy = !!test;
    if (test) { brain.choose = choose; parentPort.postMessage({ scores: seeds.map((seed) => playGame({ kind: 'eval', seed, depth: 0 }).scores) }); return; }
    brain.choose = on ? choose : null;
    const raws = seeds.map((seed) => unpack(playGame({ kind: 'self', seed })));
    parentPort.postMessage({ raws, pi: on });
  });
}
