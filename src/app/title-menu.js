// タイトル画面のメニュー：1〜6 の目のサイコロに項目を1つずつ割り当て、自分の生き物が、選んだサイコロへ跳び移る
// 釦（#startbtn など）を押した時の動きは、それぞれの部品（title.js・tutorial-mode.js・puzzle-list.js・replay-ui.js・train-ui.js・settings-ui.js）が付ける
import { BREATH, SQUISH, TURN_RATE } from '../data/motion.js';
import { HOP, MENU_LOOK } from '../data/title-stage.js';
import { calm, createDiceStage, stageCreature } from './dice-stage.js';
import { opt } from './options.js';
import { effect } from './signal.js';
import { MOVE_KEYS } from '../data/keys.js';
import { $, audio, windowOpen } from './core.js';
import { G } from './state.js';
import { pick, pickSpecies } from './picker.js';

let pet = null; // 乗っている生き物（モデル）
const pos = { x: 0, y: 1, z: 0 }; // 生き物の足元の場所
let hop = null; // 跳んでいる途中 { x0, y0, z0 跳び始め, t 進み（0〜1）, dur 秒数 }
let squash = 0, clock = 0; // 着地の縮み（1 → 0）・呼吸に使う秒数

const buttons = [...document.querySelectorAll('#menustage .stagebtn')];
export const menu = createDiceStage({ buttons, look: MENU_LOOK, onLayout: land });
menu.choose(0);

// 選んでいるサイコロの上へ、すぐに置く
function land() {
  const d = menu.dice[menu.chosen];
  hop = null; Object.assign(pos, { x: d.x, z: d.z, y: menu.topOf(menu.chosen) });
}
// i 番目の項目を選び、今いる所からそのサイコロへ跳ぶ（跳んでいる途中なら、その場から向きを変える）
function pickMenu(i) {
  if (i === menu.chosen) return;
  menu.choose(i);
  if (calm()) { land(); return; }
  const d = menu.dice[i], far = Math.hypot(d.x - pos.x, d.z - pos.z);
  hop = { x0: pos.x, y0: pos.y, z0: pos.z, t: 0, dur: Math.min(HOP.max, HOP.secs + far * HOP.per) };
}
buttons.forEach((b, i) => {
  // マウスを乗せる・指で触れる・キーで移る、のどれでも、そこへ跳ぶ
  for (const type of ['pointerenter', 'pointerdown', 'focus']) b.addEventListener(type, () => pickMenu(i));
});

// 乗っている生き物は、いま選んでいる種類と色
effect(() => {
  const m = stageCreature(opt('species'), opt('color'), MENU_LOOK.size);
  if (pet) { m.rotation.copy(pet.rotation); pet.removeFromParent(); }
  pet = m; menu.group.add(m);
});

// 跳んでいる途中の場所を進める。向くべき角度を返す（跳ぶ間は行き先、止まったら手前）
function moveHop(dt) {
  const i = menu.chosen, d = menu.dice[i], top = menu.topOf(i);
  if (!hop) { pos.y = top; return 0; }
  hop.t = Math.min(1, hop.t + dt / hop.dur);
  const { x0, y0, z0, t } = hop, mix = (a, b) => a + (b - a) * t;
  pos.x = mix(x0, d.x); pos.z = mix(z0, d.z);
  pos.y = mix(y0, top) + 4 * t * (1 - t) * HOP.up;
  if (t === 1) { hop = null; squash = HOP.squash; }
  return Math.atan2(d.x - x0, d.z - z0);
}
// 毎コマ：生き物の場所・向き・伸び縮みを決める
export function menuTick(dt) {
  clock += dt;
  const face = moveHop(dt), turn = face - pet.rotation.y;
  pet.rotation.y += Math.atan2(Math.sin(turn), Math.cos(turn)) * Math.min(1, dt * TURN_RATE);
  squash = Math.max(0, squash - dt * HOP.back);
  const breath = calm() ? 1 : 1 + Math.sin(clock * BREATH.rate) * BREATH.depth, wide = 1 + squash * SQUISH.wide;
  pet.userData.body.scale.set(wide, breath * (1 - squash * SQUISH.low), wide);
  pet.position.set(pos.x, pos.y, pos.z);
  menu.tick(dt);
}

// ---- キー操作：矢印（WASD）でメニューと生き物選びの盤面の上を動き、Enter で決める ----
// 生き物選び（奥）から dir の向きへ。下へはみ出したら、メニューへ戻る
function moveInPick(dir) {
  const to = pick.step(pick.chosen, dir);
  if (to >= 0) { pickSpecies(to); pick.buttons[to].focus(); }
  else if (dir === 2) menu.buttons[menu.chosen].focus();
}
// メニュー（手前）から dir の向きへ（跳び移るのは、釦が選ばれた時に title-menu.js が行う）。上へはみ出したら、生き物選びへ
function moveInMenu(dir) {
  const to = menu.step(menu.chosen, dir);
  if (to >= 0) menu.buttons[to].focus();
  else if (dir === 0 && !$('picker').hidden) pick.buttons[pick.chosen].focus();
}
window.addEventListener('keydown', (e) => {
  if (G.state !== 'title' || windowOpen() || e.ctrlKey || e.metaKey || e.altKey) return;
  const dir = MOVE_KEYS[e.code], now = document.activeElement;
  if (dir !== undefined) {
    e.preventDefault(); // 窓が送られないように
    audio.sfx('ui');
    if ($('species').contains(now)) moveInPick(dir); else moveInMenu(dir);
  } else if (e.code === 'Enter' && !e.repeat && (!now || now === document.body)) {
    e.preventDefault(); menu.buttons[menu.chosen].click(); // どの釦も選んでいなければ、生き物が乗っている項目を決める
  }
});
