// ニューラル CPU の対戦学習：画面を描かず、ゲームの中身（update）だけを回して自己対戦し、方策勾配で重みを育てる
// 4体すべてがニューラル CPU（同じ重みを共有）の自己対戦で学び、ときどき「ふつう」のCPUとも対戦して強さを測る
// 試合は Web Worker の群れで並列に回し、重みの更新も専用の Worker で行う。いまの重みは weights.js、保存枠とファイルは weight-slots.js
import { brain } from '../game/nn.js';
import { Learner } from '../game/nn-learn.js';
import { G } from './state.js';
import { audio, fx } from './core.js';
import { toTitle } from './flow.js';
import { playGame } from './selfplay.js';
import { isMimic, toSamples, transferList } from './packing.js';
import { foeLabel, foeSpecs, levelName, oppSpec } from './opponent.js';
import { changed, ctl, mean, trainer } from './train-state.js';
import { loadBrain } from './weight-slots.js';
import { bestInfo, save, trackBest } from './weights.js';
import { KEYS } from '../data/storage-keys.js';
import { MIMIC_TEXT } from '../data/texts.js';
import { loadJSON, loadStr, saveJSON, saveStr } from '../game/storage.js';

export * from './opponent.js';
export * from './train-state.js';
export * from './weight-slots.js';
export * from './weights.js';
// IMITATE_UPDATES：基礎の学習（まね・dagger・distill の 3 段）の更新回数。これを超えたら自己対戦／他CPU対戦へ進む
// EVAL_GAMES：強さを測る試合数／VARY_MAX：可変の時、間隔を広げる上限（指定の何倍まで）
//
// ■ 学習の全体像（loop）
//   1. 重みを Worker の群れに配り、試合を並列に回す（いまの重みで gpu 試合）
//   2. その間に、前の更新の学習（learn）を終わらせて新しい重みにする（重みは 1 回ぶん古いまま遊ぶので、待ち時間が出ない）
//   3. 回し終えた試合を learn に渡す。まね系は正解を当てる学習、ほかは方策勾配
//   4. 間隔（固定か可変。trainer.every・vary）ごとに強さを測って（evaluate）、ベストを覚える
const IMITATE_UPDATES = 900, EVAL_GAMES = 2, VARY_MAX = 16;

// ---- 学習の流れ ----
// 試合は Web Worker の群れ（並列数ぶん）で同時に回す。1 回の更新ぶん（並列数と 4 の大きい方）の試合を同じ重みで回し終えてから学ぶ。
// Worker が作れない端末では、メインスレッドで 1 試合ずつ回す。
// 並列数（同時に回す試合の数）の初期値：コア数 −1（スマホは 2）まで。端末に覚えた値があればそれ
const maxPar = () => Math.max(1, Math.min(8, (navigator.hardwareConcurrency || 2) - 1)); // 並列の上限：CPU の数より1つ少なく（画面のために空ける）、8 まで
trainer.par = Math.min(maxPar(), /Mobi|Android|iPhone|iPad/.test(navigator.userAgent) ? 2 : maxPar());
// 前に選んだ並列の数
const savedPar = +loadStr(KEYS.nnPar); if (savedPar >= 1) trainer.par = Math.min(savedPar, 8);
trainer.gpu = 4;   // 1 回の更新に使う試合数（多いほど安定、少ないほど更新が速い）
// 前に選んだ、1回の更新に使う試合数
const savedGames = +loadStr(KEYS.nnGames); if (savedGames >= 4) trainer.gpu = Math.min(savedGames, 32);
// 1回の更新に使う試合数を n に近い 4 の倍数（4〜32）にして、端末に残す
export function setGames(n) {
  trainer.gpu = Math.max(4, Math.min(32, Math.round(n / 4) * 4 || 4));
  saveStr(KEYS.nnGames, String(trainer.gpu));
  changed();
}
// 強さを測る間隔（前に選んだ値。初めは 5 回ごとの固定）
const savedEval = loadJSON(KEYS.nnEval);
trainer.every = Math.max(1, Math.min(100, savedEval?.every | 0 || 5)); trainer.vary = !!savedEval?.vary;
trainer.gap = trainer.every; // いまの間隔（可変の時は広がる）
let measured = 0; // 最後に強さを測った時の更新の回数
// 強さを測る間隔を変えて、端末に残す。every：更新の回数（1〜100）、vary：可変にするか
export function setEval(every, vary) {
  trainer.every = Math.max(1, Math.min(100, every | 0 || 1)); trainer.vary = !!vary; trainer.gap = trainer.every;
  saveJSON(KEYS.nnEval, { every: trainer.every, vary: trainer.vary });
  changed();
}
// この更新の後に強さを測るか。固定は回数の倍数の時、可変は前の測定から gap 回たった時
const evalDue = () => (trainer.vary ? trainer.updates - measured >= trainer.gap : trainer.updates % trainer.every === 0);
// 測った後に、次の間隔を決める。improved：ベストを更新した（まだベストが無い時も含む）
function nextGap(improved) {
  measured = trainer.updates;
  trainer.gap = !trainer.vary || improved ? trainer.every : Math.min(trainer.gap * 2, trainer.every * VARY_MAX);
}
// 同時に回す試合の数を n（1〜8）にして、端末に残す。次に学習を始めた時から使う
export function setPar(n) {
  trainer.par = Math.max(1, Math.min(8, n | 0 || 1));
  saveStr(KEYS.nnPar, String(trainer.par));
  changed();
}

