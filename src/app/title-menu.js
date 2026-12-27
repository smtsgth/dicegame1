// タイトル画面のメニュー：1〜6 の目のサイコロに項目を1つずつ割り当て、自分の生き物が、選んだサイコロへ跳び移る
// 釦（#startbtn など）を押した時の動きは、それぞれの部品（title.js・tutorial-mode.js・puzzle-list.js・replay-ui.js・train-ui.js・settings-ui.js）が付ける
import { BREATH, SQUISH, TURN_RATE } from '../data/motion.js';
import { HOP, MENU_STAGE } from '../data/title-stage.js';
import { $ } from './core.js';
import { calm, createDiceStage, dropCreature, stageCreature } from './dice-stage.js';
import { opt } from './options.js';
import { effect } from './signal.js';

let pet = null; // 乗っている生き物（モデル）
const pos = { x: 0, y: 1, z: 0 }; // 生き物の足元の場所
let hop = null; // 跳んでいる途中 { x0, y0, z0 跳び始め, t 進み（0〜1）, dur 秒数 }
let squash = 0, clock = 0; // 着地の縮み（1 → 0）・呼吸に使う秒数

const buttons = [...document.querySelectorAll('#menustage .stagebtn')];
export const menu = createDiceStage({ box: $('menustage'), buttons, spec: MENU_STAGE, onLayout: land });
menu.choose(0); menu.layout();

// 選んでいるサイコロの上へ、すぐに置く
function land() {
  const d = menu.dice[menu.chosen];
  hop = null; Object.assign(pos, { x: d.x, z: d.z, y: menu.topOf(menu.chosen) });
}
// i 番目の項目を選び、今いる所からそのサイコロへ跳ぶ（跳んでいる途中なら、その場から向きを変える）
export function pickMenu(i) {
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
  const m = stageCreature(opt('species'), opt('color'), MENU_STAGE.size);
  if (pet) { m.rotation.copy(pet.rotation); dropCreature(pet); }
  pet = m; menu.scene.add(m);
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
// 毎コマ：生き物の場所・向き・伸び縮みを決めて描く
export function menuTick(dt) {
  clock += dt;
  const face = moveHop(dt), busy = !!hop || squash > 0, turn = face - pet.rotation.y;
  pet.rotation.y += Math.atan2(Math.sin(turn), Math.cos(turn)) * Math.min(1, dt * TURN_RATE);
  squash = Math.max(0, squash - dt * HOP.back);
  const breath = calm() ? 1 : 1 + Math.sin(clock * BREATH.rate) * BREATH.depth, wide = 1 + squash * SQUISH.wide;
  pet.userData.body.scale.set(wide, breath * (1 - squash * SQUISH.low), wide);
  pet.position.set(pos.x, pos.y, pos.z);
  menu.draw(dt, busy);
}
