// 1 試合を最後まで回す（画面もブラウザの部品も使わない：Web Worker でも、画面のあるスレッドでも動く）。
// 学習の元になる記録（観測・できる行動の印・選んだ行動・その時の得点）を、まとめて転送できる配列にして返す。
//
// ■ 試合の種類（kind）と、だれがニューラルか（FLAGS：席0〜3）
//   eval    席0だけニューラル、ほかは通常CPU。強さを測る（先読みあり／なし）。記録は残さない
//   imitate 全員が通常CPU。その行動を「正解」として写し取る（まね学習）
//   dagger  全員ニューラル。ニューラルが動いた局面で、通常CPUならどうするかを正解にする
//   distill 全員ニューラル。先読みが選んだ手を正解にする（先読みの結果を重みに焼き込む）
//   self    全員ニューラル。結果の得点で方策勾配の学習（自己対戦）
//   cpu     席0だけニューラルで学ぶ。ほかは通常CPU（他のCPUとの対戦で学習）
//   value   先読みの価値関数の学習用に、局面の特徴とその後の得点を集める
//   duel    席ごとに重みを指定する対抗戦（重み対抗戦・アリーナ）
// ■ 画面の部品は使わず、乱数の種 seed を決めれば同じ展開になる（再現・評価の比較のため）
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

// 学習・評価で遊ぶ試合の設定（盤の広さ・サイコロの密度・人数・制限時間など）。遊ぶ前に settings へ上書きして、終わったら戻す
export const GAME = { size: 12, dens: 25, players: 4, control: 'watch', time: 60, endFill: 80, countdown: 0, spawn: 400 };
const MAX_STEPS = 30 * 200; // 1試合の上限コマ数（1コマ＝1/30秒。200秒ぶん）。無限に続かないための保険

// ---- 学習の手がかり（得点だけだと、消えるまでが遠くて学びにくいので、消える一歩手前の進み具合も足す）----
// 同じ目が隣どうしでつながった組ごとに min(数, 目)/目 を足した値：目の数だけつながれば 1（そろって消える）
// SHAPE：そろいかけの進み具合（phi）を得点に換算する倍率。学習の時だけ得点に足す（本当の得点には含めない）
const SHAPE = 20;
const seen = new Uint8Array(4096);
// 同じコマのうちに何度も呼ばれる（CPU が 4 体とも考える）ので、コマごとに 1 回だけ数える
// tickNo：コマの通し番号（コマが変わったら phi を数え直す）
let tickNo = 0, phiTick = -1, phiVal = 0;
function phiNow() { if (phiTick !== tickNo) { phiTick = tickNo; phiVal = phi(); } return phiVal; }
// 盤面全体の phi を数える：止まっているサイコロの、同じ目の塊ごとに min(数, 目)÷目 を足す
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


// 席（AIの設定）を作る。nn：ニューラルか／level：通常CPUの強さ／nnw：使う重みの名前（対抗戦用）／nnDepth：先読みの手数／
// nnMix：先読みで決まらない時に通常CPUの考え方を使うか（併用。重みを学ぶ・比べる試合では使わない）
// cfg：カスタム（CPU設定の細かい設定）のとき、その設定そのもの
const slotOf = (nn, level, nnw = '', cfg = null, nnDepth = 0, nnMix = false) => (cfg ? { ...cfg, preset: 'custom', species: -1, color: -1, nn, nnw, nnDepth, nnMix } : { preset: level, ...AI_LEVELS[level], auto: [...AUTO_DEFAULT], off: [...OFF_DEFAULT], species: -1, color: -1, nn, nnw, nnDepth, nnMix });

// 席ごとの「ニューラルか」。種類：eval（1 体だけニューラル・残りは CPU）／imitate（全員 CPU・その行動を写し取る）／self（全員ニューラル）／cpu（1 体だけニューラル・学ぶ）
const FLAGS = { eval: [true, false, false, false], imitate: [false, false, false, false], dagger: [true, true, true, true], distill: [true, true, true, true], value: [true, true, true, true], self: [true, true, true, true], cpu: [true, false, false, false] };
// SINK：学ぶために行動の記録（観測・選んだ手・得点）を残す種類（true）。まね系は記録でなく shown（正解つき）を残す
const SINK = { value: false, eval: false, imitate: false, dagger: false, distill: false, self: true, cpu: true, duel: false };

