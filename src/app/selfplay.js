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
//   duel    席ごとに重みを指定する対抗戦（重み対抗戦・アリーナ）
// ■ 画面の部品は使わず、乱数の種 seed を決めれば同じ展開になる（再現・評価の比較のため）
import { presetSlot } from './ai-slot.js';
import { settings } from '../game/settings.js';
import { seedRandom } from '../game/rng.js';
import * as board from '../game/board.js'; // N・grid・creatures は盤面を作り直すたびに入れ替わるので、名前空間越しに読む
import { brain, nets } from '../game/nn.js';
import { Net, OUT } from '../game/nn-net.js';
import { actionIndex, observe } from '../game/nn-observe.js';
import { searchCfg } from '../game/nn-search.js';
import { pack } from './packing.js';
import { cpuThink } from '../game/cpu.js';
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
const seen = new Uint8Array(4096); // 同じ目のつながりを数えるときの「見た」印
// 同じコマのうちに何度も呼ばれる（CPU が 4 体とも考える）ので、コマごとに 1 回だけ数える
// tickNo：コマの通し番号（コマが変わったら phi を数え直す）
let tickNo = 0, phiTick = -1, phiVal = 0;
function phiNow() { if (phiTick !== tickNo) { phiTick = tickNo; phiVal = phi(); } return phiVal; } // 盤面の良さ。1コマの間は同じなので、1度だけ計算する
// マス i のいちばん上の、止まっているサイコロ（無ければ null）
function restingTop(i) {
  const col = board.grid[i], d = col.length ? col[col.length - 1] : null;
  return d && d.state === 'normal' && !d.anim ? d : null;
}
const stack = []; // 塊をたどる作業用の置き場
// マス i から、上の目が top で隣どうしにつながる塊の大きさ。たどったマスには seen の印を付ける
function groupFrom(i, top) {
  const N = board.N; let size = 0;
  seen[i] = 1; stack.push(i);
  while (stack.length) {
    const j = stack.pop(), x = j % N, z = (j - x) / N; size++;
    for (const k of [x > 0 ? j - 1 : -1, x < N - 1 ? j + 1 : -1, z > 0 ? j - N : -1, z < N - 1 ? j + N : -1]) {
      if (k >= 0 && !seen[k] && restingTop(k)?.top === top) { seen[k] = 1; stack.push(k); }
    }
  }
  return size;
}
// 盤面全体の phi を数える：止まっているサイコロの、同じ目の塊ごとに min(数, 目)÷目 を足す
function phi() {
  const n = board.N * board.N; if (seen.length < n) return 0;
  seen.fill(0, 0, n);
  let total = 0;
  for (let i = 0; i < n; i++) {
    const d = seen[i] ? null : restingTop(i);
    if (d) total += Math.min(groupFrom(i, d.top), d.top) / d.top;
  }
  return total;
}

// 席（AIの設定）を作る。nn：ニューラルか／level：通常CPUの強さ／nnw：使う重みの名前（対抗戦用）／nnDepth：先読みの手数／
// nnMix：先読みで決まらない時に通常CPUの考え方を使うか（併用。重みを学ぶ・比べる試合では使わない）
// cfg：カスタム（CPU設定の細かい設定）のとき、その設定そのもの
function slotOf(nn, level, nnw = '', cfg = null, nnDepth = 0, nnMix = false) {
  // 他の CPU の強さ：細かい設定があればそれ、無ければ段階の名前
  const base = cfg ? { ...cfg, preset: 'custom', species: -1, color: -1 } : presetSlot(level);
  return { ...base, nn, nnw, nnDepth, nnMix };
}

// 席ごとの「ニューラルか」。種類：eval（1 体だけニューラル・残りは CPU）／imitate（全員 CPU・その行動を写し取る）／self（全員ニューラル）／cpu（1 体だけニューラル・学ぶ）
const ALL = [true, true, true, true], FIRST = [true, false, false, false], NONE = [false, false, false, false];
const FLAGS = { eval: FIRST, imitate: NONE, dagger: ALL, distill: ALL, self: ALL, cpu: FIRST }; // 試合の種類ごとの、ニューラルが動かす席（最初の1匹・全員・なし）
// SINK：学ぶために行動の記録（観測・選んだ手・得点）を残す種類（true）。まね系は記録でなく shown（正解つき）を残す
const SINK = { eval: false, imitate: false, dagger: false, distill: false, self: true, cpu: true, duel: false };

