// 盤面：マスごとのサイコロの列（下から順）・サイコロ全体・生き物の一覧
// 値を書き換えるのはこのファイルだけ（ほかのファイルは読むだけ。ES モジュールの live binding）
import { randomQuat, topValue } from './orient.js';

export let N = 24;
export let grid = [];
export let dice = new Set();
export let creatures = [];
// 盤面を作り直す（広さ N、空のマス・サイコロなし）
export function resetBoard(size = N) { N = size; grid = Array.from({ length: N * N }, () => []); dice = new Set(); }
export function setCreatures(list) { creatures = list; }

export const idx = (x, z) => z * N + x;
export const inBounds = (x, z) => x >= 0 && z >= 0 && x < N && z < N;
export const EMPTY = [];
export const colAt = (x, z) => (inBounds(x, z) ? grid[idx(x, z)] : EMPTY);
// その列の一番上のサイコロ
export const at = (x, z) => { const c = colAt(x, z); return c.length ? c[c.length - 1] : null; };
export const heightAt = (x, z) => colAt(x, z).length;
export const isTop = (d) => at(d.x, d.z) === d;
export function placeDie(d, x, z) { const c = grid[idx(x, z)]; d.x = x; d.z = z; d.lv = c.length; c.push(d); }
export function liftDie(d) { const c = grid[idx(d.x, d.z)]; const i = c.indexOf(d); if (i >= 0) c.splice(i, 1); }
export const worldX = (x) => x - N / 2 + 0.5;
export const worldZ = (z) => z - N / 2 + 0.5;
export const creatureAt = (x, z, except) => creatures.find((c) => c !== except && c.x === x && c.z === z) || null;
export function surfaceY(x, z) { const d = at(x, z); return d ? d.lv + Math.max(0, d.h) : 0; }

let dieId = 0;
export function createDie(x, z, h = 1, st = 'normal') {
  const d = { id: dieId++, x, z, lv: 0, q: randomQuat(), h, state: st, anim: null, chain: 0, top: 1, owner: null };
  d.top = topValue(d.q);
  placeDie(d, x, z);
  dice.add(d);
  return d;
}
