// タイトル画面の後ろの盤面で、CPU どうしが対戦する：サイコロを転がして消し、減った分は湧き上がる。音や文字の演出は出さず、勝ち負けも無い
import { DEMO_WALK } from '../data/display.js';
import { resolveAuto } from '../ai.js';
import { settings } from '../game/settings.js';
import { creatures, dice, liftDie } from '../game/board.js';
import { presetSlot } from './ai-slot.js';
import { actRaw } from './actions.js';
import { spawnDie, updateBoard } from './update.js';
import { view } from './view.js';
import { G } from './state.js';

const EVERY = 1; // 減ったサイコロを足す間隔（秒）
let full = 0, wait = 0; // 始めのサイコロの数と、次に足すまでの秒数
// 対戦する CPU の思考の設定（ふつう）
export const demoAI = () => ({ ...resolveAuto(presetSlot('normal'), settings), nn: false, nnw: '' });
// 盤面を作り直した後に呼ぶ
export function resetDemo() { full = dice.size; wait = EVERY; }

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
  wait = EVERY;
  spawnDie();
  for (const d of [...dice]) if (d.state === 'rising' && G.keepOut?.(d.x, d.z)) { liftDie(d); dice.delete(d); }
}
// 手が空いている生き物は、時々でたらめに動く（行きたい所がメニューの場所で、止まったままにならないように）
function stroll(dt) {
  for (const c of creatures) if (!c.anim && Math.random() < dt * DEMO_WALK) actRaw(c, Math.floor(Math.random() * 4));
}
// 毎コマ
export function demoTick(dt) {
  quietly(() => { updateBoard(dt); stroll(dt); refill(dt); });
}
