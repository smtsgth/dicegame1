// 設定と成績を、この端末と Gist の間でそろえる（1回分）。画面に依存しない（いつ行うかは gist-auto.js）。
// 成績：両方を合わせ、足りない方へ反映する。
// 設定：「最後に同期した時の設定」（KEYS.gistBase）と比べ、この端末で変えていれば送り、そうでなく Gist が変わっていれば受け取る
import { AUTO_SKIP, GIST_FILES } from '../data/gist.js';
import { KEYS, PREFIX } from '../data/storage-keys.js';
import { DEVICE_SETTINGS, TRANSFER_GROUPS } from '../data/transfer.js';
import { fileText, openGist, writeGist } from './gist-api.js';
import { memoryStore, parseJSON } from './store-text.js';
import { applyBundle, bundleText, makeBundle, readBundle } from './transfer.js';

// 区分（'settings'／'records'）で自動の同期の対象にする保存場所
const keysOf = (group) => TRANSFER_GROUPS.find((g) => g[0] === group)[3].filter((k) => !AUTO_SKIP.includes(k));
// 読み込んだファイルの中身を、保存場所の形にする
const storeOfBundle = (bundle) => memoryStore(Object.entries(bundle.data).map(([k, v]) => [PREFIX + k, v]));
// 保存場所の group の中身を、ファイルに入れる形にする
function bundleOfStore(store, group) {
  const { data } = readBundle(makeBundle(store, [group]));
  for (const key of AUTO_SKIP) delete data[key.slice(PREFIX.length)];
  return { data };
}
// ---- 中身が同じかの比べ方 ----
// オブジェクトのキーを順に並べる（書いた順の違いを無くす）
function sorted(v) {
  if (Array.isArray(v)) return v.map(sorted);
  if (!v || typeof v !== 'object') return v;
  return Object.fromEntries(Object.keys(v).sort().map((k) => [k, sorted(v[k])]));
}
// group の中身を、比べるための文字列にする。「無い」と「空」は同じとみなし、端末ごとの設定（画質など）は除く
function canon(store, group) {
  return JSON.stringify(keysOf(group).map((key) => {
    const v = parseJSON(store.getItem(key), store.getItem(key));
    if (key === KEYS.settings && v) for (const k of DEVICE_SETTINGS) delete v[k];
    const text = JSON.stringify(sorted(v));
    return text === '[]' || text === '{}' ? 'null' : text;
  }));
}
// store の group に bundle を合わせたら、どうなるか（store は変えない）
function merged(store, group, bundle) {
  const m = memoryStore(keysOf(group).map((k) => [k, store.getItem(k)]));
  applyBundle(m, bundle, [group]);
  return m;
}

// ---- 1回分の同期の部品。run：{ store この端末, gist, files Gist へ書くもの, canApply, changed, pending } ----
// Gist の group の中身（まだ無ければ null）
async function remoteBundle(run, group) {
  const file = run.gist.files[GIST_FILES[group]];
  return file ? readBundle(await fileText(file)) : null;
}
// この端末を bundle に合わせて変える必要があれば変える。今は書き換えられなければ pending にして false
function pull(run, group, bundle) {
  const { store } = run;
  if (canon(merged(store, group, bundle), group) === canon(store, group)) return true; // もう同じ
  if (!run.canApply()) { run.pending = true; return false; }
  if (!applyBundle(store, bundle, [group]).ok) throw new Error('この端末の保存場所がいっぱいです');
  run.changed = true;
  return true;
}
// source の group の中身を、Gist へ書くものに入れる
function push(run, group, source) {
  run.files[GIST_FILES[group]] = { content: bundleText(bundleOfStore(source, group).data) };
}
// 成績：Gist とこの端末の分を合わせて、両方をその中身にする
async function syncRecords(run) {
  const records = await remoteBundle(run, 'records');
  if (!records) { push(run, 'records', run.store); return; }
  // Gist の中身にこの端末の分を合わせて、増える（変わる）なら送る
  const theirs = storeOfBundle(records);
  const next = merged(theirs, 'records', bundleOfStore(run.store, 'records'));
  if (canon(next, 'records') !== canon(theirs, 'records')) push(run, 'records', next);
  pull(run, 'records', records);
}
// 設定：変えた方から、変えていない方へ写す（両方で変えていれば、この端末を優先）
async function syncSettings(run) {
  const { store } = run, settings = await remoteBundle(run, 'settings');
  const base = store.getItem(KEYS.gistBase), mine = canon(store, 'settings');
  const theirs = settings && canon(storeOfBundle(settings), 'settings');
  if (!settings || (base !== null && mine !== base)) {
    // Gist にまだ無いか、最後の同期の後にこの端末で変えた：この端末の設定を送る
    if (mine !== theirs) push(run, 'settings', store);
    store.setItem(KEYS.gistBase, mine);
  } else if (theirs !== base || base === null) {
    // Gist が変わっているか、つないだばかり：受け取る。書き換えられた時だけ「同期した」ことにする
    if (pull(run, 'settings', settings)) store.setItem(KEYS.gistBase, theirs);
  }
}
// 1回分の同期。canApply()：この端末の記録を書き換えてよいか（題名画面で窓を閉じている時）。
// 戻り値 changed：この端末を書き換えた（読み込み直す）／pending：書き換えたいが、今はできない
export async function syncOnce(store, canApply) {
  const run = { store, canApply, gist: await openGist(store), files: {}, changed: false, pending: false };
  await syncRecords(run);
  await syncSettings(run);
  if (Object.keys(run.files).length) await writeGist(store, run.files);
  return { changed: run.changed, pending: run.pending };
}
// この端末の設定か成績が、前に見た時から変わったかを調べるための文字列
export const snapshot = (store) => canon(store, 'settings') + canon(store, 'records');
