// 端末の記録が外と行き来する経路を、ブラウザの画面を操作して確かめる：
// 壊れた保存値での起動、ファイルに保存と復元、共有リンク、Gist の同期（GitHub は、このテストの中の代わりが返す）
//   node tests/browser-data.mjs
import { readFileSync } from 'node:fs';
import { openGame } from './lib.mjs';
import { check, finish } from './check.mjs';

const EVIL = '"><img src=x onerror="window.__evil=1">'; // 画面に出ると、プログラムが動く文字列
const pages = [];
// 端末を1台開く。知らせの窓（alert・confirm・prompt）は「はい」で閉じ、文を dialogs に残す
async function device() {
  const d = await openGame();
  d.dialogs = [];
  d.page.on('dialog', (x) => { d.dialogs.push(x.message()); x.accept().catch(() => {}); });
  // ページが自分で読み込み直した瞬間に重なったら、読み込みを待ってもう一度する
  d.ev = async (fn, arg) => {
    for (let i = 0; ; i++) {
      try { return await d.page.evaluate(fn, arg); } catch (e) {
        if (i >= 3 || !/context was destroyed|navigation/i.test(String(e))) throw e;
        await d.ready();
      }
    }
  };
  d.ready = () => d.page.waitForFunction(() => window.__game && window.__game.step);
  // 同期などでページが自分で読み込み直している最中に重なると、読み込みは中止になるので、もう一度する
  d.reload = async () => {
    await d.page.reload().catch(async () => { await d.page.waitForLoadState(); await d.page.reload(); });
    await d.ready();
  };
  d.clean = () => d.ev(() => !window.__evil && !document.querySelector('img[onerror]'));
  pages.push(d);
  return d;
}
const read = (d, key) => d.ev((k) => JSON.parse(localStorage.getItem('dicegame-' + k)), key);
const click = (d, sel) => d.ev((s) => document.querySelector(s).click(), sel);
const wait = (d, ms) => d.page.waitForTimeout(ms);

// ---- GitHub の Gist の代わり ----
const gists = new Map(); // 番号 → { description, files }
async function fakeGitHub(d) {
  await d.page.route('https://api.github.com/**', (route) => {
    const req = route.request(), { pathname, searchParams } = new URL(req.url());
    const send = (status, body) => route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body), headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' } });
    if (req.method() === 'OPTIONS') return send(200, {});
    if (req.headers().authorization !== 'Bearer good-token') return send(401, {});
    const id = pathname.split('/')[2];
    if (req.method() === 'GET' && !id) return send(200, searchParams.get('page') === '1' ? [...gists].map(([i, g]) => ({ id: i, description: g.description })) : []);
    if (req.method() === 'POST') { const body = req.postDataJSON(); gists.set('g1', { description: body.description, files: body.files }); return send(201, { id: 'g1', files: body.files }); }
    const g = gists.get(id);
    if (!g) return send(404, {});
    if (req.method() === 'PATCH') for (const [name, f] of Object.entries(req.postDataJSON().files)) { if (f) g.files[name] = f; else delete g.files[name]; }
    return send(200, { id, files: g.files });
  });
}

