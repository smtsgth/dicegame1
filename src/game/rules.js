// ゲームのルール（そろった目を沈める判定・連鎖・得点）の窓口。中身は PureScript（purs/src/Rules.purs → src/ps.js）
import * as PS from '../ps.js';
import { settings } from './settings.js';
import { at, dice } from './board.js';

// ルールから見た盤面（読むだけ）
const view = {
  at: (x) => (z) => at(x, z),
  busy: (d) => !!d.anim,
  allDice: () => [...dice],
  get oneRangeAll() { return settings.oneRange === 'all'; },
  get chainRate() { return settings.chainRate; },
};
// サイコロ d が止まった・顔を出した時の判定：{ rechain, chain, sinks: [{ dice, chain, isOne, owner, v, pts }] }
export const findMatch = (d) => PS.checkMatch(view)(d);
// 連鎖倍率：2連鎖目から1連鎖ごとに chainRate ずつ増える（1なら 2連鎖×2, 3連鎖×3 …）
export const chainMul = (chain) => PS.chainMul(settings.chainRate)(chain);
