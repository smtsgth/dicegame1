// ニューラルネットの重みを、Gist へ送る・受け取る・Gist から消す。画面に依存しない（画面は gist-weights-ui.js）。
// 重みは1つを1ファイルにする。中身は復元保存（transfer.js）と同じ形なので、受け取る時の合わせ方も同じ
import { GIST_BEST, GIST_CUR, GIST_SAVED } from '../data/share.js';
import { KEYS, PREFIX } from '../data/storage-keys.js';
import { fileText, openGist, writeGist } from './gist-api.js';
import { parseList } from './store-text.js';
import { applyBundle, bundleText, readBundle } from './transfer.js';

// ファイルの中で使う名前（保存場所の名前から頭を取ったもの）
const NN = KEYS.nn.slice(PREFIX.length), BEST = KEYS.nnBest.slice(PREFIX.length), SAVES = KEYS.nnSaves.slice(PREFIX.length);
// 重みの名前（日本語も）を、ファイル名に使える文字（base64url）にする／戻す
const b64 = (s) => btoa(String.fromCharCode(...new TextEncoder().encode(s))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const unb64 = (s) => new TextDecoder().decode(Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0)));

// ファイル名 → 画面に出す重みの名前（重みのファイルでなければ null）
export function weightLabel(file) {
  if (file === GIST_CUR) return 'いまの重み';
  if (file === GIST_BEST) return 'いちばん強かった重み';
  if (!file.startsWith(GIST_SAVED)) return null;
  try { return unb64(file.slice(GIST_SAVED.length).replace(/\.json$/, '')); } catch (e) { return null; }
}
// この端末にある重み：{ file Gist でのファイル名, name 画面の名前, data ファイルに入れる中身 }
export function localWeights(store) {
  const out = [], add = (file, data) => out.push({ file, name: weightLabel(file), data });
  const cur = store.getItem(KEYS.nn), best = store.getItem(KEYS.nnBest);
  if (cur) add(GIST_CUR, { [NN]: cur });
  if (best) add(GIST_BEST, { [BEST]: best });
  for (const o of parseList(store.getItem(KEYS.nnSaves))) add(`${GIST_SAVED}${b64(o.name)}.json`, { [SAVES]: JSON.stringify([o]) });
  return out;
}
// 選んだ重み（ファイル名の一覧）を送る。同じ名前は上書き
export async function sendWeights(store, names) {
  await openGist(store); // Gist の番号を確かめる（消されていたら探し直す）
  const files = {};
  for (const w of localWeights(store)) if (names.includes(w.file)) files[w.file] = { content: bundleText(w.data) };
  await writeGist(store, files);
}
// 選んだ重みを受け取って、この端末の重みと合わせる。
// 戻り値：{ ok 書けたか, dropped 枠がいっぱいで入らなかった数, count Gist にあった数 }
export async function receiveWeights(store, names) {
  const gist = await openGist(store), data = {}, saves = [];
  let count = 0;
  for (const name of names) {
    const file = gist.files[name];
    if (!file) continue;
    const d = readBundle(await fileText(file)).data;
    // 保存した重みは1つの一覧にまとめ、合わせるのは1回にする
    if (d[SAVES]) saves.push(...parseList(d[SAVES]));
    Object.assign(data, d);
    count++;
  }
  if (saves.length) data[SAVES] = JSON.stringify(saves);
  if (!count) return { ok: true, dropped: 0, count };
  return { ...applyBundle(store, { data }, ['weights']), count };
}
// Gist から重みのファイルを消す（重み以外のファイル名は無視する）
export async function removeWeights(store, names) {
  await openGist(store);
  await writeGist(store, Object.fromEntries(names.filter((f) => weightLabel(f) !== null).map((f) => [f, null])));
}
