// GitHub の Gist と、この端末の記録をやり取りする（画面に依存しない部分。画面は gist-ui.js）。
// ファイルの中身は「データの引き継ぎ」（transfer.js）と同じ形で、受け取る時の合わせ方も同じ。
// アクセストークンはこの端末の localStorage にだけ置き、api.github.com へ送る。書き出しや Gist の中身には入れない
import { GIST_API, GIST_BEST, GIST_CUR, GIST_DESC, GIST_FILES, GIST_MARK, GIST_MARK_TEXT, GIST_PAGES, GIST_SAVED } from '../data/gist.js';
import { KEYS, PREFIX } from '../data/storage-keys.js';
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
export const disconnect = (store) => store.removeItem(KEYS.gist);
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
export async function connect(store, token) { writeLogin(store, { token, id: await findGist(token) }); }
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

// ---- 送る・受け取る・消す。groups は ['settings','records'] のうち選んだもの、weights は重みのファイル名の一覧 ----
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
