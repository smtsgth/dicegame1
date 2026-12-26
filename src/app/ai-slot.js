// CPU 1 体ぶんの設定（settings.aiSlots の 1 つ）の作り方と書き換え方。画面には触らない
import { AI_LEVELS, AUTO_DEFAULT, OFF_DEFAULT } from '../ai.js';

// 「無効」「自動」の項目の一覧（無い・壊れていれば空）
export const listOf = (a) => (Array.isArray(a) ? a : []);
// 強さのプリセットの設定を作る。キャラクターと色は old のものを残す（無ければおまかせ＝-1）
export const presetSlot = (preset, old = {}) => ({ preset, ...AI_LEVELS[preset], auto: [...AUTO_DEFAULT], off: [...OFF_DEFAULT], species: old.species ?? -1, color: old.color ?? -1 });
// 設定 src の写しを作る。キャラクターと色は old のものを残す
export const copySlot = (src, old) => ({ ...src, auto: [...(src.auto || [])], off: [...(src.off || [])], species: old.species ?? -1, color: old.color ?? -1 });
// 項目 k を一覧（'auto' か 'off'）に入れる・外す
export function setListed(slot, list, k, on) {
  slot[list] = listOf(slot[list]).filter((x) => x !== k);
  if (on) slot[list].push(k);
}
// 項目 k が初期値（「ふつう」の値。自動・無効の入り方も初期のもの）か
export const isDefault = (slot, k) => slot[k] === AI_LEVELS.normal[k] &&
  listOf(slot.auto).includes(k) === AUTO_DEFAULT.includes(k) && listOf(slot.off).includes(k) === OFF_DEFAULT.includes(k);
// 項目 k を初期値に戻す
export function setDefault(slot, k) {
  slot[k] = AI_LEVELS.normal[k];
  setListed(slot, 'auto', k, AUTO_DEFAULT.includes(k)); setListed(slot, 'off', k, OFF_DEFAULT.includes(k));
}
