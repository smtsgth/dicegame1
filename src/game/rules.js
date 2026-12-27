// ゲームのルール（そろった目を沈める判定・連鎖・得点）の窓口。中身は PureScript（purs/src/Rules.purs → src/ps.js）
import * as PS from '../ps.js';
import { settings, maxStack } from './settings.js';
import { at, dice, colAt, heightAt, surfaceY, inBounds, creatureAt } from './board.js';

// ルールから見た盤面（読むだけ）
// findMatch に渡す盤面の窓：at＝(x)(z) の順に1つずつ渡す形なのは、PureScript の関数がカリー化されているため
const view = {
  at: (x) => (z) => at(x, z),
  busy: (d) => !!d.anim,
  allDice: () => [...dice],
  get oneRangeAll() { return settings.oneRange === 'all'; }, // 1の目のおまけを、盤面全体の1の目に広げるか
  get chainRate() { return settings.chainRate; }, // 連鎖ごとの倍率
};
// サイコロ d が止まった・顔を出した時の判定：{ rechain, chain, sinks: [{ dice, chain, isOne, owner, v, pts }] }
export const findMatch = (d) => PS.checkMatch(view)(d);
// 連鎖倍率：2連鎖目から1連鎖ごとに chainRate ずつ増える（1なら 2連鎖×2, 3連鎖×3 …）
export const chainMul = (chain) => PS.chainMul(settings.chainRate)(chain);

// ---- 行動（転がす・歩く・跳ぶ・押す・持つ・投げる・置く）。中身は purs/src/Act.purs ----
let self = null; // 行動する生き物（生き物がいるかを見るとき、自分は数えない）
// 行動の判定に渡す盤面の窓（rules.js の下の decideAct などが使う）。高さ・足場・生き物の有無・設定値を読むだけ
const actView = {
  at: (x) => (z) => at(x, z),
  colAt: (x) => (z) => colAt(x, z),
  height: (x) => (z) => heightAt(x, z),
  surface: (x) => (z) => surfaceY(x, z),
  inBounds: (x) => (z) => inBounds(x, z),
  creatureAt: (x) => (z) => !!creatureAt(x, z, self),
  busy: (d) => !!d.anim,
  get climb() { return settings.climb; }, // 歩いて登れる段数
  get jump1H() { return settings.jump1H; }, // 1マスジャンプで登れる段数
  get pushMax() { return settings.pushMax; }, // 押せる段数
  get maxStack() { return maxStack(); }, // 積める段数
  get throwMax() { return settings.throwMax; }, // 投げられるマス
};
// 行動する生き物を、PureScript に渡す最小の形（位置と持っているか）にする
const actor = (c) => { self = c; return { x: c.x, z: c.z, held: !!c.held }; };
// 行動を決める：{ kind, x, z, rolls, dist }（kind は Act.purs の説明のとおり）
export const decideAct = (c, dir, mode, dist) => PS.decide(actView)(actor(c))(dir)(mode)(dist);
// 隣の列の持てるサイコロ（無ければ null）
export const grabbable = (c, dir) => PS.grabbable(actView)(actor(c))(dir);
// 投げたサイコロが落ちる所 { x, z, lv, k, top }（無ければ null）
export const throwTarget = (c, dir) => PS.throwTarget(actView)(actor(c))(dir);
// 持っているサイコロを置ける所 { x, z, lv }（無ければ null）
export const placeTarget = (c, dir) => PS.placeTarget(actView)(actor(c))(dir);
// 歩いて登れる高さ・跳び乗れる高さ
export const climbH = () => PS.climbH(actView);
export const jumpH = () => PS.jumpH(actView); // 1マスジャンプで登れる高さ
