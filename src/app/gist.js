// GitHub の Gist と、この端末の記録をやり取りする（画面に依存しない部分。画面は gist-ui.js）。
// ファイルの中身は「データの引き継ぎ」（transfer.js）と同じ形で、受け取る時の合わせ方も同じ。
// アクセストークンはこの端末の localStorage にだけ置き、api.github.com へ送る。書き出しや Gist の中身には入れない
import { AUTO_SKIP, GIST_API, GIST_BEST, GIST_CUR, GIST_DESC, GIST_FILES, GIST_MARK, GIST_MARK_TEXT, GIST_PAGES, GIST_SAVED } from '../data/gist.js';
import { KEYS, PREFIX } from '../data/storage-keys.js';
import { DEVICE_SETTINGS, TRANSFER_GROUPS } from '../data/transfer.js';
import { applyBundle, bundleText, makeBundle, readBundle } from './transfer.js';

const NN = KEYS.nn.slice(PREFIX.length), BEST = KEYS.nnBest.slice(PREFIX.length), SAVES = KEYS.nnSaves.slice(PREFIX.length);
const b64 = (s) => btoa(String.fromCharCode(...new TextEncoder().encode(s))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const unb64 = (s) => new TextDecoder().decode(Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0)));
const json = (text, fallback) => { try { return JSON.parse(text ?? 'null') ?? fallback; } catch (e) { return fallback; } };

// ファイル名 → 画面に出す重みの名前（重みでなければ null）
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
  for (const o of json(store.getItem(KEYS.nnSaves), [])) add(`${GIST_SAVED}${b64(o.name)}.json`, { [SAVES]: JSON.stringify([o]) });
  return out;
}

// ---- GitHub の API ----
async function api(token, path, { method = 'GET', body } = {}) {
  let res;
  try {
    res = await fetch(GIST_API + path, {
      method, cache: 'no-store', body: body && JSON.stringify(body),
      headers: { Accept: 'application/vnd.github+json', Authorization: `Bearer ${token}` },
    });
  } catch (e) { throw new Error('GitHub につながりません'); }
  if (res.ok) return res.json();
  const why = res.status === 401 ? 'トークンが正しくないか、期限が切れています'
    : res.status === 403 || res.status === 404 ? 'トークンに Gist の読み書きの権限がないか、回数の上限です' : 'GitHub がエラーを返しました';
  throw Object.assign(new Error(`${why}（${res.status}）`), { status: res.status });
}
export const readLogin = (store) => json(store.getItem(KEYS.gist), null); // { token, id }。つないでいなければ null
const writeLogin = (store, login) => store.setItem(KEYS.gist, JSON.stringify(login));
export const disconnect = (store) => { store.removeItem(KEYS.gist); store.removeItem(KEYS.gistBase); };
// このゲームの Gist を探す（無ければ null）
async function findGist(token) {
  for (let page = 1; page <= GIST_PAGES; page++) {
    const a = await api(token, `/gists?per_page=100&page=${page}`);
    const hit = a.find((g) => g.description === GIST_DESC);
    if (hit) return hit.id;
    if (a.length < 100) break;
  }
  return null;
}
// トークンを確かめて、端末に残す
export async function connect(store, token) {
  const id = await findGist(token);
  disconnect(store); // 前のつなぎ先で覚えた「最後の同期」は使わない
  writeLogin(store, { token, id });
}
// いまの Gist：{ files }。まだ無ければ files は空
export async function openGist(store) {
  const login = readLogin(store);
  if (login.id) {
    try { return await api(login.token, `/gists/${login.id}`); } catch (e) { if (e.status !== 404) throw e; } // 消されていたら探し直す
  }
  const id = await findGist(login.token);
  writeLogin(store, { ...login, id });
  return id ? api(login.token, `/gists/${id}`) : { files: {} };
}
// files（ファイル名 → { content } か、消すなら null）を書く。Gist が無ければ、秘密の Gist を作る
async function writeGist(store, files) {
  const login = readLogin(store);
  if (login.id) return api(login.token, `/gists/${login.id}`, { method: 'PATCH', body: { files } });
  const g = await api(login.token, '/gists', { method: 'POST', body: { description: GIST_DESC, public: false, files: { [GIST_MARK]: { content: GIST_MARK_TEXT }, ...files } } });
  writeLogin(store, { ...login, id: g.id });
  return g;
}
// Gist のファイルの中身。大きいファイルは途中で切られるので、その時は本体を取りに行く
async function content(file) {
  if (!file.truncated) return file.content;
  const res = await fetch(file.raw_url, { cache: 'no-store' });
  if (!res.ok) throw new Error(`Gist のファイルを読めません（${res.status}）`);
  return res.text();
}

// ---- 通信と書き込みを1つずつ順に行う ----
let chain = Promise.resolve();
export function locked(fn) {
  const p = chain.then(fn);
  chain = p.catch(() => {});
  return p;
}

