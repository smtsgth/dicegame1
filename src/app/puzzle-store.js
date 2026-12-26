// お題の「解いた」印と、自動で作ったお題（自作）の保存
import { PUZZLES } from '../data/puzzles.js';
import { PZ_STORE } from '../data/puzzle-levels.js';
import { loadJSON, saveJSON } from '../game/storage.js';

const done = loadJSON(PZ_STORE, {}); // 段階のキー → 解いたお題の番号の配列
// 自動で作ったお題は PUZZLES.cu に入れて、ほかの段階と同じように遊べる
const CUSTOM_KEY = 'korokoro-pz-custom';
export const MAX_CUSTOM = 100;
const custom = loadJSON(CUSTOM_KEY, []);
PUZZLES.cu = Array.isArray(custom) ? custom : [];

// お題 (lv, i) を解いたか
export const pzIsDone = (lv, i) => (done[lv] || []).includes(i);
// 段階 lv で解いた数
export const pzDoneCount = (lv) => (done[lv] || []).length;
// お題 (lv, i) に解いた印を付ける
export function pzMarkDone(lv, i) {
  const L = done[lv] || (done[lv] = []);
  if (!L.includes(i)) { L.push(i); saveJSON(PZ_STORE, done); }
}
// 自作のお題を足す
export function addCustom(P) { PUZZLES.cu.push(P); saveJSON(CUSTOM_KEY, PUZZLES.cu); }
// 自作のお題と、その解いた印を全部消す
export function clearCustom() {
  PUZZLES.cu = []; done.cu = [];
  saveJSON(CUSTOM_KEY, PUZZLES.cu); saveJSON(PZ_STORE, done);
}
