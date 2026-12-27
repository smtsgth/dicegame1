// ゲームの進行（purs/src/Progress.purs）のテスト：もとの JavaScript（src/main.js の update・spawnDie。コミット 84a93ec まで）と
// 同じ値になるか、乱数の入力で比べる（時計は長い時間続けて、湧き上がる場所は盤面と乱数の種を変えて）
import * as P from '../output/Progress/index.js';
import { ri, resetTestRandom } from './world.mjs';

// ゲームと同じ xorshift32
let rs = 1;
// 見本と同じ xorshift32 の乱数
const rand = () => { let s = rs; s ^= s << 13; s ^= s >>> 17; s ^= s << 5; rs = s; return (s >>> 0) / 4294967296; };
// 0〜1 の乱数
const rnd = () => ri(1 << 30) / (1 << 30);

let checks = 0, fails = 0; // 比べた数・違った数
// 見本の値 want と PureScript の値 got が同じか確かめる
const same = (name, want, got) => {
  checks++;
  const a = JSON.stringify(want), b = JSON.stringify(got);
  if (a !== b && fails++ < 8) console.log('NG', name, a, b);
};
resetTestRandom();

// 時計：同じ速さで長く進めて、経った時間・レベル・貯まり・湧いた数がずっと同じか
for (let g = 0; g < 300; g++) {
  const N = 4 + ri(97), players = 1 + ri(6), spawn = [0, 50, 100, 250, 2000, 5000][ri(6)] + ri(100);
  let e = 0, lv = 1, st = 0;
  let clock = { elapsed: 0, level: 1, spawnTimer: 0 };
  for (let f = 0; f < 3000; f++) {
    const dt = [1 / 60, 1 / 30, 1 / 144, 0.1][ri(4)] * (0.5 + rnd());
    e += dt; lv = 1 + Math.floor(e / 45);
    const rate = (0.25 + (lv - 1) * 0.08 + N * N * 0.00012 + (players - 1) * 0.08) * (spawn / 100);
    st += dt * rate;
    let n = 0; while (st >= 1) { st -= 1; n++; }
    const r = P.tick({ size: N, players, spawn })(dt)(clock);
    clock = r.clock;
    same('tick', { e, lv, st, n }, { e: clock.elapsed, lv: clock.level, st: clock.spawnTimer, n: r.spawns });
  }
}

// 湧き上がる場所：混み具合の違う盤面・生き物（移動中も）・乱数の種で、選ぶマスと引いた後の種が同じか
for (let g = 0; g < 20000; g++) {
  const N = 1 + ri(30), fill = [0, 0.3, 0.7, 0.95, 1][ri(5)];
  const occ = Array.from({ length: N * N }, () => rnd() < fill);
  const walkers = Array.from({ length: ri(7) }, () => { const m = rnd() < 0.5; return { x: ri(N), z: ri(N), moving: m, fx: m ? ri(N) : 0, fz: m ? ri(N) : 0 }; });
  const seed = (1 + ri(0x7ffffffe)) | 0;
  rs = seed;
  let want = null;
  for (let tries = 0; tries < 40; tries++) {
    const x = Math.floor(rand() * N), z = Math.floor(rand() * N);
    if (occ[z * N + x]) continue;
    if (walkers.some((c) => (c.x === x && c.z === z) || (c.moving && c.fx === x && c.fz === z))) continue;
    want = { x, z }; break;
  }
  const r = P.spawnSpot({ size: N, occupied: (x) => (z) => occ[z * N + x], walkers })(seed);
  same('spawn', { want, seed: rs }, { want: r.spot, seed: r.seed });
}

// 沈む・湧き上がる
for (let g = 0; g < 100000; g++) {
  const dt = rnd() * 0.2, h = rnd() * 1.2 - 0.1, pz = rnd() < 0.3, vanish = rnd() < 0.5;
  const sinkTime = [0, 0.001, 0.5, 1, 3][ri(5)], riseTime = [0, 0.0001, 0.875, 2][ri(4)], PZ_VANISH = 0.45;
  let hs = h;
  if (pz && !vanish) hs = Math.max(0.55, hs - dt / 0.8);
  else hs -= dt / (pz ? PZ_VANISH : Math.max(0.01, sinkTime));
  same('sink', { h: hs, gone: hs <= 0 }, P.sinkStep({ puzzle: pz, vanish, sinkTime, puzzleVanish: PZ_VANISH })(dt)(h));
  let hr = h + dt / Math.max(0.001, riseTime), done = false;
  if (hr >= 1) { hr = 1; done = true; }
  same('rise', { h: hr, done }, P.riseStep(riseTime)(dt)(h));
}

// 埋まり具合・終わる条件
const STATES = ['normal', 'sinking', 'rising'];
for (let g = 0; g < 3000; g++) {
  const N = 1 + ri(40);
  const grid = Array.from({ length: N * N }, () => Array.from({ length: ri(4) }, () => ({ state: STATES[ri(3)] })));
  let filled = 0;
  for (const c of grid) if (c.some((d) => d.state !== 'sinking')) filled++;
  const fill = filled / (N * N);
  same('fill', fill, P.boardFill(grid));
  const endFill = ri(4) ? [0.5, 0.8, 1][ri(3)] : fill, time = [0, 60, 180][ri(3)], elapsed = ri(4) ? rnd() * 240 : time; // ちょうど境目の値も試す
  const want = fill >= endFill ? 'fill' : time > 0 && elapsed >= time ? 'time' : '';
  same('end', want, P.endReason({ fill, endFill, time, elapsed }));
}

// カウントダウン（始まるまで続けて進める）
for (let g = 0; g < 3000; g++) {
  const step = 0.4, count = ri(6);
  let a = count * step, b = a;
  for (let f = 0; f < 400 && a > 0; f++) {
    const dt = rnd() * 0.05;
    const before = Math.ceil(a / step); a -= dt; const now = Math.ceil(a / step);
    const want = a <= 0 ? { go: true, show: 0 } : { go: false, show: now !== before ? now : 0 };
    const r = P.countdown(step)(dt)(b); b = r.readyT;
    same('countdown', { a, ...want }, { a: b, go: r.go, show: r.show });
  }
}

// CPU の考える間隔
for (let g = 0; g < 50000; g++) {
  const delay = rnd() * 2, dt = rnd() * 0.1, t = rnd() * 0.3 - 0.1, seed = (1 + ri(0x7ffffffe)) | 0;
  rs = seed;
  let tt = t - dt, think = false;
  if (tt <= 0) { tt = delay * (0.7 + rand() * 0.6); think = true; }
  const r = P.thinkTimer(delay)(dt)(t)(seed);
  same('think', { tt, think, seed: rs }, { tt: r.t, think: r.think, seed: r.seed });
}

console.log(JSON.stringify({ test: 'progress', checks, fails }));
process.exit(fails ? 1 : 0);