// ---- 設定と成績の自動の同期 ----
const keysOf = (group) => TRANSFER_GROUPS.find((g) => g[0] === group)[3].filter((k) => !AUTO_SKIP.includes(k));
// 保存場所の代わり（合わせた結果を、書き込まずに調べるため）
const memory = (entries) => {
  const m = new Map(entries.filter(([, v]) => v !== null && v !== undefined));
  return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, v), removeItem: (k) => m.delete(k) };
};
// 並び順の違いと「無い」「空」の違いをならした文字列（中身が同じかを比べる）
function sorted(v) {
  if (Array.isArray(v)) return v.map(sorted);
  if (!v || typeof v !== 'object') return v;
  return Object.fromEntries(Object.keys(v).sort().map((k) => [k, sorted(v[k])]));
}
function canon(store, group) {
  return JSON.stringify(keysOf(group).map((key) => {
    const v = json(store.getItem(key), store.getItem(key));
    if (key === KEYS.settings && v) for (const k of DEVICE_SETTINGS) delete v[k];
    const text = JSON.stringify(sorted(v));
    return text === '[]' || text === '{}' ? 'null' : text;
  }));
}
const copy = (store, group) => memory(keysOf(group).map((k) => [k, store.getItem(k)]));
// store の group の中身に、bundle を合わせた結果（store は変えない）
function merged(store, group, bundle) {
  const m = copy(store, group);
  applyBundle(m, bundle, [group]);
  return m;
}
const bundleOfStore = (store, group) => {
  const { data } = readBundle(makeBundle(store, [group]));
  for (const key of AUTO_SKIP) delete data[key.slice(PREFIX.length)];
  return { data };
};
// 1回分の同期。canApply：この端末の記録を書き換えてよい時（題名画面で窓を閉じている時）。
// 戻り値 changed：この端末を書き換えた（読み込み直す）／pending：書き換えたいが、今はできない
export async function syncOnce(store, canApply) {
  const gist = await openGist(store), files = {};
  let changed = false, pending = false;
  const remote = async (group) => {
    const file = gist.files[GIST_FILES[group]];
    return file ? readBundle(await content(file)) : null;
  };
  // この端末を bundle に合わせて変える必要があれば変える。今できなければ pending
  const pull = (group, bundle) => {
    if (canon(merged(store, group, bundle), group) === canon(store, group)) return true;
    if (!canApply()) { pending = true; return false; }
    if (!applyBundle(store, bundle, [group]).ok) throw new Error('この端末の保存場所がいっぱいです');
    changed = true;
    return true;
  };
  const push = (group, source) => { files[GIST_FILES[group]] = { content: bundleText(bundleOfStore(source, group).data) }; };

  // 成績：両方を合わせて、足りない方へ反映する
  const records = await remote('records');
  if (records) {
    const theirs = memory(Object.entries(records.data).map(([k, v]) => [PREFIX + k, v]));
    const next = merged(theirs, 'records', bundleOfStore(store, 'records'));
    if (canon(next, 'records') !== canon(theirs, 'records')) push('records', next);
    pull('records', records);
  } else push('records', store);

  // 設定：最後に同期してから、この端末で変えていれば送る。そうでなく Gist の方が変わっていれば受け取る
  const settings = await remote('settings');
  const base = store.getItem(KEYS.gistBase), mine = canon(store, 'settings');
  const theirs = settings && canon(memory(Object.entries(settings.data).map(([k, v]) => [PREFIX + k, v])), 'settings');
  if (!settings || (base !== null && mine !== base)) {
    if (mine !== theirs) push('settings', store);
    store.setItem(KEYS.gistBase, mine);
  } else if (theirs !== base || base === null) {
    if (pull('settings', settings)) store.setItem(KEYS.gistBase, theirs);
  }
  if (Object.keys(files).length) await writeGist(store, files);
  return { changed, pending };
}
// この端末の設定か成績が、前に見た時から変わったかを調べるための文字列
export const snapshot = (store) => canon(store, 'settings') + canon(store, 'records');

// ---- 手で送る・受け取る・消す。groups は ['settings','records'] のうち選んだもの、weights は重みのファイル名の一覧 ----
// 送る。成績は Gist の分と合わせてから送る（ほかの端末の成績を消さないため）。設定と重みは上書き
export async function send(store, groups, weights) {
  const gist = await openGist(store), files = {};
  if (groups.includes('settings')) files[GIST_FILES.settings] = { content: makeBundle(store, ['settings']) };
  if (groups.includes('records')) {
    let mine = makeBundle(store, ['records']);
    const old = gist.files[GIST_FILES.records];
    if (old) {
      // Gist の中身を入れた仮の保存場所に、この端末の分を合わせる
      const m = new Map(Object.entries(readBundle(await content(old)).data).map(([k, v]) => [PREFIX + k, v]));
      const temp = { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, v), removeItem: (k) => m.delete(k) };
      applyBundle(temp, readBundle(mine), ['records']);
      mine = makeBundle(temp, ['records']);
    }
    files[GIST_FILES.records] = { content: mine };
  }
  for (const w of localWeights(store)) if (weights.includes(w.file)) files[w.file] = { content: bundleText(w.data) };
  await writeGist(store, files);
  return Object.keys(files).length;
}
// 受け取って、この端末の記録と合わせる。戻り値は applyBundle と同じ＋ missing（Gist に無かった区分）
export async function receive(store, groups, weights) {
  const gist = await openGist(store), data = {}, saves = [], use = new Set(), missing = [];
  const names = [...groups.map((g) => GIST_FILES[g]), ...weights];
  for (const name of names) {
    const file = gist.files[name];
    if (!file) { missing.push(name); continue; }
    const d = readBundle(await content(file)).data;
    if (d[SAVES]) saves.push(...json(d[SAVES], []));
    Object.assign(data, d);
    use.add(weightLabel(name) === null ? name.replace(/\.json$/, '') : 'weights');
  }
  if (saves.length) data[SAVES] = JSON.stringify(saves);
  if (!use.size) return { ok: true, dropped: 0, missing, count: 0 };
  return { ...applyBundle(store, { data }, [...use]), missing, count: use.size };
}
// Gist から重みのファイルを消す
export async function removeWeights(store, weights) {
  await writeGist(store, Object.fromEntries(weights.filter((f) => weightLabel(f) !== null).map((f) => [f, null])));
}
