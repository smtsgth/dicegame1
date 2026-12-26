// お題解きの問題の読み方（お題の文・答えの手順）。決まった値は ../data/puzzle-levels.js
import { PZ_KEY } from '../data/puzzle-levels.js';

// お題の目標の文（g：'all'＝全部消す／'chainN'＝N連鎖／'sinkN'＝N個以上）
export const pzGoalText = (P) => P.g === 'all' ? '盤面のサイコロを全部消そう'
  : P.g.startsWith('chain') ? `${P.g.slice(5)}チェインを出そう` : `サイコロを${P.g.slice(5)}個以上沈めよう`;
// 答えの文字列を手順の配列にする。1手：{ dir 方向, mode やり方, dist 距離, key 押すキーの表示, dice 最後にサイコロが動くか(*) }
export const pzSteps = (a) => a.split(' ').filter(Boolean).map((t) => {
  const dir = 'urdl'.indexOf(t[0]), [mode, dist, k] = PZ_KEY[t.slice(1).replace('*', '')];
  return { dir, mode, dist, key: k + '↑→↓←'[dir], dice: t.endsWith('*') };
});