// 種をそのまま乱数（xorshift32）の状態にすると、連番の種では最初に引く値が似て、生き物の種類（動く速さが変わる）が偏る。
// そのため、かき混ぜた値を状態にする（同じ種なら同じ展開になるのは変わらない）
const mixSeed = (n) => { let z = Math.imul(n | 0, 0x9e3779b1); z ^= z >>> 16; z = Math.imul(z, 0x85ebca6b); z ^= z >>> 13; z = Math.imul(z, 0xc2b2ae35); return (z ^ (z >>> 16)) || 1; };

// 学ぶ試合はばらつきを残し、測る・遊ぶ時は一番よい行動に寄せる（softmax の温度）
const EXPLORE = { learn: 1, dagger: 0.8, best: 0.4 };
const exploreOf = (kind) => (SINK[kind] ? EXPLORE.learn : kind === 'dagger' ? EXPLORE.dagger : EXPLORE.best);
// 先読みの手数：先読みは測る試合だけ（学ぶ試合は、重みの方策どおりに遊ばせる）。distill は先読みで選んだ動きを写し取る
const depthOf = (kind, depth, ddepth) => (kind === 'distill' ? ddepth : ['eval', 'duel'].includes(kind) ? depth : 0);
// 席の設定を作る。対抗戦（duel）では、重みに 'duel0'〜 の名前を付けて席ごとに使わせる
function makeSeats({ kind, level, nnLevel, cfg, ws, mix, players, foes }, dp) {
  if (kind !== 'duel') {
    return Array.from({ length: players }, (_, i) => {
      // 選んだ相手は、相手と対戦する試合（cpu・eval）の、2番目より後ろの席に座る
      if (i && foes && (kind === 'cpu' || kind === 'eval')) return foeSlot(foes[i - 1], i, dp);
      const nn = FLAGS[kind] === ALL || (FLAGS[kind] === FIRST && !i);
      return slotOf(nn, (nn && nnLevel) || level, '', cfg, dp, kind === 'eval' && mix);
    });
  }
  ws.forEach((p, i) => { if (p) nets.set('duel' + i, new Net(p)); });
  return ws.map((p, i) => slotOf(!!p, level, 'duel' + i, cfg, dp));
}
// i 番目の席に座る、選んだ相手。保存した重みを持つなら 'foe1'〜 の名前で使わせる。cur は、学んでいる重み（名前なし）
function foeSlot(f, i, dp) {
  if (f.p) nets.set('foe' + i, new Net(f.p));
  return slotOf(f.cur || !!f.p, f.level, f.p ? 'foe' + i : '', f.cfg, dp);
}
const NO_HOOKS = { record: null, watch: null, teach: null, pick: null }; // 試合中に差し込む記録や手本を、全部外したもの
// 思考のたびに呼ばれる差し込み口（nn.js の brain）を、試合の種類に合わせて作る。log：記録を入れる所
function makeHooks(kind, { trajs, shown }) {
  const scoreNow = (c) => c.score + SHAPE * phiNow(); // 学習に使う点：本当の点に、盤面の良さを少し足す
  const show = (x, m, a) => shown.push({ x: Float32Array.from(x), mask: Uint8Array.from(m), a }); // まねの手本として見せる局面を1つ足す
  // 他のCPUとの対戦で学ぶのは1番目の席だけ（重みを持つ相手の動きは、学習に混ぜない）
  if (SINK[kind]) return { ...NO_HOOKS, record: (c, x, mask, a) => { if (kind !== 'cpu' || !c.id) trajs[c.id].push({ x, mask, a, score: scoreNow(c) }); } };
  switch (kind) {
    // ふつうのCPUが選んだ動きを正解にする
    case 'imitate': return { ...NO_HOOKS, watch: (c, mv) => {
      const a = actionIndex(mv); if (a < 0) return;
      const m = new Uint8Array(OUT), x = observe(c, undefined, m);
      if (m[a]) shown.push({ x, mask: m, a });
    } };
    // ニューラルが動いた局面で、ふつうのCPUならどうするかを正解にする
    case 'dagger': return { ...NO_HOOKS, teach: (c, x, m) => { const mv = cpuThink(c); if (!mv) return; const a = actionIndex(mv); if (a >= 0 && m[a]) show(x, m, a); } };
    // 先読みが選んだ動きを正解にする
    case 'distill': return { ...NO_HOOKS, pick: (c, x, m, a) => { show(x, m, a); } };
  }
  return NO_HOOKS;
}