// pool：試合の Worker 群／ver：重みの世代（更新のたびに増える。Worker が古い重みなら新しいのを送る）／seedNo・jobNo：乱数の種・仕事番号の連番／
// timer・clock：メインスレッドで回す時の合間の時計／wake：画面が消えないための権利／gen：学習の世代（止めたら増えて、古いループを終わらせる）
let pool = [], ver = 0, seedNo = 0, jobNo = 0, timer = 0, clock = null, wake = null, gen = 0;
const waiting = new Map();   // 試合の番号 → 結果を待つ約束

// 試合の Worker を n 個作る。1つも作れない端末では空を返す（メインスレッドで1試合ずつ回す）
function makePool(n) {
  // 係（Worker）を n 人雇う。作れなければ、この画面の中で回す
  const ws = [];
  try {
    for (let i = 0; i < n; i++) {
      const w = new Worker(new URL('./selfplay-worker.js', import.meta.url), { type: 'module' });
      w.sent = -1; w.busy = false;
      w.onmessage = (e) => { w.busy = false; const f = waiting.get(e.data.id); if (f) { waiting.delete(e.data.id); f(e.data); } pump(); };
      w.onerror = () => { w.failed = true; };
      ws.push(w);
    }
  } catch (e) { for (const w of ws) w.terminate(); return []; }
  return ws;
}
// 仕事の待ち行列と、空いている Worker への割り当て。Worker の重みが古ければ（w.sent !== ver）、仕事に新しい重みを付けて送る
const queue = [];
// 空いた係に、待っている試合を渡す
function pump() {
  for (const w of pool) {
    if (w.busy || !queue.length) continue;
    const j = queue.shift(); w.busy = true;
    if (w.sent !== ver) { j.p = brain.net.p; j.ver = ver; w.sent = ver; }
    w.postMessage(j);
  }
}
// 1試合ぶんの指定：相手・人数・先読みの手数・乱数の種
const jobOf = (kind) => ({ kind, ...oppSpec(), ...foeSpecs(), depth: trainer.depth, budget: trainer.budget, ddepth: trainer.distillDepth, seed: (Date.now() + (++seedNo) * 7919) % 2147483646 + 1 });
// 試合を n 個回して、結果の配列を返す
function runGames(kind, n) {
  if (!pool.length) return Promise.resolve([]);
  // 結果が届く順番はばらばらでよい。全部そろったら進む
  const ps = Array.from({ length: n }, () => new Promise((res) => {
    const id = ++jobNo; waiting.set(id, res);
    queue.push({ id, ...jobOf(kind) });
  }));
  pump();
  return Promise.all(ps);
}
// 1回待つ（画面を固めないため）。タブが裏にあっても止まりにくい Worker の時計を使い、無ければ setTimeout
const tick = () => new Promise((resolve) => {
  const done = () => { timer = 0; resolve(); }; // 時間が来た
  if (clock) { timer = 1; clock.onmessage = done; clock.postMessage(0); } else timer = setTimeout(done, 0);
});
// 画面が裏に回ると遅くなる普通のタイマーの代わりに、別の係に時間を計らせる
function makeClock() {
  try {
    const url = URL.createObjectURL(new Blob(['onmessage=()=>setTimeout(()=>postMessage(0),0)'], { type: 'text/javascript' }));
    const w = new Worker(url); URL.revokeObjectURL(url); return w;
  } catch (e) { return null; }
}
async function keepAwake(on) {   // 画面が消えて止まらないように（使えない端末では何もしない）
  try {
    if (on) wake = await navigator.wakeLock?.request('screen');
    else if (wake) { await wake.release(); wake = null; }
  } catch (e) { wake = null; }
}
// 並列に回せないとき：メインスレッドで 1 試合ずつ（間に時計を挟んで画面を固めない）
async function playInline(kind, n, my) {
  const out = [];
  for (let i = 0; i < n; i++) {
    if (gen !== my) return out;
    await tick();
    out.push(playGame(jobOf(kind)));
  }
  return out;
}
const games = (kind, n, my) => (pool.length ? runGames(kind, n) : playInline(kind, n, my)); // 試合を n 回：係がいれば任せ、いなければここで回す

