// 1 試合を最後まで回す（画面もブラウザの部品も使わない：Web Worker でも、画面のあるスレッドでも動く）。
// 学習の元になる記録（観測・できる行動の印・選んだ行動・その時の得点）を、まとめて転送できる配列にして返す。
import { AI_LEVELS, AUTO_DEFAULT, OFF_DEFAULT } from '../ai.js';
import { settings } from '../game/settings.js';
import { seedRandom } from '../game/rng.js';
import * as board from '../game/board.js'; // N・grid・creatures は盤面を作り直すたびに入れ替わるので、名前空間越しに読む
import { IN, OUT, actionIndex, brain, legalMask, observe } from '../game/nn.js';
import { G } from './state.js';
import { update } from './update.js';
import { setupBoard } from './setup.js';
import { initSession, makeSetups } from './session.js';

export const GAME = { size: 12, dens: 25, players: 4, control: 'watch', time: 60, endFill: 80, countdown: 0, spawn: 400 };
const MAX_STEPS = 30 * 200;

// ---- 学習の手がかり（得点だけだと、消えるまでが遠くて学びにくいので、消える一歩手前の進み具合も足す）----
// 同じ目が隣どうしでつながった組ごとに min(数, 目)/目 を足した値：目の数だけつながれば 1（そろって消える）
const SHAPE = 20;
const seen = new Uint8Array(4096);
// 同じコマのうちに何度も呼ばれる（CPU が 4 体とも考える）ので、コマごとに 1 回だけ数える
let tickNo = 0, phiTick = -1, phiVal = 0;
function phiNow() { if (phiTick !== tickNo) { phiTick = tickNo; phiVal = phi(); } return phiVal; }
function phi() {
  const N = board.N, grid = board.grid, n = N * N; if (seen.length < n) return 0;
  seen.fill(0, 0, n);
  let total = 0;
  const stack = [];
  for (let i = 0; i < n; i++) {
    if (seen[i]) continue;
    const col = grid[i]; if (!col.length) continue;
    const d0 = col[col.length - 1];
    if (d0.state !== 'normal' || d0.anim) continue;
    seen[i] = 1; stack.length = 0; stack.push(i); let size = 0;
    while (stack.length) {
      const j = stack.pop(); size++;
      const x = j % N, z = (j - x) / N;
      for (const k of [x > 0 ? j - 1 : -1, x < N - 1 ? j + 1 : -1, z > 0 ? j - N : -1, z < N - 1 ? j + N : -1]) {
        if (k < 0 || seen[k]) continue;
        const c2 = grid[k]; if (!c2.length) continue;
        const d = c2[c2.length - 1];
        if (d.state === 'normal' && !d.anim && d.top === d0.top) { seen[k] = 1; stack.push(k); }
      }
    }
    total += Math.min(size, d0.top) / d0.top;
  }
  return total;
}


const slotOf = (nn, level) => ({ preset: level, ...AI_LEVELS[level], auto: [...AUTO_DEFAULT], off: [...OFF_DEFAULT], species: -1, color: -1, nn });

// 種類：eval（1 体だけニューラル・残りは CPU）／imitate（全員 CPU・その行動を写し取る）／self（全員ニューラル）／cpu（1 体だけニューラル・学ぶ）
const FLAGS = { eval: [true, false, false, false], imitate: [false, false, false, false], self: [true, true, true, true], cpu: [true, false, false, false] };
const SINK = { eval: false, imitate: false, self: true, cpu: true };

export function playGame({ kind, level = 'normal', seed = 0 }) {
  const saved = { ...settings, aiSlots: settings.aiSlots };
  Object.assign(settings, GAME);
  settings.aiSlots = Array.from({ length: GAME.players }, (_, i) => slotOf(FLAGS[kind][i], level));
  if (seed) seedRandom(seed);
  setupBoard(settings.size, settings.dens / 100, makeSetups());
  initSession(); G.state = 'play';
  const trajs = board.creatures.map(() => []);
  const shown = [];
  brain.record = SINK[kind] ? (c, x, mask, a) => trajs[c.id].push({ x, mask, a, score: c.score + SHAPE * phiNow() }) : null;
  brain.watch = kind === 'imitate' ? (c, mv) => { const a = actionIndex(mv); if (a >= 0) shown.push({ x: Float32Array.from(observe(c)), mask: Uint8Array.from(legalMask(c)), a }); } : null;
  for (let steps = 0; steps < MAX_STEPS; steps++) {
    tickNo++;
    update(1 / 30);
    if (G.state === 'over') break;
  }
  brain.record = null; brain.watch = null;
  const scores = board.creatures.map((c) => c.score);
  const ph = SHAPE * phi();
  Object.assign(settings, saved); settings.aiSlots = saved.aiSlots;
  return pack({ scores, shaped: scores.map((s) => s + ph), trajs, shown });
}

// ---- 転送用に平らな配列へ（オブジェクトの山を送るより速く、配列の持ち主を渡せる）----
function pack({ scores, shaped, trajs, shown }) {
  const flat = []; trajs.forEach((steps, who) => { for (const s of steps) flat.push([who, s]); });
  const S = flat.length, X = new Float32Array(S * IN), M = new Uint8Array(S * OUT), A = new Uint8Array(S), SC = new Float32Array(S), WHO = new Uint8Array(S);
  flat.forEach(([who, s], k) => { X.set(s.x, k * IN); M.set(s.mask, k * OUT); A[k] = s.a; SC[k] = s.score; WHO[k] = who; });
  const T = shown.length, TX = new Float32Array(T * IN), TM = new Uint8Array(T * OUT), TA = new Uint8Array(T);
  shown.forEach((s, k) => { TX.set(s.x, k * IN); TM.set(s.mask, k * OUT); TA[k] = s.a; });
  return { scores, shaped, players: trajs.length, X, M, A, SC, WHO, TX, TM, TA };
}
export const transferList = (r) => [r.X.buffer, r.M.buffer, r.A.buffer, r.SC.buffer, r.WHO.buffer, r.TX.buffer, r.TM.buffer, r.TA.buffer];

// 受け取った側で、元の形（生き物ごとの記録・写し取った行動）に戻す。x と mask は元の配列の一部を指すだけでコピーしない
export function unpack(r) {
  const trajs = Array.from({ length: r.players }, () => []);
  for (let k = 0; k < r.A.length; k++) trajs[r.WHO[k]].push({ x: r.X.subarray(k * IN, (k + 1) * IN), mask: r.M.subarray(k * OUT, (k + 1) * OUT), a: r.A[k], score: r.SC[k] });
  const shown = [];
  for (let k = 0; k < r.TA.length; k++) shown.push({ x: r.TX.subarray(k * IN, (k + 1) * IN), mask: r.TM.subarray(k * OUT, (k + 1) * OUT), a: r.TA[k] });
  return { scores: r.scores, shaped: r.shaped, trajs, shown };
}
