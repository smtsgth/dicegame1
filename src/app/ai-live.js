// 一時停止中に変えた CPU の設定を、いま遊んでいる CPU に反映する
import { AI_LEVEL_NAMES, resolveAuto } from '../ai.js';
import { SPECIES, buildCreature } from '../creatures.js';
import { creatures } from '../game/board.js';
import { settings } from '../game/settings.js';
import { makeLabel } from '../gfx/label.js';
import { scene } from './core.js';
import { toast } from './messages.js';
import { speedsOf } from './setup.js';
import { G } from './state.js';

// 生き物 c の3D（key が mesh：体、label：名札）を、新しい物に取り替える
function swap(c, key, obj) { scene.remove(c[key]); c[key] = obj; scene.add(obj); }
// 種類 sp・色 col が今と違う時だけ、見た目を作り直す（観戦中は名前も種類の名前にする）
function changeLook(c, sp, col) {
  if (sp === c.species && col === c.color) return;
  swap(c, 'mesh', buildCreature(sp, col));
  c.species = sp; c.color = col;
  if (settings.control === 'human') return;
  c.name = SPECIES[sp].name; swap(c, 'label', makeLabel(c.name, c.slotColor));
}
// 遊んでいる CPU 全員に、今の設定を1匹ずつ当てる。チュートリアルとお題では、CPU の動きが決まっているので当てない
export function applyAiToGame() {
  if (G.tut || G.pz) return;
  creatures.filter((c) => c.isAI).forEach((c, k) => {
    const slot = settings.aiSlots[k]; if (!slot) return;
    const ai = resolveAuto(slot, settings), sp = slot.species >= 0 ? slot.species : c.species; // おまかせなら、今の見た目のまま
    changeLook(c, sp, slot.color >= 0 ? slot.color : c.color);
    Object.assign(c, { ai, aiName: AI_LEVEL_NAMES[slot.preset], ...speedsOf(sp, ai) }); // 考え方と速さ
    c.thinkT = Math.min(c.thinkT, 0.3); // 考えている途中の長い待ちは縮める
  });
  toast('CPUの設定を反映しました');
}
