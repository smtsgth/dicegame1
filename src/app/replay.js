// 試合の記録と再生（画面に依存しない部分）。
// 同じ試合は「始めの乱数の状態・設定・フレームごとの経過時間・自分の操作」で完全に再現できる（CPU の考えも乱数で決まるため）。
// 操作は、フレームの途中（humanControl の中）か、フレームの合間（キー・ボタンの押下）かを覚えておき、再生でも同じ所で入れる。
import { b64ToBytes, bytesToB64 } from '../game/base64.js';
import { G } from './state.js';
import { settings } from '../game/settings.js';
import { brain, nets } from '../game/nn.js';
import * as board from '../game/board.js';
import { valueReady } from '../game/nn-value.js';

// 試合の記録・再生の状態。rec 記録中／play 再生中／driving 再生が操作を入れている最中／rematch 同じ盤面でもう一度の種／ghost 比べる相手の動き／onStart・onFinish・onEnd 画面側が付ける呼び出し
export const rep = { rec: null, play: null, inUpd: false, driving: false, rematch: 0, ghost: null, onStart: null, onFinish: null, onEnd: null };
// （時間の丸め：記録した時間と再生で進める時間を完全に同じにするため）
const Q = 1e4;   // 経過時間は 1/10000 秒の整数で覚える（ゲームを進める側も同じ値に丸めてから進める）
// 経過時間を Q 分の1秒の整数に丸める（ゲームを進める側も、この値で進める）
export const quantize = (dt) => Math.max(1, Math.round(dt * Q)) / Q;

// Float32Array を base64 の文字列にする（ニューラルの重みを記録に入れる時に使う）
const b64 = (f32) => bytesToB64(new Uint8Array(f32.buffer, f32.byteOffset, f32.byteLength));
// base64 の文字列を Float32Array に戻す
export const fromB64 = (s) => new Float32Array(b64ToBytes(s).buffer);

// 試合の始まりに呼ぶ：設定・CPU の重みを写し、記録を始める（seed ＝ その時の乱数の状態）
export function recBegin(seed) {
  // 設定は後で変わるので写しを取る。w は使ったニューラルの重み
  const snap = JSON.parse(JSON.stringify(settings)), w = {};
  snap.aiSlots = snap.aiSlots.map((s, i) => {
    if (!s.nn || i >= settings.players) return s;
    const net = (s.nnw && nets.get(s.nnw)) || brain.net; if (!net) return { ...s, nn: false };
    const id = 'rp' + i; w[id] = b64(net.p); return { ...s, nnw: id, nnv: s.nnv !== 0 && valueReady() ? 1 : 0 }; // nnv：価値の見積もりを使ったか
  });
  rep.rec = { seed, snap, w, dts: [], acts: [], track: [], tNext: 0 };
}
// 記録をやめる
export function recAbort() { rep.rec = null; }

// ゲームを 1 コマ進める前に呼ぶ（記録していなければ何もしない）
export function recTick(dt) {
  const r = rep.rec; if (!r) return;
  r.dts.push(Math.round(dt * Q));
  // 0.1 秒ごとに、自分の位置・向き・得点を残す（「同じ盤面でもう一度」の影に使う）
  const h = G.human;
  if (h && G.state === 'play' && G.elapsed >= r.tNext) {
    r.tNext = G.elapsed + 0.1;
    const m = board.creatures[h.id] && board.creatures[h.id].mesh;
    if (m) r.track.push([+G.elapsed.toFixed(2), +m.position.x.toFixed(2), +m.position.y.toFixed(2), +m.position.z.toFixed(2), +m.rotation.y.toFixed(2), h.score]);
  }
}
// 自分（G.human）の操作を覚える。kind 'a'：act(dir, mode, dist)／'t'：空中技（big）
export function recAct(kind, dir, mode, dist) {
  const r = rep.rec; if (!r) return;
  r.acts.push(rep.inUpd ? [r.dts.length - 1, 1, kind, dir, mode, dist] : [r.dts.length, 0, kind, dir, mode, dist]);
}
// 終わった試合の記録を取り出す
export function recFinish() {
  // 試合の終わりに、点と操作をまとめて1件の成績にする
  const r = rep.rec; rep.rec = null; if (!r) return null;
  const cs = board.creatures;
  return {
    v: 1, seed: r.seed, settings: r.snap, w: r.w, dts: r.dts, acts: r.acts, track: r.track,
    human: G.human ? G.human.id : -1, scores: cs.map((c) => c.score), names: cs.map((c) => c.name),
    size: board.N, time: Math.round(G.elapsed), rows: cs.map(({ name, score, maxChain, cleared }) => ({ name, score, maxChain, cleared })),
  };
}

// ---- 再生 ----
export function replayPrepare(p) {
  rep.play = { p, i: 0, ai: 0, acc: 0, speed: 1, act: null, trick: null };
  return rep.play;
}
// 次に入れる操作 a が、フレーム f の「途中（inside）か合間か」に合うなら返す
const pending = (pl, f, inside) => { const a = pl.p.acts[pl.ai]; return a && a[0] === f && !!a[1] === inside ? a : null; };
// 記録された操作を1つ実行する（t ＝ 空中技、それ以外 ＝ 動き）。driving を立てて、人の操作と区別する
function apply(pl, a) {
  pl.ai++; rep.driving = true;
  try { if (a[2] === 't') pl.trick(a[3]); else pl.act(G.human, a[3], a[4], a[5]); } finally { rep.driving = false; }
}
// フレームの途中（humanControl の中）で入れる操作
export function replayInject() {
  // 再生中：このコマの操作を、記録のとおりに打つ
  const pl = rep.play; if (!pl || !G.human) return;
  for (let a; (a = pending(pl, pl.i, true));) apply(pl, a);
}
// 実時間 realDt ぶんだけ、記録したフレームを進める。終わったら true
export function replayAdvance(realDt, update) {
  const pl = rep.play; if (!pl) return false;
  if (G.state !== 'ready' && G.state !== 'play') return false;
  pl.acc += realDt * pl.speed;
  for (let n = 0; n < 12 && pl.acc > 0 && pl.i < pl.p.dts.length && (G.state === 'ready' || G.state === 'play'); n++) {
    for (let a; (a = pending(pl, pl.i, false));) apply(pl, a);
    const dt = pl.p.dts[pl.i] / Q;
    pl.acc -= dt; update(dt); pl.i++;
  }
  return pl.i >= pl.p.dts.length;
}