// 用意した試合を、時間切れ（over）まで、または上限のコマ数まで進める（1コマ＝1/30秒）。
// 記録の差し込み口 hooks と「ためし」の大きさ explore は、この試合の間だけ付けて、終わったら戻す
function runMatch(hooks, explore) {
  const before = brain.explore;
  Object.assign(brain, hooks, { explore });
  for (let steps = 0; steps < MAX_STEPS && G.state !== 'over'; steps++) { tickNo++; update(1 / 30); }
  Object.assign(brain, NO_HOOKS, { explore: before });
}
// 1試合を最後まで回して、記録を返す。
//   seed：乱数の種（0なら固定しない）／depth：測る試合の先読みの手数／ddepth：distill の先読みの手数
//   nnLevel：ニューラルの席だけ、考える時間などの設定をこの強さにする（無指定なら level と同じ。scripts/nn-eval.mjs が使う）
//   budget：測る試合（eval・duel）の、先読みの時間上限（ミリ秒。0＝なし）
//   mix：測る試合（eval）で、ニューラルの席を併用にする（scripts/nn-eval.mjs が使う）
//   ws：対抗戦（duel）で、席ごとの重みか null（ふつうの CPU）
//   players：参加する数（対抗戦は 4）／foes：選んだ相手（players - 1 体ぶんの { level, cfg, p, cur }。無ければ全員 level）
export function playGame({ kind, level = 'normal', nnLevel = '', cfg = null, seed = 0, ws = null, depth = 0, ddepth = 2, mix = false, players = GAME.players, foes = null, budget = 0 }) {
  const saved = { ...settings, aiSlots: settings.aiSlots }; // 終わったら元の設定に戻す（画面のあるスレッドで回しても、遊んでいる設定を壊さない）
  Object.assign(settings, GAME, { players: ws ? GAME.players : players });
  settings.aiSlots = makeSeats({ kind, level, nnLevel, cfg, ws, mix, players, foes }, depthOf(kind, depth, ddepth));
  if (seed) seedRandom(mixSeed(seed));
  setupBoard(settings.size, settings.dens / 100, makeSetups());
  initSession(); G.state = 'play';
  const perCreature = () => board.creatures.map(() => []); // 生き物の数だけの空の一覧
  // trajs：生き物ごとの行動の記録（self・cpu）／shown：正解つきの局面（まね・dagger・distill）
  const log = { trajs: perCreature(), shown: [] };
  const limit = searchCfg.budget; // 時間上限は別のスレッドに届かないので、試合ごとに渡す（学ぶ試合には付けない）
  searchCfg.budget = kind === 'eval' || kind === 'duel' ? budget : 0;
  runMatch(makeHooks(kind, log), exploreOf(kind));
  searchCfg.budget = limit;
  if (kind === 'duel') for (let i = 0; i < ws.length; i++) nets.delete('duel' + i);
  for (let i = 1; i < players; i++) nets.delete('foe' + i);
  const scores = board.creatures.map((c) => c.score);
  const ph = SHAPE * phi(), shaped = scores.map((s) => s + ph); // 最後の盤面の「そろいかけ」の分。最後の行動の価値に足す
  Object.assign(settings, saved);
  return pack({ scores, shaped, trajs: log.trajs, shown: log.shown });
}
