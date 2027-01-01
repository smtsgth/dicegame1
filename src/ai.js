// CPU の設定（性格の項目・強さのプリセット・おまかせの決め方・吹き出しの文）
// データと決め方のもとは PureScript（purs/src/AIConfig.purs。項目の説明もそこにある）。ここではゲームが使う JavaScript の形に直す
// 思考ルーチンそのものも PureScript（purs/src/AI.purs）。JavaScript 版は削除した（コミット 4c78d52 までの git の履歴にある）
import * as PS from './ps.js';

// 設定の項目：{ key, label, min, max, step, fmt, tip, off }。オン/オフの項目は { key, label, type: 'bool' }
export const AI_PARAM_DEFS = PS.paramDefsJs.map((d) => {
  if (d.isBool) return { key: d.key, label: d.label, type: 'bool' };
  const o = { key: d.key, label: d.label, min: d.min, max: d.max, step: d.step, fmt: d.fmt };
  if (d.tip != null) o.tip = d.tip;
  if (d.off) o.off = true;
  return o;
});
// 初期値で「自動」にする項目・「自動」の機能を使うか（無効：設定画面にも出さない）
export const AUTO_DEFAULT = [...PS.autoDefault];
export const AUTO_ENABLED = PS.autoEnabled; // 「自動」の項目を使うか
// 初期値で「無効」にする項目
export const OFF_DEFAULT = [...PS.offDefault];
// 100% を超えられる項目のスライダーを動かす時の吹き出し：何を好むかと、いまの値の強さを説明する
export const aiTipText = (d, v) => PS.tipTextJs(d.key)(v);
// 「無効」にした項目を 0 にし、「自動」にした項目の値を計算して返す（slot はコピーして返す）
export function resolveAuto(slot, S) {
  const off = Array.isArray(slot.off) ? slot.off : [], auto = Array.isArray(slot.auto) ? slot.auto : [];
  return { ...slot, ...PS.resolveAuto(slot)(off)(auto)(S) };
}
// 強さのプリセットと名前
export const AI_LEVELS = Object.fromEntries(PS.levelsJs.map(({ key, level }) => [key, { ...level }]));
export const AI_LEVEL_NAMES = Object.fromEntries(PS.levelNamesJs.map(({ key, name }) => [key, name])); // 段階の名前（よわい・ふつう・…）
// ニューラルの指定（ニューラルにするか nn・使う重み nnw・先読みの手数 nnDepth・先読みで決まらない時に通常の CPU の考え方を使うか nnMix・先読みで価値の見積もりを使うか nnv（0＝使わない））。
// 強さのプリセットに入れ替える時も、これは残す
// （指定していない項目は、キーを作らない。先読みの手数などが「未指定＝標準」のままになる）
export const nnFields = (slot) => Object.fromEntries(['nn', 'nnw', 'nnDepth', 'nnMix', 'nnv'].filter((k) => slot?.[k] !== undefined).map((k) => [k, slot[k]]));

// 計測用（テストから見る）：考えた回数と、役に立つ手が見つからず歩き回った回数、手の種類ごとの数
// 考えるのは PureScript 版（purs/src/AI.purs をまとめた src/ps.js）。ゲーム本体がその結果をここへ足す
export const aiStats = { think: 0, explore: 0, floor: 0, whim: 0, modes: {} };