// 種をそのまま乱数（xorshift32）の状態にすると、連番の種では最初に引く値が似て、生き物の種類（動く速さが変わる）が偏る。
// そのため、かき混ぜた値を状態にする（同じ種なら同じ展開になるのは変わらない）
const mixSeed = (n) => { let z = Math.imul(n | 0, 0x9e3779b1); z ^= z >>> 16; z = Math.imul(z, 0x85ebca6b); z ^= z >>> 13; z = Math.imul(z, 0xc2b2ae35); return (z ^ (z >>> 16)) || 1; };

// 1試合を最後まで回して、記録を返す。
//   seed：乱数の種（0なら固定しない）／depth：測る試合の先読みの手数／ddepth：distill の先読みの手数
//   nnLevel：ニューラルの席だけ、考える時間などの設定をこの強さにする（無指定なら level と同じ。scripts/nn-eval.mjs が使う）
//   mix：測る試合（eval）で、ニューラルの席を併用にする（scripts/nn-eval.mjs が使う）
// duel：席ごとに重み（ws[i]）か、null（ふつうの CPU）を指定する対抗戦
export function playGame({ kind, level = 'normal', nnLevel = '', cfg = null, seed = 0, ws = null, depth = 0, ddepth = 2, mix = false }) {
  const dp = kind === 'eval' || kind === 'duel' ? depth : kind === 'distill' ? ddepth : kind === 'value' ? depth : 0; // distill：先読み2手で選んだ（3手と強さがほぼ同じで4割速い）動きを写し取る // 先読みは測る試合だけ（学ぶ試合は、重みの方策どおりに遊ばせる）
  const saved = { ...settings, aiSlots: settings.aiSlots }; // 終わったら元の設定に戻す（画面のあるスレッドで回しても、遊んでいる設定を壊さない）
  Object.assign(settings, GAME);
  if (kind === 'duel') {
    ws.forEach((p, i) => { if (p) nets.set('duel' + i, new Net(p)); });
    settings.aiSlots = ws.map((p, i) => slotOf(!!p, level, 'duel' + i, cfg, dp));
  } else settings.aiSlots = Array.from({ length: GAME.players }, (_, i) => slotOf(FLAGS[kind][i], (FLAGS[kind][i] && nnLevel) || level, '', cfg, dp, kind === 'eval' && mix));
  if (seed) seedRandom(mixSeed(seed));
  setupBoard(settings.size, settings.dens / 100, makeSetups());
  initSession(); G.state = 'play';
  const trajs = board.creatures.map(() => []); // 生き物ごとの行動の記録（self・cpu で使う）
  const shown = [];                            // 正解つきの局面（まね・dagger・distill で使う）
  const explore0 = brain.explore; brain.explore = SINK[kind] ? 1 : kind === 'dagger' ? 0.8 : 0.4; // 学ぶ試合はばらつきを残し、測る・遊ぶ時は一番よい行動に寄せる
  // ここから、思考のたびに呼ばれる差し込み口を、この試合の種類に合わせて付ける（試合の最後に全部外す）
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
  // 試合を進める：1コマ＝1/30秒。時間切れ（over）まで、または上限まで
  for (let steps = 0; steps < MAX_STEPS; steps++) {
    tickNo++;
    update(1 / 30);
    if (G.state === 'over') break;
  }
  brain.record = null; brain.watch = null; brain.vrec = null; brain.teach = null; brain.pick = null; brain.explore = explore0;
  if (kind === 'duel') for (let i = 0; i < ws.length; i++) nets.delete('duel' + i);
  const scores = board.creatures.map((c) => c.score);
  const ph = SHAPE * phi(); // 最後の盤面の「そろいかけ」の分。最後の行動の価値に足す（shaped）
  if (kind === 'value') {
    const vx = [], vy = [];
    vtraj.forEach((steps, i) => { if (!steps.length) return; const G = returns(steps, scores[i] + ph, GAMMA); steps.forEach((s, k) => { vx.push(s.f); vy.push(G[k]); }); });
    Object.assign(settings, saved); settings.aiSlots = saved.aiSlots;
    return { scores, vx, vy };
  }
  Object.assign(settings, saved); settings.aiSlots = saved.aiSlots;
  return pack({ scores, shaped: scores.map((s) => s + ph), trajs, shown });
}
