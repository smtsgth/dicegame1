// 成績とリプレイの置き場（画面に依存しない部分）：端末への保存と読み出し、共有リンク用の圧縮
import { b64ToBytes, bytesToB64 } from '../game/base64.js';
import { MAX_DELETED, MAX_GHOSTS } from '../data/limits.js';
import { KEYS } from '../data/storage-keys.js';
import { loadJSON, saveJSON } from '../game/storage.js';
import { addStats, prune, shrink } from './records.js';


// ---- 圧縮（gzip）と、URL に載せられる文字列（base64url）----
// gzip の圧縮・展開の共通部分（バイト列 → バイト列）
async function pipe(bytes, S) {
  // gzip で縮める・戻す（ブラウザに付いている機能）
  const r = new Response(new Blob([bytes]).stream().pipeThrough(new S('gzip')));
  return new Uint8Array(await r.arrayBuffer());
}
// 記録を JSON → gzip → URL に載せられる base64url の文字列にする（共有リンク用）
export async function pack(obj) {
  // JSON → gzip → 文字。URL に入れても壊れない文字だけにする
  const u = await pipe(new TextEncoder().encode(JSON.stringify(obj)), CompressionStream);
  return bytesToB64(u).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
// 共有リンクの文字列を記録に戻す
export async function unpack(str) {
  const u = b64ToBytes(str.replace(/-/g, '+').replace(/_/g, '/'));
  return JSON.parse(new TextDecoder().decode(await pipe(u, DecompressionStream)));
}

// ---- 成績 ----
// 保存した件（新しい順）／id の件／通算の成績
export const listRecords = () => loadJSON(KEYS.replays, []);
export const getRecord = (id) => listRecords().find((r) => r.id === id); // 成績1件
export const readStats = () => loadJSON(KEYS.recordStats); // 通算の成績
// 終わった試合の件を足し、通算に加える。入りきらなければ、古いリプレイから外す
export function addRecord(entry) {
  saveJSON(KEYS.recordStats, addStats(readStats(), entry));
  // 新しい順。残す分だけにする
  const list = prune([entry, ...listRecords()]);
  while (!saveJSON(KEYS.replays, list) && shrink(list));
}
// 1件を消す。番号を控えて、同期や引き継ぎで戻ってこないようにする
export function removeRecord(id) {
  saveJSON(KEYS.deleted, [...loadJSON(KEYS.deleted, []), id].slice(-MAX_DELETED));
  saveJSON(KEYS.replays, listRecords().filter((x) => x.id !== id));
}

// ---- ゴースト ----
// 盤面（乱数の種）seed の自己ベストの記録。無ければ null
export const ghostFor = (seed) => loadJSON(KEYS.ghosts, {})[seed] || null;
// 同じ盤面の中でいちばん得点が高かった自分の動きを残す（新しい順に MAX_GHOSTS 件まで）
export function keepGhost(seed, score, track) {
  const g = loadJSON(KEYS.ghosts, {});
  if (g[seed] && g[seed].score >= score) return;
  g[seed] = { score, t: Date.now(), track };
  for (const k of Object.keys(g).sort((a, b) => g[b].t - g[a].t).slice(MAX_GHOSTS)) delete g[k];
  saveJSON(KEYS.ghosts, g);
}
