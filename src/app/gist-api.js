// GitHub の Gist との通信と、つなぎ先（アクセストークンと Gist の番号）の管理。画面に依存しない。
// 自動の同期は gist-sync.js、重みの送受信は gist-weights.js。
// アクセストークンはこの端末の localStorage にだけ置き、api.github.com へ送る。保存ファイルや Gist の中身には入れない
import { GIST_API, GIST_DESC, GIST_MARK, GIST_MARK_TEXT, GIST_PAGES } from '../data/share.js';
import { KEYS } from '../data/storage-keys.js';
import { parseJSON } from './store-text.js';

// ---- 通信と書き込みを1つずつ順に行う ----
let chain = Promise.resolve(); // 直前に頼まれた仕事
// fn を、前の仕事が終わってから実行する（自動の同期と手の操作が、同時に Gist を読み書きしないように）
export function locked(fn) {
  const p = chain.then(fn);
  chain = p.catch(() => {}); // 失敗しても、次の仕事は動かす
  return p;
}

// ---- GitHub の API ----
// path を呼んで、返ってきた JSON を返す。失敗は、画面にそのまま出せる理由の付いた Error（status は HTTP の番号）
async function api(token, path, { method = 'GET', body } = {}) {
  let res;
  try {
    res = await fetch(GIST_API + path, {
      method, cache: 'no-store', body: body && JSON.stringify(body), // no-store：古い中身を読まない
      headers: { Accept: 'application/vnd.github+json', Authorization: `Bearer ${token}` },
    });
  } catch (e) { throw new Error('GitHub につながりません'); }
  if (res.ok) return res.json();
  const why = res.status === 401 ? 'トークンが正しくないか、期限が切れています'
    : res.status === 403 || res.status === 404 ? 'トークンに Gist の読み書きの権限がないか、回数の上限です' : 'GitHub がエラーを返しました';
  throw Object.assign(new Error(`${why}（${res.status}）`), { status: res.status });
}

// ---- つなぎ先 ----
export const readLogin = (store) => parseJSON(store.getItem(KEYS.gist), null); // { token, id }。つないでいなければ null
const writeLogin = (store, login) => store.setItem(KEYS.gist, JSON.stringify(login));
// 通信の後で番号を覚える。待っている間に接続を解除・変更されていたら、トークンを書き戻さない
const keepLogin = (store, login) => { if (readLogin(store)?.token === login.token) writeLogin(store, login); };
// 接続を解除する：トークンと、「最後に同期した設定」を消す
export const disconnect = (store) => { store.removeItem(KEYS.gist); store.removeItem(KEYS.gistBase); };
// このゲームの Gist を、説明文を目印に探して番号を返す（無ければ null）
async function findGist(token) {
  for (let page = 1; page <= GIST_PAGES; page++) {
    const a = await api(token, `/gists?per_page=100&page=${page}`);
    for (const hit of a.filter((g) => g.description === GIST_DESC)) {
      if (!(await api(token, `/gists/${hit.id}`)).fork_of) return hit.id; // 他人の Gist の写し（フォーク）は、同期先にしない
    }
    if (a.length < 100) break; // 最後のページ
  }
  return null;
}
// トークンを確かめて、端末に残す。違うトークンなら Error（端末の記録は変えない）
export async function connect(store, token) {
  const id = await findGist(token);
  disconnect(store); // 前のつなぎ先で覚えた「最後の同期」は使わない
  writeLogin(store, { token, id });
}

// ---- Gist の読み書き ----
// いまの Gist（files：ファイル名 → 中身の情報）。まだ無ければ files は空
export async function openGist(store) {
  const login = readLogin(store);
  if (login.id) {
    try { return await api(login.token, `/gists/${login.id}`); } catch (e) { if (e.status !== 404) throw e; } // 消されていたら探し直す
  }
  const id = await findGist(login.token);
  keepLogin(store, { ...login, id });
  return id ? api(login.token, `/gists/${id}`) : { files: {} };
}
// files（ファイル名 → { content } か、消すなら null）を書く。書かないファイルはそのまま。Gist が無ければ、秘密の Gist を作る
export async function writeGist(store, files) {
  const login = readLogin(store);
  if (login.id) return api(login.token, `/gists/${login.id}`, { method: 'PATCH', body: { files } });
  const all = { [GIST_MARK]: { content: GIST_MARK_TEXT }, ...files };
  const g = await api(login.token, '/gists', { method: 'POST', body: { description: GIST_DESC, public: false, files: all } });
  keepLogin(store, { ...login, id: g.id });
  return g;
}
// Gist のファイルの中身。大きいファイルは途中で切られて届くので、その時は本体を取りに行く
export async function fileText(file) {
  if (!file.truncated) return file.content;
  const res = await fetch(file.raw_url, { cache: 'no-store' });
  if (!res.ok) throw new Error(`Gist のファイルを読めません（${res.status}）`);
  return res.text();
}
