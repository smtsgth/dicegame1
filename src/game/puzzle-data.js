// お題解きの問題の読み書き（お題の文・達成の判定・サイコロの並び・答えの手順）。遊ぶ側（puzzle-mode.js）と作る側（puzzle-gen.js など）が共に使う。決まった値は ../data/puzzle-levels.js
import { PZ_KEY } from '../data/puzzle-levels.js';

// お題の目標の文（g：'all'＝全部消す／'chainN'＝N連鎖／'clearN'＝N個以上）
export const pzGoalText = (P) => P.g === 'all' ? '盤面のサイコロを全部消そう'
  : P.g.startsWith('chain') ? `${P.g.slice(5)}チェインを出そう` : `サイコロを${P.g.slice(5)}個以上沈めよう`;
// 自動作成で付けた条件（連鎖数 c・本数 k）の一覧 { text 文, now いまの値, need いる値, unit }。now は max 最大の連鎖・runs 始めた本数から
export const pzConds = (P, { maxChain = 0, runs = 0 } = {}) => [
  P.c && { text: `${P.c}チェイン以上を出す`, now: maxChain, need: P.c, unit: 'チェイン' },
  P.k && { text: `別々の連鎖を${P.k}本以上作る`, now: runs, need: P.k, unit: '本' },
].filter(Boolean);
// お題 P の目標と条件を達成したか。now：{ all 全部沈んだか, sunk 沈めた数, maxChain 最大の連鎖, runs 始めた連鎖の本数 }
export function pzGoalMet(P, now) {
  if (pzConds(P, now).some((c) => c.now < c.need)) return false;
  if (P.g === 'all') return now.all;
  return (P.g.startsWith('chain') ? now.maxChain : now.sunk) >= Number(P.g.slice(5));
}
// サイコロの並びの文字「x z 上の目 奥の目」（空白区切り）と、その配列 { x, z, top, far } の行き来
export const diceText = (list) => list.map(({ x, z, top, far }) => `${x}${z}${top}${far}`).join(' ');
export const parseDice = (d) => d.split(' ').map((t) => { const [x, z, top, far] = [...t].map(Number); return { x, z, top, far }; }); // 「x z 上の目 奥の目」の4文字を並べた文字列を、サイコロの一覧に
// 答えの文字列を手順の配列にする。1手：{ dir 方向, mode やり方, dist 距離, key 押すキーの表示, dice 最後にサイコロが動くか(*) }
export const pzSteps = (a) => a.split(' ').filter(Boolean).map((t) => {
  const dir = 'urdl'.indexOf(t[0]), [mode, dist, k] = PZ_KEY[t.slice(1).replace('*', '')];
  return { dir, mode, dist, key: k + '↑→↓←'[dir], dice: t.endsWith('*') };
});