try {
  // ---- 壊れた保存値でも起動する ----
  const a = await device();
  await a.ev((evil) => {
    const deep = '{"x":' + '['.repeat(50000) + ']'.repeat(50000) + '}';
    const put = (k, v) => localStorage.setItem('dicegame-' + k, typeof v === 'string' ? v : JSON.stringify(v));
    put('settings', { size: 1e300, players: 1e9, species: 99, bgm: evil, aiSlots: [{ depth: null, radius: evil, preset: { toString: 1 } }] });
    put('aisaves', [{ t: 1 }, { t: 2, name: { toString: 0 }, slot: { depth: evil } }]);
    put('nn-saves', [{ id: evil, name: evil, st: 'AAAA' }]);
    put('ghosts', { 1: null }); put('replays', [{ id: evil, rows: 'x' }]); put('pz-custom', [{ N: 100000 }]);
    put('nn-opp', { level: { toString: 1 }, seats: [{ w: evil }] }); put('record-stats', deep);
  }, EVIL);
  await a.reload();
  check('壊れた保存値でも起動する', a.errors.length === 0, a.errors[0]);
  check('範囲の外の値は収める', await a.ev(() => { const s = window.__game.settings; return s.players <= 32 && s.size <= 100; }));
  for (const [btn, close] of [['#aibtn', '#aiclose'], ['#trainbtn', '#trainclose'], ['#replaybtn', '#replayclose'], ['#pzbtn', '#pzlistclose']]) { await click(a, btn); await wait(a, 700); await click(a, close); }
  check('CPU設定・学習・成績・お題の窓が開ける', a.errors.length === 0, a.errors[0]);
  check('仕込んだ文字列は画面で動かない', await a.clean());

  // ---- 成績を作る（短い試合を観戦で終わらせる） ----
  const b = await device();
  await b.ev(() => { Object.assign(window.__game.settings, { control: 'watch', players: 2, size: 10, time: 15, countdown: 0, dens: 30 }); window.__game.seed(5); });
  await click(b, '#startbtn');
  await b.ev(() => { for (let i = 0; i < 30 * 60 && window.__game.state !== 'over'; i++) window.__game.step(1 / 30); });
  await b.page.waitForFunction(() => (JSON.parse(localStorage.getItem('dicegame-replays')) || []).length === 1);
  check('終わった試合が成績に残る', true);

  // ---- 共有リンク ----
  await b.reload();
  await b.ev(() => { Object.defineProperty(navigator, 'clipboard', { value: { writeText: async (t) => { window.__link = t; } } }); });
  await click(b, '#replaybtn'); await wait(b, 500);
  await click(b, '#replaylist [data-link]');
  await b.page.waitForFunction(() => window.__link);
  const link = await b.ev(() => window.__link);
  check('リンクが作れる', link.startsWith('http://game.local/#r='));
  const c = await device();
  await c.ev(() => { window.__game.settings.players = 7; });
  await click(c, '#setbtn'); await c.ev(() => { const e = document.getElementById('players'); e.value = 7; e.dispatchEvent(new Event('input', { bubbles: true })); }); await click(c, '#setclose');
  await c.page.goto('about:blank'); await c.page.goto(link); await c.ready();
  await c.page.waitForFunction(() => window.__game.state !== 'title', null, { timeout: 15000 }).catch(() => {});
  check('リンクを開くと再生が始まる', await c.ev(() => window.__game.state !== 'title' && window.__game.settings.players === 2), c.dialogs[0]);
  check('再生の間も、端末の設定は自分のもののまま', (await read(c, 'settings')).players === 7);
  // 仕込んだリンクと、長すぎるリンク
  const badLink = await c.ev(async (evil) => {
    const { pack } = await import('/src/app/replay-store.js');
    return pack({ v: 1, seed: 1, settings: { players: 2, bgm: evil, aiSlots: [{ depth: evil }] }, w: { [evil]: 'x' }, dts: [160, 160], acts: [], human: 0 });
  }, EVIL);
  for (const [name, data, ok] of [['仕込んだリンク', badLink, async () => c.clean()], ['長すぎるリンク', 'A'.repeat(20000), async () => c.dialogs.some((m) => m.includes('読み込めません'))]]) {
    c.dialogs.length = 0;
    await c.page.goto('about:blank'); await c.page.goto('http://game.local/#r=' + data); await c.ready(); await wait(c, 2500);
    check(`${name}は、害なく扱う`, await ok() && (await read(c, 'settings')).players === 7);
  }
  const own = c.errors.filter((m) => !m.includes("'sessionStorage'")); // 途中で開く空白のページでは、lib.mjs の準備が失敗する
  check('共有リンクの間にエラーが出ない', own.length === 0, own[0]);

  // ---- ファイルに保存して、別の端末で復元 ----
  await click(b, '#replayclose');
  await click(b, '#setbtn'); await b.ev(() => { document.getElementById('restore').open = true; });
  await wait(b, 300);
  const [down] = await Promise.all([b.page.waitForEvent('download'), click(b, '#xferexport')]);
  const text = readFileSync(await down.path(), 'utf8');
  check('ファイルに保存できる', JSON.parse(text).data !== undefined);
  const e = await device();
  const restore = async (content) => {
    await click(e, '#setbtn'); await e.ev(() => { document.getElementById('restore').open = true; }); await wait(e, 300);
    await e.page.setInputFiles('#xferfile', { name: 'save.json', mimeType: 'application/json', buffer: Buffer.from(content) });
    await e.page.waitForFunction(() => !document.getElementById('xferload').hidden);
    await Promise.all([e.page.waitForEvent('load'), click(e, '#xferload')]);
    await e.ready();
  };
  await restore(text);
  check('復元で成績が入る', (await read(e, 'replays'))?.length === 1, e.dialogs[0]);
  const bad = JSON.parse(text);
  bad.data.settings = JSON.stringify({ size: 30, bgm: EVIL, aiSlots: [{ depth: EVIL }] });
  bad.data['nn-saves'] = JSON.stringify([{ id: EVIL, name: EVIL, st: 'AAAA' }]);
  await restore(JSON.stringify(bad));
  await click(e, '#trainbtn'); await wait(e, 1000);
  check('仕込んだファイルを復元しても、害がない', await e.clean() && (await read(e, 'settings')).size === 30 && !JSON.stringify(await read(e, 'nn-saves')).includes('<img'));
  check('復元の間にエラーが出ない', e.errors.length === 0, e.errors[0]);

  // ---- Gist の同期 ----
  const connect = async (d, token) => {
    await click(d, '#setbtn'); await d.ev((t) => { document.getElementById('sync').open = true; document.getElementById('gisttoken').value = t; }, token);
    await click(d, '#gistconnect'); await wait(d, 2500);
  };
  await fakeGitHub(b); await b.reload(); await connect(b, 'wrong-token');
  check('違うトークンは断る', await b.ev(() => document.getElementById('giststatus').textContent.includes('401')) && !(await read(b, 'gist')));
  await connect(b, 'good-token');
  check('つなぐと Gist に送る', gists.has('g1') && 'records.json' in gists.get('g1').files, Object.keys(gists.get('g1')?.files || {}).join());
  check('トークンは Gist に送らない', !JSON.stringify(gists.get('g1')).includes('good-token'));
  const f = await device();
  await fakeGitHub(f); await connect(f, 'good-token');
  await click(f, '#setclose'); await wait(f, 5000); await f.ready();
  check('別の端末が成績を受け取る', (await read(f, 'replays'))?.length === 1);
  // Gist の中身が仕込まれていても、害がない
  gists.get('g1').files['settings.json'] = { content: JSON.stringify({ format: 'dicegame-transfer', version: 1, data: { settings: JSON.stringify({ bgm: EVIL, size: 1e9 }) } }) };
  await f.reload(); await wait(f, 5000); await f.ready();
  check('仕込んだ Gist を受け取っても、害がない', await f.clean() && (await f.ev(() => window.__game.settings.size <= 100)));
} catch (err) {
  check('最後まで進む', false, String(err).split('\n')[0]);
} finally {
  for (const d of pages) await d.close();
}
finish('browser-data');
