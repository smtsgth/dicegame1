// Gist との送受信を、GitHub の代わりを立てて確かめる。Node だけで動く（通信はしない）
import { connect, localWeights, openGist, readLogin, receive, removeWeights, send, weightLabel } from '../src/app/gist.js';
import { KEYS } from '../src/data/storage-keys.js';
import { check, finish } from './check.mjs';

// localStorage の代わり
const store = (init = {}) => {
  const m = new Map(Object.entries(init).map(([k, v]) => [k, JSON.stringify(v)]));
  return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, v), removeItem: (k) => m.delete(k), get: (k) => JSON.parse(m.get(k) ?? 'null') };
};
// GitHub の代わり：Gist を1つだけ持つ
let gist = null;
const sent = [];
globalThis.fetch = async (url, { method = 'GET', headers, body } = {}) => {
  const reply = (data, status = 200) => ({ ok: status < 300, status, json: async () => structuredClone(data) });
  if (headers.Authorization !== 'Bearer good') return reply({}, 401);
  if (body) sent.push(body);
  if (method === 'POST') { gist = { id: 'g1', ...JSON.parse(body) }; return reply(gist, 201); }
  if (method === 'PATCH') {
    for (const [f, v] of Object.entries(JSON.parse(body).files)) if (v) gist.files[f] = v; else delete gist.files[f];
    return reply(gist);
  }
  return url.includes('/gists?') ? reply(gist ? [gist] : []) : reply(gist);
};
const rec = (id, t) => ({ id, t, me: 0, rows: [{ score: t, maxChain: 2 }] });
const a = store({ [KEYS.settings]: { size: 30 }, [KEYS.replays]: [rec('a', 1)], [KEYS.nnSaves]: [{ id: 'w1', name: '甲', st: 'A' }, { id: 'w2', name: '乙', st: 'B' }], [KEYS.nn]: { st: 'cur' } });
const b = store({ [KEYS.replays]: [rec('b', 2)], [KEYS.nnSaves]: [{ id: 'w1', name: '丙', st: 'C' }] });

let why = ''; try { await connect(a, 'bad'); } catch (e) { why = e.message; }
check('違うトークンは理由を出して断る', why.includes('401') && readLogin(a) === null);
await connect(a, 'good');
const files = localWeights(a).map((w) => w.file), ko = files.find((f) => weightLabel(f) === '甲');
await send(a, ['settings', 'records'], [ko]);
check('秘密の Gist を作り、選んだ重みだけを送る', gist.public === false && Object.keys(gist.files).filter(weightLabel).join() === ko);
check('トークンは Gist に送らない', !sent.join().includes('good') && !sent.join().includes('dicegame-gist'));
await connect(b, 'good');
check('別の端末は同じ Gist を見つける', readLogin(b).id === 'g1');
await send(b, ['records'], []);
const r = await receive(b, ['settings', 'records'], [ko]);
check('受け取ると合わさる。番号が重なる重みは付け直す', r.ok && b.get(KEYS.settings).size === 30 && b.get(KEYS.replays).map((x) => x.id).join() === 'b,a'
  && b.get(KEYS.nnSaves).map((s) => s.name).join() === '丙,甲' && new Set(b.get(KEYS.nnSaves).map((s) => s.id)).size === 2);
await receive(a, ['records'], []);
check('先に送った端末も、後の成績を受け取れる（消えていない）', a.get(KEYS.replays).map((x) => x.id).join() === 'b,a');
await removeWeights(b, [ko, 'settings.json']);
check('Gist の重みを消す。重み以外は消さない', !(await openGist(b)).files[ko] && !!gist.files['settings.json'] && b.get(KEYS.nnSaves).length === 2);
finish('gist');