// 基礎の学習は 3 段：ふつうのCPUの動きを見る → 自分で動いた局面をふつうのCPUに直してもらう → 先読みが選んだ動きを写す
export const mimicKind = () => (trainer.updates < IMITATE_UPDATES / 3 ? 'imitate' : trainer.updates < IMITATE_UPDATES * 2 / 3 ? 'dagger' : 'distill');
// 学習中の文：基礎の学習（まね）は段ごと、そのあとは相手ごと。m：いまの仕事（'eval' なら強さの測定）
function statusText(m) {
  if (m === 'eval') return '強さを測っています…';
  if (trainer.phase === 'imitate') return MIMIC_TEXT[mimicKind()].replace('{level}', levelName());
  return trainer.opp.mode === 'cpu' ? `${foeLabel()}と対戦して学習中…` : '自己対戦で学習中…';
}

// 強さを測る：先読みありで通常CPUと EVAL_GAMES 試合して、ニューラルとCPUの平均得点を記録する。ベストの重みも更新
async function evaluate(my) {
  // 止められた後に届いた結果は捨てる（my は始めた回の番号）
  const rs = await games('eval', EVAL_GAMES, my); if (gen !== my || !rs.length) return;
  trainer.evals.push({ u: trainer.updates, nn: mean(rs.map((r) => r.scores[0])), cpu: mean(rs.map((r) => mean(r.scores.slice(1)))) });
  const before = bestInfo()?.score;
  trackBest();
  const best = bestInfo()?.score;
  nextGap(best === undefined || best !== before);
  save();
}

// 学ぶ：専用の Worker があればそこで（メインスレッドは止まらない）。なければメインスレッドで。新しい重みを入れたら終わり
let lw = null;
// rs：試合の記録の束。まね系は学習率 0.003 で、正解を当てる更新。戻り値は「更新が終わった」時に解ける約束
function learn(rs, kind) {
  // まねの段階は、学ぶ速さを固定する
  const lr = isMimic(kind) ? 0.003 : undefined;
  if (!ctl.learner) {
    ctl.learner = lw ? { lr } : new Learner(brain.net, lr ? { lr } : {});
    if (lw) lw.postMessage({ op: 'init', p: brain.net.p.slice(), lr: lr ?? 0.003 });
  }
  if (!lw) { ctl.learner.update(toSamples(rs, kind), isMimic(kind)); return Promise.resolve(); }
  return new Promise((res) => {
    lw.onmessage = (e) => { brain.net.p.set(e.data.p); res(); };
    const bufs = rs.flatMap((r) => transferList(r));
    lw.postMessage({ op: 'update', kind, raws: rs }, bufs);
  });
}

