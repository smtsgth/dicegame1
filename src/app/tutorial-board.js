// チュートリアルの盤面：左にお手本、右に自分。広さの計算と、サイコロ・生き物の置き直し
import { LESSONS } from '../data/lessons.js';
import { createDie, creatures } from '../game/board.js';
import { DIRS } from '../game/constants.js';
import { ALL_QUATS, faceToward, topValue } from '../game/orient.js';
import { clearDice } from './special-mode.js';
import { G } from './state.js';

// 上の目 top（と、方向 next の面の目）に合う向きを探す（レッスンの盤面を決めた形に作るため）
function quatFor(top, next) {
  return ALL_QUATS.find((q) => topValue(q) === top && (!next || faceToward(q, -DIRS[next[0]][0], -DIRS[next[0]][1]) === next[1])) || ALL_QUATS[0];
}
// レッスンの盤面：左半分でお手本の CPU が技を見せ続け、右半分で自分が同じ盤面を練習する
// レッスンで使うマスの範囲（置くサイコロ・始めの位置・お手本の動き）から、左右の盤面をできるだけ近づけて並べる
function tutExtent(L) {
  // サイコロと始まりの場所を囲む範囲（手本で歩く先まで含める）
  const xs = [L.start[0], ...L.dice.map((d) => d.x)], zs = [L.start[1], ...L.dice.map((d) => d.z)];
  let [x, z] = L.start;
  for (const st of L.steps) {
    if (st.dir == null) continue;
    const k = st.mode === 'jump' || st.mode === 'flip' ? st.dist ?? 2 : 1;
    x += DIRS[st.dir][0] * k; z += DIRS[st.dir][1] * k; xs.push(x); zs.push(z);
  }
  const minX = Math.min(...xs), maxX = Math.max(...xs), minZ = Math.min(...zs), maxZ = Math.max(...zs);
  const span = maxX - minX + 1, zspan = maxZ - minZ + 1;
  return { minX, maxX, minZ, span, zspan, N: Math.max(2 * span + 1, zspan + 2) };
}
// チュートリアルの盤面の広さ：全レッスンが入る大きさで固定（レッスンが変わっても盤面は作り直さない）
export const TUT_BOARD = Math.max(...LESSONS.map((L) => tutExtent(L).N));
// お手本の側と自分の側を1列あけて並べ、盤面の真ん中に置く
export function tutLayout(L) {
  const e = tutExtent(L);
  // 手本と自分の盤を、1つの広い盤の左右に並べる
  const ox = Math.floor((TUT_BOARD - (2 * e.span + 1)) / 2) - e.minX;
  return { ox: [ox, ox + e.span + 1], oz: Math.floor((TUT_BOARD - e.zspan) / 2) - e.minZ, split: ox + e.maxX + 1 };
}
// 盤を左右に分けたレッスンで、x がどちら側か
export const tutSide = (x) => (x > G.tut.lay.split ? 1 : 0);
// レッスンの片側のサイコロを片付けて、お手本の配置に置き直す
export function tutPlace(side) {
  // レッスンの座標を、左右どちらかの盤の座標に直す
  const L = LESSONS[G.tut.i], ox = G.tut.lay.ox[side], oz = G.tut.lay.oz;
  // その側のサイコロを片付けて置き直す
  clearDice((d) => tutSide(d.x) === side);
  for (const s of L.dice) {
    const d = createDie(s.x + ox, s.z + oz);
    d.q.copy(quatFor(s.top, s.next)); d.top = topValue(d.q);
    if (s.sinking) { d.state = 'sinking'; d.chain = 1; }
  }
  const c = creatures[side ? 1 : 0];
  c.x = L.start[0] + ox; c.z = L.start[1] + oz; c.facing = 1; c.anim = null;
}
