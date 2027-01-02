// タイトル画面の後ろの盤面で、CPU どうしが対戦する：サイコロを転がして消し、減った分は湧き上がる。音や文字の演出は出さず、勝ち負けも無い
import { DEMO_WALK, IDLE_WALK } from '../data/display.js';
import { DIRS } from '../game/constants.js';
import { resolveAuto } from '../ai.js';
import { settings } from '../game/settings.js';
import { at, creatureAt, creatures, dice, liftDie } from '../game/board.js';
import { presetSlot } from './ai-slot.js';
import { actRaw, startMove } from './actions.js';
import { spawnDie, updateBoard } from './update.js';
import { view } from './view.js';
import { G } from './state.js';
import { DEMO_REFILL, DEMO_SPEED } from '../data/title-stage.js';

let full = 0, wait = 0; // 始めのサイコロの数と、次に足すまでの秒数
// 後ろで対戦させるか（設定）。なしの時、生き物はサイコロの上を歩くだけ
export const demoOn = () => settings.titleDemo !== 'off';
// 対戦する CPU の思考の設定（ふつう。速さは DEMO_SPEED 倍）
export const demoAI = () => ({ ...resolveAuto(presetSlot('normal'), settings), rollSpeed: DEMO_SPEED, walkSpeed: DEMO_SPEED, jumpSpeed: DEMO_SPEED, nn: false, nnw: '' });
// 盤面を作り直した後に呼ぶ
export function resetDemo() { full = dice.size; wait = DEMO_REFILL; }

// 音と文字の演出を止めて f を呼ぶ
function quietly(f) {
  const { audio, popup, bigText, flash } = view;
  Object.assign(view, { audio: { sfx() {} }, popup() {}, bigText() {}, flash() {} });
  try { f(); } finally { Object.assign(view, { audio, popup, bigText, flash }); }
}
// サイコロが減っていたら1つ足す。メニューの場所に出たものは、すぐに取り消す
function refill(dt) {
  wait -= dt;
  if (wait > 0 || dice.size >= full) return;
  wait = DEMO_REFILL;
  spawnDie();
  for (const d of [...dice]) if (d.state === 'rising' && G.keepOut?.(d.x, d.z)) { liftDie(d); dice.delete(d); }
}
// 手が空いている生き物は、時々でたらめに動く（行きたい所がメニューの場所で、止まったままにならないように）
function stroll(dt) {
  for (const c of creatures) if (!c.anim && Math.random() < dt * DEMO_WALK) actRaw(c, Math.floor(Math.random() * 4));
}
// 対戦なしの時：時々となりのサイコロの上へ歩く（サイコロは動かさない）
function wander(dt) {
  for (const c of creatures) {
    if (c.anim || Math.random() >= dt * IDLE_WALK) continue;
    const dir = Math.floor(Math.random() * 4), [dx, dz] = DIRS[dir];
    c.facing = dir;
    if (at(c.x + dx, c.z + dz) && !creatureAt(c.x + dx, c.z + dz, c)) startMove(c, c.x + dx, c.z + dz, 'walk');
  }
}
// 毎コマ
export function demoTick(dt) {
  quietly(() => {
    updateBoard(dt);
    if (demoOn()) { stroll(dt); refill(dt); } else wander(dt);
  });
}