// 学び終えた更新を1つ記録する（重みの世代を進め、時々保存し、時々強さを測る）。scores：その更新に使った試合の得点
async function recordUpdate({ kind, scores }, my) {
  ver++; trainer.updates++;
  const mimic = isMimic(kind), graduated = mimic && trainer.updates >= IMITATE_UPDATES; // まねが済んだら、自己対戦へ移る
  if (!mimic) trainer.hist.push(mean(scores));
  const measure = mimic ? graduated : evalDue();
  if (trainer.updates % 2 === 0 && (mimic || !measure)) save(); // 強さを測る時は、測った後に保存される
  if (graduated) { trainer.phase = 'self'; ctl.learner = null; }
  if (measure) { trainer.status = statusText('eval'); changed(); await evaluate(my); }
}
// 他の CPU と対戦した結果を、直近 60 試合ぶん残す（画面の勝率とグラフ用）
function recordMatches(rs) {
  for (const { scores: [nn, ...others] } of rs) trainer.recent.push({ nn, opp: mean(others), win: nn > Math.max(...others) });
  trainer.recent.splice(0, Math.max(0, trainer.recent.length - 60));
  trainer.live.push(mean(trainer.recent.map((x) => x.nn)));
}
// いま学ぶ試合の種類：まねの段階（imitate・dagger・distill）か、対戦の相手（cpu・self）
const lessonKind = () => (trainer.phase === 'imitate' ? mimicKind() : trainer.opp.mode === 'cpu' ? 'cpu' : 'self');
// 学習の流れ。1 回の更新ぶんの試合を、いまの重みで回して学ぶのをくり返す。学んでいる間に次の試合を回しておく（重みは 1 回ぶん古いまま遊ぶ）。
// my：始めた回の番号（gen と違えば、止められた後なので終わる）
async function loop(my) {
  let pend = null; // 学んでいる最中の更新：{ done 終わりの約束, kind, scores }
  while (trainer.running && gen === my) {
    const w = pool.length || 1, n = Math.ceil(trainer.gpu / w) * w;   // 並列数の倍数にして、遊ぶ Worker を作らない
    const kind = lessonKind();
    trainer.status = statusText('train'); changed();
    const playing = games(kind, n, my);
    // 前の更新の計算が終わるのを待って、記録する
    if (pend) {
      const last = pend; pend = null;
      await last.done; if (gen !== my) return;
      await recordUpdate(last, my); if (gen !== my) return;
    }
    const rs = await playing; if (gen !== my) return;
    if (isMimic(kind) && trainer.phase !== 'imitate') continue; // 学ぶ段階が変わった：古いまねの試合は使わない
    trainer.games += rs.length;
    if (kind === 'cpu') recordMatches(rs);
    pend = { done: learn(rs, kind), kind, scores: rs.map((r) => (kind === 'cpu' ? r.scores[0] : mean(r.scores))) };
    changed();
    if (!pool.length) await tick();
  }
}

// 学習を始める：重みを用意 → 音を消す → Worker を作る → loop を動かす。タイトル画面からだけ始められる
export async function startTraining() {
  if (trainer.running || G.state !== 'title') return false;
  await loadBrain();
  G.training = true; audio.muted = true; fx.setMuted(true);
  trainer.running = true; ctl.learner = null; ver++; queue.length = 0;
  trainer.gap = trainer.every; measured = trainer.updates; // 間隔は、始めるたびに指定の値から
  pool = makePool(Math.max(1, trainer.par)); if (pool.length < 1 || trainer.par < 1) pool = [];
  lw = null; if (pool.length) { try { lw = new Worker(new URL('./learner-worker.js', import.meta.url), { type: 'module' }); } catch (e) { lw = null; } }
  clock = makeClock(); keepAwake(true);
  trainer.status = '学習を始めます…'; changed();
  const my = ++gen; loop(my).catch((e) => { trainer.status = '学習が止まりました：' + e.message; stopTraining(); });
  return true;
}
// 学習を止める：Worker を全部止めて、重みを保存し、音と画面を元に戻す
export function stopTraining() {
  if (!trainer.running) return;
  trainer.running = false; gen++; queue.length = 0; waiting.clear();
  for (const w of pool) w.terminate(); pool = [];
  if (lw) { lw.terminate(); lw = null; }
  if (timer > 1) clearTimeout(timer); timer = 0;
  if (clock) { clock.terminate(); clock = null; } keepAwake(false);
  brain.record = null; save();
  G.training = false; audio.muted = false; fx.setMuted(false);
  trainer.status = '止めました'; changed();
  toTitle();
}
