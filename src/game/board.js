// 盤面：マスごとのサイコロの列（下から順）・サイコロ全体・生き物の一覧
// 値を書き換えるのはこのファイルだけ（ほかのファイルは読むだけ。ES モジュールの live binding）
import { randomQuat, topValue } from './orient.js';

// ■ 座標：x（右）と z（手前）のマス番号。列の番号は idx(x, z) = z*N + x。高さ lv は 0 が床、列の下から数える。
// ■ 盤面の持ち物
//   N         盤の一辺（マス数）
//   grid      長さ N×N の配列。各要素が1マスの「サイコロの列」（下から順。いちばん上が at(x, z)）
//   dice      盤面にある（沈み中・湧き中も含む）サイコロ全部
//   creatures 生き物（プレイヤーと CPU）の一覧
// ほかのファイルが import で受け取るのは live binding なので、resetBoard で差し替えても最新が読める
// （ただし分割代入で値を取り出すと、その時点のものに固まるので、名前空間 import（* as board）で読むこと）
export let N = 24;
export let grid = []; // マスごとの積み。下から順の配列
export let dice = new Set(); // 盤にある全部のサイコロ（持っているものも）
export let creatures = []; // 生き物。並びの番号が id
// 盤面を作り直す（広さ N、空のマス・サイコロなし）
export function resetBoard(size = N) { N = size; grid = Array.from({ length: N * N }, () => []); dice = new Set(); }
export function setCreatures(list) { creatures = list; } // 生き物をまとめて入れ替える

// マス (x,z) の列の番号
export const idx = (x, z) => z * N + x;
export const inBounds = (x, z) => x >= 0 && z >= 0 && x < N && z < N; // 盤の中のマスか
export const EMPTY = []; // 盤の外を読んだ時に返す、空の列（書き換えない）
// マスの列（盤の外なら空の列）
export const colAt = (x, z) => (inBounds(x, z) ? grid[idx(x, z)] : EMPTY);
// その列の一番上のサイコロ
export const at = (x, z) => { const c = colAt(x, z); return c.length ? c[c.length - 1] : null; };
// 列の高さ（サイコロの数）
export const heightAt = (x, z) => colAt(x, z).length;
// d はその列のいちばん上か
export const isTop = (d) => at(d.x, d.z) === d;
// サイコロ d を (x,z) の列の上に乗せる（d の位置と段 lv も書き換える）
export function placeDie(d, x, z) { const c = grid[idx(x, z)]; d.x = x; d.z = z; d.lv = c.length; c.push(d); }
// サイコロ d をその列から外す（位置は変えない。置き直すのは placeDie）
export function liftDie(d) { const c = grid[idx(d.x, d.z)]; const i = c.indexOf(d); if (i >= 0) c.splice(i, 1); }
// マス番号 → 3D の世界の座標（盤の中心が原点）
export const worldX = (x) => x - N / 2 + 0.5;
export const worldZ = (z) => z - N / 2 + 0.5; // マス → 3D の z（盤の真ん中が 0）
// (x,z) にいる生き物（except は数えない。自分以外がいるかを調べる時に使う）
export const creatureAt = (x, z, except) => creatures.find((c) => c !== except && c.x === x && c.z === z) || null;
// (x,z) の足場の高さ：いちばん上のサイコロの上面（無ければ床の 0）。沈み・湧きで h が変わるぶんも含む
export function surfaceY(x, z) { const d = at(x, z); return d ? d.lv + Math.max(0, d.h) : 0; }

let dieId = 0; // サイコロの通し番号（記録・再現・描画の対応づけに使う）
// サイコロを1つ作って盤面に乗せる。h は大きさ（湧き上がる最中は小さい）、st は状態（normal・sinking・rising）。向きは乱数で決める
export function createDie(x, z, h = 1, st = 'normal') {
  const d = { id: dieId++, x, z, lv: 0, q: randomQuat(), h, state: st, anim: null, chain: 0, top: 1, owner: null };
  d.top = topValue(d.q);
  placeDie(d, x, z);
  dice.add(d);
  return d;
}
