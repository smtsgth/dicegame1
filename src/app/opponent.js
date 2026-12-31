// 学習・対抗戦の相手（他の CPU）の選び方
import { AI_LEVELS, AI_LEVEL_NAMES } from '../ai.js';
import { KEYS } from '../data/storage-keys.js';
import { MAX_FOES } from '../data/limits.js';
import { nets } from '../game/nn.js';
import { settings } from '../game/settings.js';
import { loadJSON, saveJSON } from '../game/storage.js';
import { changed, trainer } from './train-state.js';

// ---- 対戦相手（他の CPU）の選び方：強さの段階と、自己対戦か他の CPU との対戦か。端末に覚えておく ----
trainer.opp = { mode: 'self', level: 'normal', slot: 0 };   // level：強さの段階か 'custom'（CPU設定の細かい設定で作った slot 番目のCPU）
// 前に選んだ相手。知らない値は初期値に直してから使う
const savedOpp = loadJSON(KEYS.nnOpp);
const isLevel = (l) => l === 'custom' || !!AI_LEVELS[l]; // 選べる強さか
// 相手1体ぶんの指定を、知っている形にする。level：強さ（'' は上の「他のCPUの設定」と同じ）／slot：カスタムの時の CPU の番号／
// w：使う重み（'' は通常のCPU、'cur' はいまの重み、ほかは保存枠の id）
const seatOf = (s) => ({ level: isLevel(s?.level) ? s.level : '', slot: Math.max(0, Math.min(7, s?.slot | 0)), w: String(s?.w || '') });
// 相手の数（1〜MAX_FOES。覚えていなければ 3）と、相手ごとの指定
const foesOf = (o) => ({ count: Math.max(1, Math.min(MAX_FOES, o?.count | 0 || 3)), seats: Array.from({ length: MAX_FOES }, (_, i) => seatOf(o?.seats?.[i])) });
Object.assign(trainer.opp, foesOf(null));
if (savedOpp) {
  trainer.opp = {
    mode: savedOpp.mode === 'cpu' ? 'cpu' : 'self', level: isLevel(savedOpp.level) ? savedOpp.level : 'normal',
    slot: Math.max(0, Math.min(7, savedOpp.slot | 0)), ...foesOf(savedOpp),
  };
}
const oppLevel = () => (isLevel(trainer.opp.level) ? trainer.opp.level : 'normal'); // 他のCPUの段階（知らない名前なら「ふつう」）
export const levelName = (l = oppLevel()) => (l === 'custom' ? `カスタム（CPU${trainer.opp.slot + 1}）` : AI_LEVEL_NAMES[l]); // 段階の名前
// 試合の Worker へ渡す相手の指定：{ level, cfg }。カスタムのときは、CPU設定の細かい設定（slot 番目）をそのまま写して渡す
export const oppSpec = () => specOf(oppLevel(), trainer.opp.slot);
// 強さ level（カスタムなら slot 番目）の指定
function specOf(level, slot) {
  if (level !== 'custom') return { level, cfg: null };
  const s = settings.aiSlots[slot] || settings.aiSlots[0];
  const { nn, nnw, nnMix, species, color, ...cfg } = JSON.parse(JSON.stringify(s)); // 併用も外す（重みを学ぶ・比べるための試合なので）
  void nn; void nnw; void nnMix; void species; void color;
  return { level, cfg };
}
// 学習の試合へ渡す、人数と相手ごとの指定。p：保存した重み（消した重みを指していたら通常のCPU）／cur：いまの重みを使う
export function foeSpecs() {
  const { count, seats } = trainer.opp;
  const foes = seats.slice(0, count).map(({ level, slot, w }) => ({ ...(level ? specOf(level, slot) : oppSpec()), cur: w === 'cur', p: nets.get(w)?.p.slice() ?? null }));
  return { players: count + 1, foes };
}
// 相手を1体ずつ選んでいないか（全員が「他のCPUの設定」の通常のCPU）
const plainFoes = () => trainer.opp.seats.slice(0, trainer.opp.count).every((s) => !s.level && !nets.has(s.w) && s.w !== 'cur');
// 学習の様子の文に出す、相手の呼び名
export const foeLabel = () => (plainFoes() ? `「${levelName()}」のCPU` : `選んだ相手（${trainer.opp.count}体）`);
// i 番目の相手の指定を変える（o：変える項目だけ）
export const setFoe = (i, o) => setOpp({ seats: trainer.opp.seats.map((s, k) => (k === i ? { ...s, ...o } : s)) });
// 相手の選び方を変えて（o：変える項目だけ）、端末に残す
export function setOpp(o) {
  trainer.opp = { ...trainer.opp, ...o };
  saveJSON(KEYS.nnOpp, trainer.opp);
  changed();
}
