// タイトル画面の背景
import { SPECIES } from '../creatures.js';
import { creatures } from '../game/board.js';
import { buildBoard } from './build.js';
import { cam } from './core.js';
import { G } from './state.js';

// タイトル背景：全種類の生き物が並ぶデモ盤面
export function setupTitleScene() {
  // 後ろの景色で遊ばせる CPU を 6 匹（色は毎回ちがう）
  const demo = SPECIES.map((s, i) => ({ name: s.name, isAI: true, species: i, color: Math.floor(Math.random() * 5) })).slice(0, 6);
  buildBoard(24, 0.35, demo);
  G.human = null;
  for (const c of creatures) c.label.visible = false;
  cam.target.set(0, 0, 0); cam.dist = 22;
}
