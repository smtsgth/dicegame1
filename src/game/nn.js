// ニューラルネットワークの CPU：周りの盤面（自分を中心に 7×7 マス）を見て、行動の良さを出す小さな多層パーセプトロン
//   入力：マスごとに [盤面の中か・高さ・上の目（6つ）・沈む/湧く最中か・ほかの生き物がいるか] ＋ 自分の足元の高さ・盤面の埋まり具合
//   ＋ 持っているサイコロの有無と上の目
//   行動ごとの手がかり（入力の後ろに並べる）：その行動でサイコロが動くとき、動いた先で同じ目がどれだけつながるか・そろって消えるか・今よりどれだけ進むか
//   出力：行動32個（4方向 × 歩く・降りる・1マス跳ぶ・2マス跳ぶ・サイコロごと1マス/2マス跳ぶ・持つ/投げる・置く）の logit。できない行動は選ばない
// 重みと前向きの計算は nn-net.js、入力は nn-observe.js、学習は nn-learn.js（回すのは src/app/train.js）。どれも画面にも DOM にも触れず、盤面を読むだけ
//
// ■ 全体の流れ（1回の思考 nnThink）
//   1. observe：盤面を数の列 x にし、できる行動の印 mask と、行動ごとの手がかり（x の後ろ）も作る
//   2. net.forward：x から行動ごとの点 z（logit）を出す（隠れ層 H=32 の小さな多層パーセプトロン）
//   3. softmax：できる行動だけで確率 p にする（temperature は brain.explore。小さいほど一番良い手に偏る）
//   4. 先読み（nn-search.js）：数手先までで消える・つながる手が見つかれば、その候補の中で p が一番高い手を選ぶ
//   5. 見つからなければ p に従って行動を1つ引く（併用 c.ai.nnMix がオンなら、代わりに通常の CPU の考え方 cpu.js で決める）
// ■ 行動の番号：方向 dir(0〜3) × 8 ＋ やり方 j(0〜7)。nn-sim.js の MV と同じ並び
// ■ 重みの形（Float32Array 1本）：w1[H][IN]・b1[H]・w2[OUT][H]・b2[OUT]・wf[OUT][NF]
//   wf は「行動ごとの手がかり」を足す重み（行動 k の点 ＋＝ wf[k][f] × その手がかり f）
import { cpuThink } from './cpu.js';
import { OUT, XN, softmax } from './nn-net.js';
import { ACTIONS, observe } from './nn-observe.js';
import { plan, searchCfg } from './nn-search.js';
import { rand } from './rng.js';

// ---- 使う重み（学習が差し替える）----
// brain：いま使っている重みと、学習・計測のための差し込み口（普段は全部 null）
//   record(c,x,mask,a)  選んだ行動を記録（方策勾配の学習用）   watch  ふつうのCPUが決めた行動を見る（まね）
//   teach(c,x,mask)  この局面で正解を聞く（DAgger）   pick(c,x,mask,a)  先読みが選んだ行動を記録（蒸留）
//   probe(c)  先読みの直前に呼ぶ、計測用（scripts/nn-think.mjs が、実際の局面で先読みの時間を計る）
//   choose(c,mask,p)  行動を外から決める（scripts/az-train.mjs の探索。-1 を返せば、いつもどおり）
//   explore  softmax の温度（1＝学習用に幅広く試す、0.4＝遊ぶ・測る時）
export const brain = { net: null, record: null, watch: null, teach: null, pick: null, probe: null, choose: null, explore: 0.4 };
export const setBrain = (net) => { brain.net = net; }; // 使う重みを入れ替える
export const nets = new Map(); // 名前を付けて保存した重み（id → Net）。CPU ごとに選べる
// 思考のたびに作らない作業用の置き場（観測・できる印・確率）
const bx = new Float32Array(XN), bm = new Uint8Array(OUT), bp = new Float32Array(OUT);

// 選んだ行動を、学習用に記録する（観測・印は使い回すので写しを渡す）
const note = (c, x, mask, a) => { if (brain.record) brain.record(c, Float32Array.from(x), Uint8Array.from(mask), a); };
// 先読み：depth 手先までで消える・つながる動きが見つかったら、そのうちで重みがいちばん好む行動（番号）。無ければ -1
function searchPick(c, depth, mask, p) {
  const pl = plan(c, depth); let pick = -1;
  if (pl) for (const [a, v] of pl.best) {
    if (v < pl.vmax - searchCfg.band) continue; // 一番よい手と同じ価値（band 以内。標準 0＝同点）の手だけを候補にし、重みの好みで選ぶ
    if (mask[a] && (pick < 0 || p[a] > p[pick])) pick = a;
  }
  return pick;
}
// 確率 p に従って行動を1つ引く（乱数 r を、できる行動の確率で順に引いていく）
function sample(mask, p, r) {
  let a = OUT - 1;
  for (let k = 0; k < OUT; k++) { if (!mask[k]) continue; a = k; r -= p[k]; if (r <= 0) break; }
  return a;
}
// c（CPU の生き物）の次の行動 { dir, mode, dist }（動けない・重みがない時は null）。学習中は brain.record があれば（観測・印・選んだ行動）を残す
export function nnThink(c, rng = rand) {
  const net = nets.get(c.ai?.nnw) || brain.net; // CPU ごとに選んだ重み（c.ai.nnw）があればそれ、無ければ標準の重み
  if (!net) return null;
  const x = observe(c, bx, bm), mask = bm;
  if (!mask.some((v) => v)) return null;
  brain.teach?.(c, x, mask); // 学習用：この局面でふつうのCPUならどうするかを聞く
  const p = softmax(net.forward(x).z, mask, bp, brain.explore);
  brain.probe?.(c);
  if (brain.choose) { const a = brain.choose(c, mask, p); if (a >= 0) { note(c, x, mask, a); return ACTIONS[a]; } }
  const { nnDepth = 2, nnMix } = c.ai || {}, depth = nnDepth | 0; // 決めていなければ 2 手先まで（幅 24 なら、以前の 4 手・幅 8 より速くて強い。3 手以上はさらに強いが、時間が増える）
  if (depth > 0) {
    const a = searchPick(c, depth, mask, p);
    if (a >= 0) { brain.pick?.(c, x, mask, a); note(c, x, mask, a); return ACTIONS[a]; }
    // 先読みで決まらなかった時（併用）：重みの代わりに、通常の CPU がこの席の強さ・性格の設定で考える（動かないと決めたら null のまま、次の思考まで待つ）。
    // 先読みなし（depth 0）では使わない（いつも通常の CPU と同じ動きになってしまう）
    if (nnMix) return cpuThink(c);
  }
  const a = sample(mask, p, rng());
  note(c, x, mask, a);
  return ACTIONS[a];
}
