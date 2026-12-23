// 1 試合を最後まで回す（画面もブラウザの部品も使わない：Web Worker でも、画面のあるスレッドでも動く）。
// 学習の元になる記録（観測・できる行動の印・選んだ行動・その時の得点）を、まとめて転送できる配列にして返す。
import { AI_LEVELS, AUTO_DEFAULT, OFF_DEFAULT } from '../ai.js';
import { settings } from '../game/settings.js';
import { seedRandom } from '../game/rng.js';
import * as board from '../game/board.js'; // N・grid・creatures は盤面を作り直すたびに入れ替わるので、名前空間越しに読む
import { Net, OUT, actionIndex, brain, nets, observe, returns } from '../game/nn.js';
import { GAMMA, pack } from './packing.js';
import { cpuThink } from '../game/cpu.js';
import { features } from '../game/nn-value.js';
import { simOf } from '../game/nn-search.js';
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


// cfg：カスタム（CPU設定の細かい設定）のとき、その設定そのもの
const slotOf = (nn, level, nnw = '', cfg = null, nnDepth = 0) => (cfg ? { ...cfg, preset: 'custom', species: -1, color: -1, nn, nnw, nnDepth } : { preset: level, ...AI_LEVELS[level], auto: [...AUTO_DEFAULT], off: [...OFF_DEFAULT], species: -1, color: -1, nn, nnw, nnDepth });

// 種類：eval（1 体だけニューラル・残りは CPU）／imitate（全員 CPU・その行動を写し取る）／self（全員ニューラル）／cpu（1 体だけニューラル・学ぶ）
const FLAGS = { eval: [true, false, false, false], imitate: [false, false, false, false], dagger: [true, true, true, true], distill: [true, true, true, true], value: [true, true, true, true], self: [true, true, true, true], cpu: [true, false, false, false] };
const SINK = { value: false, eval: false, imitate: false, dagger: false, distill: false, self: true, cpu: true, duel: false };

// duel：席ごとに重み（ws[i]）か、null（ふつうの CPU）を指定する対抗戦
export function playGame({ kind, level = 'normal', cfg = null, seed = 0, ws = null, depth = 0, ddepth = 2 }) {
  const dp = kind === 'eval' || kind === 'duel' ? depth : kind === 'distill' ? ddepth : kind === 'value' ? depth : 0; // distill：先読み2手で選んだ（3手と強さがほぼ同じで4割速い）動きを写し取る // 先読みは測る試合だけ（学ぶ試合は、重みの方策どおりに遊ばせる）
  const saved = { ...settings, aiSlots: settings.aiSlots };
  Object.assign(settings, GAME);
  if (kind === 'duel') {
    ws.forEach((p, i) => { if (p) nets.set('duel' + i, new Net(p)); });
    settings.aiSlots = ws.map((p, i) => slotOf(!!p, level, 'duel' + i, cfg, dp));
  } else settings.aiSlots = Array.from({ length: GAME.players }, (_, i) => slotOf(FLAGS[kind][i], level, '', cfg, dp));
  if (seed) seedRandom(seed);
  setupBoard(settings.size, settings.dens / 100, makeSetups());
  initSession(); G.state = 'play';
  const trajs = board.creatures.map(() => []);
  const shown = [];
  const explore0 = brain.explore; brain.explore = SINK[kind] ? 1 : kind === 'dagger' ? 0.8 : 0.4; // 学ぶ試合はばらつきを残し、測る・遊ぶ時は一番よい行動に寄せる
  brain.record = SINK[kind] ? (c, x, mask, a) => trajs[c.id].push({ x, mask, a, score: c.score + SHAPE * phiNow() }) : null;
  brain.watch = kind === 'imitate' ? (c, mv) => { const a = actionIndex(mv); if (a < 0) return; const m = new Uint8Array(OUT), x = observe(c, undefined, m); if (m[a]) shown.push({ x, mask: m, a }); } : null;
  // dagger：ニューラルが動いた局面で、ふつうのCPUならどうするかを正解にする。distill：先読みが選んだ動きを正解にする
  brain.teach = kind === 'dagger' ? (c, x, m) => {
    const mv = cpuThink(c); if (!mv) return;
    const a = actionIndex(mv); if (a >= 0 && m[a]) shown.push({ x: Float32Array.from(x), mask: Uint8Array.from(m), a });
  } : null;
  brain.pick = kind === 'distill' ? (c, x, m, a) => { shown.push({ x: Float32Array.from(x), mask: Uint8Array.from(m), a }); } : null;
  // value：価値関数の学習用。局面ごとの特徴と、そのあとの得点の増え方（割引合計）を集める（画面の中だけで使う）
  const vtraj = board.creatures.map(() => []);
  brain.vrec = kind === 'value' ? (c) => { vtraj[c.id].push({ f: Float32Array.from(features(simOf(c))), score: c.score + SHAPE * phiNow() }); } : null;
  for (let steps = 0; steps < MAX_STEPS; steps++) {
    tickNo++;
    update(1 / 30);
    if (G.state === 'over') break;
  }
  brain.record = null; brain.watch = null; brain.vrec = null; brain.teach = null; brain.pick = null; brain.explore = explore0;
  if (kind === 'duel') for (let i = 0; i < ws.length; i++) nets.delete('duel' + i);
  const scores = board.creatures.map((c) => c.score);
  const ph = SHAPE * phi();
  if (kind === 'value') {
    const vx = [], vy = [];
    vtraj.forEach((steps, i) => { if (!steps.length) return; const G = returns(steps, scores[i] + ph, GAMMA); steps.forEach((s, k) => { vx.push(s.f); vy.push(G[k]); }); });
    Object.assign(settings, saved); settings.aiSlots = saved.aiSlots;
    return { scores, vx, vy };
  }
  Object.assign(settings, saved); settings.aiSlots = saved.aiSlots;
  return pack({ scores, shaped: scores.map((s) => s + ph), trajs, shown });
}
