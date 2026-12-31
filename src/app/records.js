// 得点の成績（画面にも端末の保存にも依存しない部分）。1 試合を 1 件にして、残す件とリプレイを残す件を決める。
// 件の形：{ id, t 終わった時刻, me 自分の番号（CPUだけの試合は -1）, size 盤の広さ, time 試合の秒数,
//           rows 席ごとの [{ name, score, maxChain, cleared }], data 圧縮したリプレイ（残していなければ無い） }
// 成績を付ける前の版で保存した件は rows が無く、title（一覧に出す文字）と data だけを持つ。
import { MAX_COUNTED } from '../data/limits.js';
export const MAX_RECORDS = 100;    // 新しい順に残す件数
export const KEEP_RECENT = 8;      // 新しい順にリプレイを残す件数
export const KEEP_BEST = 10;       // 自分の得点が高い順にリプレイを残す件数
const KEEP_WATCH = 3;       // CPUだけの試合で、1位の得点が高い順にリプレイを残す件数

// 成績の得点：自分が遊んだ試合は自分の得点、CPUだけの試合は1位の得点
export const scoreOf = (r) => (r.me >= 0 ? r.rows[r.me].score : Math.max(...r.rows.map((x) => x.score)));
// 自分の順位（自分より高い得点の人数＋1）。CPUだけの試合は 0
export const placeOf = (r) => (r.me >= 0 ? 1 + r.rows.filter((x) => x.score > r.rows[r.me].score).length : 0);
// 得点の高い順の件（mine：自分が遊んだ試合／それ以外：CPUだけの試合）。同じ得点は先に出した方が上
export const ranked = (list, mine) => list.filter((r) => r.rows && (r.me >= 0) === mine).sort((a, b) => scoreOf(b) - scoreOf(a) || a.t - b.t);

// 通算の成績に 1 件足す（自分が遊んだ試合だけ。件を消しても残るように、件とは別に持つ）
export function addStats(stats, r) {
  const s = { games: 0, wins: 0, total: 0, best: 0, bestChain: 0, ...stats };
  if (r.me < 0) return s;
  s.games++; if (r.rows.length > 1 && placeOf(r) === 1 && r.rows.filter((x) => x.score === r.rows[r.me].score).length === 1) s.wins++; // 同点は1位の回数に数えない
  if (r.id !== undefined) s.ids = [...(s.ids || []), r.id].slice(-MAX_COUNTED);
  s.total += r.rows[r.me].score; s.best = Math.max(s.best, r.rows[r.me].score); s.bestChain = Math.max(s.bestChain, r.rows[r.me].maxChain);
  return s;
}

// リプレイを残す件（残す優先の高い順）
function keepers(list) {
  return [...new Set([...list.slice(0, KEEP_RECENT), ...ranked(list, true).slice(0, KEEP_BEST), ...ranked(list, false).slice(0, KEEP_WATCH)])];
}
// 新しい順の一覧 list を整える：残す対象でない件からリプレイを外し、多すぎる件を消す
export function prune(list) {
  // 残す分（新しいもの・上位）だけを選ぶ
  const keep = new Set(keepers(list));
  return list.filter((r, i) => i < MAX_RECORDS || keep.has(r)).map((r) => { if (!keep.has(r)) delete r.data; return r; });
}
// 保存しきれない時に、容量を 1 件ぶん減らす（古い方のリプレイ → 古い方の件）。これ以上減らせなければ false
export function shrink(list) {
  for (let i = list.length - 1; i > 0; i--) if (list[i].data) { delete list[i].data; return true; }
  if (list.length > 1) { list.pop(); return true; }
  return false;
}
