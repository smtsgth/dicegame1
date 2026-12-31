// Gist との送受信を、GitHub の代わりを立てて確かめる。Node だけで動く（通信はしない）
import { connect, localWeights, openGist, readLogin, receive, removeWeights, send, syncOnce, weightLabel } from '../src/app/gist.js';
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
// ---- 自動の同期 ----
gist = null;
const yes = () => true, ids = (s) => s.get(KEYS.replays).map((x) => x.id).sort().join();
const c = store({ [KEYS.settings]: { size: 30, quality: 'high' }, [KEYS.replays]: [rec('c', 1)], [KEYS.recordStats]: { games: 1, wins: 0, total: 1, best: 1, bestChain: 2 } });
const d = store({ [KEYS.settings]: { size: 10, quality: 'low' }, [KEYS.replays]: [rec('d', 2)], [KEYS.recordStats]: { games: 1, wins: 0, total: 2, best: 2, bestChain: 2 } });
await connect(c, 'good'); await syncOnce(c, yes); await connect(d, 'good');
const wait = await syncOnce(d, () => false);
check('遊んでいる間は端末を書き換えず、後に回す', wait.pending && !wait.changed && d.get(KEYS.settings).size === 10);
const first = await syncOnce(d, yes);
check('つないだ端末は Gist の設定を受け取る。画質はそのまま', first.changed && d.get(KEYS.settings).size === 30 && d.get(KEYS.settings).quality === 'low');
await syncOnce(c, yes);
check('成績は両方の端末にそろい、通算は1回ずつ数える', ids(c) === 'c,d' && ids(d) === 'c,d' && c.get(KEYS.recordStats).games === 2 && d.get(KEYS.recordStats).games === 2);
const n = sent.length, r1 = await syncOnce(c, yes), r2 = await syncOnce(d, yes);
check('変化が無ければ、送りも書き換えもしない', sent.length === n && !r1.changed && !r2.changed);
c.setItem(KEYS.settings, JSON.stringify({ size: 50, quality: 'high' }));
await syncOnce(c, yes); await syncOnce(d, yes);
check('片方で変えた設定は、もう片方へ', d.get(KEYS.settings).size === 50);
d.setItem(KEYS.replays, JSON.stringify(d.get(KEYS.replays).filter((x) => x.id !== 'c'))); d.setItem(KEYS.deleted, '["c"]');
await syncOnce(d, yes); await syncOnce(c, yes); await syncOnce(d, yes);
check('消した成績は戻らず、もう片方でも消える。通算は変わらない', ids(c) === 'd' && ids(d) === 'd' && c.get(KEYS.recordStats).games === 2 && d.get(KEYS.recordStats).games === 2);
finish('gist');
