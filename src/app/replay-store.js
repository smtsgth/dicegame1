// 成績とリプレイの置き場（画面に依存しない部分）：端末への保存と読み出し、共有リンク用の圧縮
import { loadJSON, saveJSON } from '../game/storage.js';
import { addStats, prune, shrink } from './records.js';

// 保存先と上限：KEY 試合の成績とリプレイ／SKEY 通算の成績／GKEY ゴースト（自己ベストの動き）
const KEY = 'korokoro-replays', SKEY = 'korokoro-record-stats', GKEY = 'korokoro-ghosts', MAX_GHOSTS = 12;

// ---- 圧縮（gzip）と、URL に載せられる文字列（base64url）----
// gzip の圧縮・展開の共通部分（バイト列 → バイト列）
async function pipe(bytes, S) {
  const r = new Response(new Blob([bytes]).stream().pipeThrough(new S('gzip')));
  return new Uint8Array(await r.arrayBuffer());
}
// 記録を JSON → gzip → URL に載せられる base64url の文字列にする（共有リンク用）
export async function pack(obj) {
  const u = await pipe(new TextEncoder().encode(JSON.stringify(obj)), CompressionStream);
  let s = ''; for (let i = 0; i < u.length; i += 8192) s += String.fromCharCode.apply(null, u.subarray(i, i + 8192));
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
// 共有リンクの文字列を記録に戻す
export async function unpack(str) {
  const t = atob(str.replace(/-/g, '+').replace(/_/g, '/')), u = new Uint8Array(t.length);
  for (let i = 0; i < t.length; i++) u[i] = t.charCodeAt(i);
  return JSON.parse(new TextDecoder().decode(await pipe(u, DecompressionStream)));
}

// ---- 成績 ----
// 保存した件（新しい順）／id の件／通算の成績
export const listRecords = () => loadJSON(KEY, []);
export const getRecord = (id) => listRecords().find((r) => r.id === id);
export const readStats = () => loadJSON(SKEY);
// 終わった試合の件を足し、通算に加える。入りきらなければ、古いリプレイから外す
export function addRecord(entry) {
  saveJSON(SKEY, addStats(readStats(), entry));
  const list = prune([entry, ...listRecords()]);
  while (!saveJSON(KEY, list) && shrink(list));
}
export function removeRecord(id) { saveJSON(KEY, listRecords().filter((x) => x.id !== id)); }

// ---- ゴースト ----
// 盤面（乱数の種）seed の自己ベストの記録。無ければ null
export const ghostFor = (seed) => loadJSON(GKEY, {})[seed] || null;
// 同じ盤面の中でいちばん得点が高かった自分の動きを残す（新しい順に MAX_GHOSTS 件まで）
export function keepGhost(seed, score, track) {
  const g = loadJSON(GKEY, {});
  if (g[seed] && g[seed].score >= score) return;
  g[seed] = { score, t: Date.now(), track };
  for (const k of Object.keys(g).sort((a, b) => g[b].t - g[a].t).slice(MAX_GHOSTS)) delete g[k];
  saveJSON(GKEY, g);
}
