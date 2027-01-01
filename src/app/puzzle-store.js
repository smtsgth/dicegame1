// お題の「解いた」印と、自動で作ったお題（自作）の保存
import { PUZZLES } from '../data/puzzles.js';
import { PZ_LEVELS } from '../data/puzzle-levels.js';
import { KEYS } from '../data/storage-keys.js';
import { loadJSON, saveJSON } from '../game/storage.js';
import { validPuzzle } from '../game/sanitize.js';

const done = loadJSON(KEYS.puzzles, {}); // 段階のキー → 解いたお題の番号の配列
// 解いた印を入れる欄の名前。難易度を上げる前の印（l1〜l10）と混ざらないように、段階は h1〜h10 に入れる
const slot = (lv) => (lv === 'cu' ? lv : 'h' + lv.slice(1));
// 前の Lv.5〜10 の問題は、いまの Lv.1〜6。前の印を引き継ぐ（同期や復元で後から届く分もあるので、起動のたびに足す）
for (let n = 5; n <= 10; n++) {
  if (done['l' + n]) done['h' + (n - 4)] = [...new Set([...(done['h' + (n - 4)] || []), ...done['l' + n]])];
}
// 自動で作ったお題は PUZZLES.cu に入れて、ほかの段階と同じように遊べる
const custom = loadJSON(KEYS.customPuzzles, []); // 自動で作ったお題
PUZZLES.cu = Array.isArray(custom) ? custom.filter(validPuzzle) : []; // 形の正しいものだけ（復元や同期からも来る）

// お題 (lv, i) を解いたか
export const pzIsDone = (lv, i) => (done[slot(lv)] || []).includes(i);
// 段階 lv で解いた数
export const pzDoneCount = (lv) => (done[slot(lv)] || []).length;
// お題 (lv, i) に解いた印を付ける
export function pzMarkDone(lv, i) {
  const L = done[slot(lv)] || (done[slot(lv)] = []);
  if (!L.includes(i)) { L.push(i); saveJSON(KEYS.puzzles, done); }
}
// 自作のお題を足す
export function addCustom(P) { PUZZLES.cu.push(P); saveJSON(KEYS.customPuzzles, PUZZLES.cu); }
// 自作のお題と、その解いた印を全部消す
export function clearCustom() {
  PUZZLES.cu = []; done.cu = [];
  saveJSON(KEYS.customPuzzles, PUZZLES.cu); saveJSON(KEYS.puzzles, done);
}
// お題 (lv, i) の前（dir=-1）・次（dir=1）の問題：[段階, 番号]（無ければ null）
export function pzNeighbor(lv, i, dir) {
  if (PUZZLES[lv][i + dir]) return [lv, i + dir];
  let li = PZ_LEVELS.findIndex((l) => l[0] === lv);
  do { li += dir; } while (li >= 0 && li < PZ_LEVELS.length && !PUZZLES[PZ_LEVELS[li][0]].length); // 問題のない段階は飛ばす
  if (li < 0 || li >= PZ_LEVELS.length) return null;
  const k = PZ_LEVELS[li][0]; return [k, dir > 0 ? 0 : PUZZLES[k].length - 1];
}
