// 学習・対抗戦の相手（他の CPU）の選び方
import { AI_LEVELS, AI_LEVEL_NAMES } from '../ai.js';
import { KEYS } from '../data/storage-keys.js';
import { settings } from '../game/settings.js';
import { loadJSON, saveJSON } from '../game/storage.js';
import { changed, trainer } from './train-state.js';

// ---- 対戦相手（他の CPU）の選び方：強さの段階と、自己対戦か他の CPU との対戦か。端末に覚えておく ----
trainer.opp = { mode: 'self', level: 'normal', slot: 0 };   // level：強さの段階か 'custom'（CPU設定の細かい設定で作った slot 番目のCPU）
// 前に選んだ相手。知らない値は初期値に直してから使う
const savedOpp = loadJSON(KEYS.nnOpp);
const isLevel = (l) => l === 'custom' || !!AI_LEVELS[l]; // 選べる強さか
if (savedOpp) {
  trainer.opp = {
    mode: savedOpp.mode === 'cpu' ? 'cpu' : 'self', level: isLevel(savedOpp.level) ? savedOpp.level : 'normal',
    slot: Math.max(0, Math.min(7, savedOpp.slot | 0)),
  };
}
const oppLevel = () => (isLevel(trainer.opp.level) ? trainer.opp.level : 'normal'); // 他のCPUの段階（知らない名前なら「ふつう」）
// 文の中で使う段階の名前。回数だけの名前には「先読み」を付ける
export const levelName = (l = oppLevel()) => {
  if (l === 'custom') return `カスタム（CPU${trainer.opp.slot + 1}）`;
  return /回$/.test(AI_LEVEL_NAMES[l]) ? `先読み${AI_LEVEL_NAMES[l]}` : AI_LEVEL_NAMES[l];
};
// 試合の Worker へ渡す相手の指定：{ level, cfg }。カスタムのときは、CPU設定の細かい設定（slot 番目）をそのまま写して渡す
export function oppSpec() {
  const level = oppLevel();
  if (level !== 'custom') return { level, cfg: null };
  const s = settings.aiSlots[trainer.opp.slot] || settings.aiSlots[0];
  const { nn, nnw, nnMix, species, color, ...cfg } = JSON.parse(JSON.stringify(s)); // 併用も外す（重みを学ぶ・比べるための試合なので）
  void nn; void nnw; void nnMix; void species; void color;
  return { level, cfg };
}
// 相手の選び方を変えて（o：変える項目だけ）、端末に残す
export function setOpp(o) {
  trainer.opp = { ...trainer.opp, ...o };
  saveJSON(KEYS.nnOpp, trainer.opp);
  changed();
}
