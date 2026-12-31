// 画面の流れのテスト：タイトル → ゲーム → 一時停止 → タイトル、チュートリアル、お題、CPU の設定、ゲームの終わり、設定の保存
//   node tests/smoke.mjs
import { openGame } from './lib.mjs';
import { check, finish } from './check.mjs';

const { page, errors, close } = await openGame();
// ページの中で関数を実行する
const ev = (fn, arg) => page.evaluate(fn, arg);
// ゲームを sec 秒ぶん進める（画面の更新ではなく、直接 1/30 秒ずつ）
const steps = (sec) => ev((n) => { for (let i = 0; i < n; i++) window.__game.step(1 / 30); }, Math.round(sec * 30));
// 見えているか：自分と親のどれも display:none / hidden でない
const visible = (id) => ev((id) => {
  for (let e = document.getElementById(id); e && e !== document.body; e = e.parentElement) {
    const cs = getComputedStyle(e);
    if (e.classList.contains('hidden') || e.hidden || cs.display === 'none' || cs.visibility === 'hidden') return false;
  }
  return !!document.getElementById(id);
}, id);
// 画面の状態（title・play・pause など）
const state = () => ev(() => window.__game.state);

try {
  // タイトル
  check('タイトルが出る', await visible('title'));
  check('始めるボタンがある', await visible('startbtn'));
  // 小さな盤面：矢印でメニューを動き、上へ抜けると奥の生き物選びへ。選んだものが設定に入る
  const on = (id) => ev((id) => document.querySelector(`#${id} .stagebtn.on`)?.textContent, id);
  check('メニューは始めスタートに乗っている', (await on('menustage')) === 'スタート');
  await page.keyboard.press('ArrowRight');
  check('矢印キーでとなりの項目へ移る', (await on('menustage')) === 'チュートリアル' && await ev(() => document.activeElement.id === 'tutbtn'));
  await page.hover('#setbtn');
  check('マウスを乗せた項目へ移る', (await on('menustage')) === '設定');
  await page.keyboard.press('ArrowUp'); await page.keyboard.press('ArrowRight');
  check('矢印キーで生き物を選べる', (await on('species')) === 'ピョン' && await ev(() => window.__game.settings.species === 1 && document.getElementById('pickname').textContent.startsWith('ピョン')));
  await page.click('#colors [data-i="2"]');
  check('色を選べる', await ev(() => window.__game.settings.species === 1 && window.__game.settings.color === 2));
  await page.click('#species [data-i="0"]');
  check('押して生き物を選べる（色は1つ目に戻る）', await ev(() => window.__game.settings.species === 0 && window.__game.settings.color === 0));

  // 自分で遊ぶゲーム（CPU 3人）
  await ev(() => { const g = window.__game; g.seed(7); Object.assign(g.settings, { players: 4, control: 'human', size: 12, countdown: 0, time: 0 }); });
  await page.click('#startbtn');
  await steps(0.5);
  check('ゲームが始まる', (await state()) === 'play', await state());
  check('ゲームの表示（HUD）が出る', await visible('hud'));
  const me0 = await ev(() => { const h = window.__game.human; return h && [h.x, h.z]; });
  check('自分のキャラクターがいる', !!me0);
  // 矢印キーで動く（4方向のどれかで位置が変わる）
  let moved = false;
  for (const k of ['ArrowUp', 'ArrowRight', 'ArrowDown', 'ArrowLeft']) {
    await page.keyboard.down(k); await steps(0.1); await page.keyboard.up(k); await steps(1.0);
    const p = await ev(() => { const h = window.__game.human; return [h.x, h.z]; });
    if (p[0] !== me0[0] || p[1] !== me0[1]) { moved = true; break; }
  }
  check('矢印キーで動ける', moved);
  await steps(5);
  check('CPU が考えて動く', (await ev(() => window.__game.psStats.think)) > 0);

  // 一時停止と再開
  await page.keyboard.press('Escape');
  check('Esc で一時停止', (await state()) === 'pause' && await visible('pause'));
  check('再開の絵が作られる', await ev(() => { const e = document.getElementById('resumeshot'); return !!e && (e.src || e.style.backgroundImage || '').length > 30; }));
  await page.keyboard.press('Escape');
  check('Esc で再開', (await state()) === 'play' && !(await visible('pause')));

  // 一時停止からタイトルへ
  await page.keyboard.press('Escape');
  await page.click('#quitbtn');
  await steps(0.2);
  check('一時停止からタイトルへ戻る', await visible('title'), await state());

  // 設定の窓（タイトルの設定はすべてここにまとめてある）
  check('設定の窓は最初は閉じている', !(await visible('setpanel')));
  await page.click('#setbtn');
  check('設定の窓が開く', await visible('setpanel'));
  check('設定の項目が並ぶ', (await ev(() => document.querySelectorAll('#setpanel input, #setpanel select').length)) > 20);
  // 設定を変えると、使っている表示（設定の窓・まとめ・一時停止の窓）と保存が追従する
  const follow = await ev(() => {
    const $ = (id) => document.getElementById(id), g = window.__game, old = g.settings.spawn;
    const put = (id, v) => { $(id).value = v; $(id).dispatchEvent(new Event('input', { bubbles: true })); };
    put('pspawn', 300);
    const r = [$('spawn').value, $('spawnval').textContent, $('pspawnval').textContent, $('setsumlist').textContent.includes('300%'), JSON.parse(localStorage.getItem('dicegame-settings')).spawn];
    put('spawn', old);
    return { r, back: $('pspawn').value === String(old) };
  });
  check('設定を変えると、ほかの窓の表示・まとめ・保存が追従する', JSON.stringify(follow.r) === JSON.stringify(['300', '300%', '300%', true, 300]) && follow.back, JSON.stringify(follow));
  // CPU の設定画面
  await page.click('#aibtn');
  check('CPU の設定画面が開く', await visible('aipanel'));
  check('CPU の設定項目が並ぶ', (await ev(() => document.querySelectorAll('#aipanel input, #aipanel select').length)) > 20);
  // ニューラルの指定（ニューラルにするか・使う重み・先読みの手数・通常のCPUの考え方との併用）は、強さのプリセットを選び直しても残る
  const slot0 = () => ev(() => { const s = window.__game.settings.aiSlots[0]; return { preset: s.preset, nn: !!s.nn, nnDepth: s.nnDepth, nnMix: !!s.nnMix }; });
  await page.click('#aitabs [data-i="0"]');
  await page.click('#ainn [data-nn]');
  check('併用は最初はオフ', !(await slot0()).nnMix && await ev(() => document.querySelector('#ainn [data-nnm="0"]').classList.contains('on')));
  await page.click('#ainn [data-nnd="0"]');
  check('先読みなしの時は、併用の切り替えを出さない', await ev(() => !document.querySelector('#ainn [data-nnm]')));
  await page.click('#ainn [data-nnd="3"]');
  await page.click('#ainn [data-nnm="1"]');
  await page.click('#aipresets [data-p="oni"]');
  let s0 = await slot0();
  check('強さのボタンでニューラルの指定が残る', s0.preset === 'oni' && s0.nn && s0.nnDepth === 3 && s0.nnMix, JSON.stringify(s0));
  const setLevel = (p) => ev((v) => { const el = document.getElementById('ailevel'); el.value = v; el.dispatchEvent(new Event('change')); }, p); // CPU の強さの欄を選ぶ
  await setLevel('easy');
  s0 = await slot0();
  check('全体の「CPUの強さ」でもニューラルの指定が残る', s0.preset === 'easy' && s0.nn && s0.nnDepth === 3 && s0.nnMix, JSON.stringify(s0));
  await setLevel('tatsujin');
  const t0 = await ev(() => { const s = window.__game.settings.aiSlots[0]; return [s.preset, s.depth, s.radius, s.delay, s.trick, document.getElementById('ailevel').value]; });
  check('「たつじん」は先読み・範囲が最大で、考える時間なし・空中技なし', JSON.stringify(t0) === JSON.stringify(['tatsujin', 100, 240, 0, false, 'tatsujin']), JSON.stringify(t0));
  await setLevel('normal'); // あとのテストのために戻す
  // 「戻る」：開いてから変えた所を取り消す／「？」：説明の吹き出し
  await page.click('#aiclose');
  const slots0 = await ev(() => JSON.stringify(window.__game.settings.aiSlots));
  // CPU の窓で性格とキャラクターを変えてから「戻る」を押し、開く前の枠の中身と比べる
  await page.click('#aibtn'); await page.click('#aipresets [data-p=oni]'); await page.click('#aichar [data-s="3"]');
  check('CPU の窓に、選んだキャラクターの能力値が出る', (await ev(() => document.querySelectorAll('#aistats .ab').length)) === 3);
  await page.click('[data-tip=depth]');
  check('ニューラルの先読みの説明が吹き出しで出る', await ev(() => !document.getElementById('aitip').hidden && document.getElementById('aitip').textContent.includes('通常のCPU')));
  await page.click('#aiback');
  check('CPU の窓の「戻る」で、変えた所が元に戻る', !(await visible('aipanel')) && (await ev(() => JSON.stringify(window.__game.settings.aiSlots))) === slots0);
  await page.click('#aibtn');
  await page.click('#ainn [data-nnm="0"]');
  await page.click('#ainn [data-nn]');
  await page.click('#aiclose');
  check('CPU の設定画面が閉じる', !(await visible('aipanel')));
  await page.click('#setclose');
  check('設定の窓が閉じる', !(await visible('setpanel')));

  // 題名画面の窓は、Esc で閉じる
  for (const [btn, panel] of [['pzbtn', 'pzlist'], ['replaybtn', 'replaypanel'], ['trainbtn', 'trainpanel']]) {
    await page.click('#' + btn); await page.keyboard.press('Escape');
    check(`題名画面の ${panel} が Esc で閉じる`, !(await visible(panel)));
  }

  // チュートリアル
  await page.click('#tutbtn');
  await steps(3);
  check('チュートリアルが始まる', await ev(() => !!window.__game.tut) && await visible('tutpanel'));
  const fits = await ev(async () => { // 説明が変わっても、上の窓の高さと、盤面が収まる距離は同じ
    const { G } = await import('/src/app/state.js'), { updateCamera } = await import('/src/app/camera.js');
    const dist = new Set(), heights = new Set();
    for (let k = 0; k < 150; k++) { window.__game.step(1 / 30); updateCamera(1 / 30); dist.add(G.fitD.toFixed(3)); heights.add(document.getElementById('tutpanel').offsetHeight); }
    return { dist: [...dist], heights: [...heights] };
  });
  check('チュートリアルの説明が変わっても、窓と盤面の大きさは同じ', fits.dist.length === 1 && fits.heights.length === 1, JSON.stringify(fits));
  await page.keyboard.press('Period');
  check('チュートリアルの > キーで次のレッスンへ進む', (await ev(() => window.__game.tut.i)) === 1);
  await page.keyboard.press('KeyY');
  check('チュートリアルの Y キーで確認の窓が出る', await visible('askquit') && await ev(() => document.getElementById('askquitmsg').textContent.startsWith('チュートリアル')));
  await page.keyboard.press('Escape');
  check('Esc でチュートリアルを続ける', !(await visible('askquit')) && await ev(() => !!window.__game.tut));
  // 足元の目：転がした後の上面 ⇔ 展開図
  // net()：足元の目の欄に描かれた点の数と、サイコロの実際の向きから出る目を、同じ並びの文字列で返す
  const net = () => ev(async () => {
    const { faces } = await import('/src/game/orient.js'), { at, creatures } = await import('/src/game/board.js'), { updateCompass } = await import('/src/app/compass.js');
    updateCompass();
    const c = creatures[1], f = faces(at(c.x, c.z));
    const shown = ['up', 'right', 'down', 'left', 'top', 'bottom'].map((k) => document.querySelectorAll(`#cf-${k} i[style]`).length).join('');
    return { shown, roll: [f.s, f.w, f.n, f.e, f.t, f.b].join(''), net: [f.n, f.e, f.s, f.w, f.t, f.b].join(''), bottom: document.getElementById('cf-bottom').offsetHeight > 0 };
  });
  const r1 = await net(); await page.keyboard.press('1'); const r2 = await net();
  check('足元の目は、はじめは転がした後の上面', r1.shown === r1.roll && !r1.bottom, JSON.stringify(r1));
  check('1 キーで展開図に切り替わり、6面の目が合う', r2.shown === r2.net && r2.bottom, JSON.stringify(r2));
  await page.click('#compass');
  check('クリックで転がした後の上面に戻る', (await net()).shown === r1.roll);
  await page.click('#tutquit');
  await steps(0.2);
  check('チュートリアルからタイトルへ戻る', await visible('title'));

  // お題：一覧 → 1問目 → 答えを見る（お手本が最後まで動く）
  await page.click('#pzbtn');
  check('お題の一覧が開く', await visible('pzlist'));
  // 自動作成の条件：手数が足りないと作れない。足りれば、条件つきの問題ができる
  await page.click('#pztabs button[data-l="cu"]');
  const setGen = (o) => ev((o) => { for (const [k, v] of Object.entries(o)) { const e = document.getElementById('pzgen' + k); e.value = v; e.dispatchEvent(new Event('input')); } }, o); // 自動作成のつまみを動かす
  // つまみ m 手数・c 連鎖数・k 連鎖の本数・cnt 作る問題数
  await setGen({ m: 5, c: 4, k: 3, cnt: 1 });
  check('手数が足りない条件では作れない', await ev(() => document.getElementById('pzgenbtn').disabled && document.getElementById('pzgenst').textContent.includes('6手以上')));
  await setGen({ m: 7 });
  await page.click('#pzgenbtn');
  await page.waitForFunction(() => window.__game.PUZZLES.cu.length && !document.getElementById('pzgenbtn').disabled, null, { timeout: 30000 });
  check('条件どおりの問題ができる', await ev(() => { const P = window.__game.PUZZLES.cu[0]; return P.m === 7 && P.c === 4 && P.k === 3; }));
  await page.click('#pztabs button[data-l="l1"]');
  await page.click('#pzgrid button');
  check('お題が始まる', await ev(() => !!window.__game.pz) && await visible('pzpanel'));
  await page.click('#pzans');
  let demoDone = false;
  for (let t = 0; t < 40 && !demoDone; t++) { await steps(0.5); demoDone = await ev(() => window.__game.pz.demoDone); }
  check('お題のお手本が最後まで動く', demoDone);
  await page.click('#pzquit');
  await steps(0.2);
  check('お題からタイトルへ戻る', await visible('title') && await ev(() => !window.__game.pz));

  // CPU だけで見るゲーム → 時間切れで終わる
  await ev(() => { const g = window.__game; g.seed(11); Object.assign(g.settings, { players: 3, control: 'watch', size: 12, countdown: 0, time: 15 }); });
  await page.click('#startbtn');
  await ev(() => { for (let i = 0; i < 510; i++) window.__game.step(0.0333); }); // 実際の画面と同じく、1/10000 秒に丸めた時間で進める（記録と再生を同じにするため）
  check('時間切れでゲームが終わる', (await state()) === 'over' && await visible('over'), await state());
  check('順位表が出る（3人）', (await ev(() => document.querySelectorAll('#ranking tr').length)) === 4);
  await page.click('#titlebtn');
  await steps(0.2);
  check('終わりからタイトルへ戻る', await visible('title'));

  // 成績：終わった試合が残り、そこからリプレイを最後まで見られる
  await page.waitForFunction(() => (localStorage.getItem('dicegame-replays') || '').includes('"rows"'));
  const scores = await ev(() => JSON.parse(localStorage.getItem('dicegame-replays'))[0].rows.map((r) => r.score));
  await page.click('#replaybtn');
  await page.click('#rectabs [data-tab="watch"]');
  check('観戦の得点順に試合が出る', await ev(() => document.querySelectorAll('#replaylist .saveitem').length === 1));
  const setSe = (id, v) => ev(([id, v]) => { const e = document.getElementById(id); e.value = v; e.dispatchEvent(new Event('input')); }, [id, v]); // 効果音の大きさのつまみを動かす
  await setSe('sevol', 40); // 記録した時とは違う音量にしておく
  await page.click('#replaylist [data-play]');
  await page.waitForFunction(() => window.__game.state !== 'title');
  await page.waitForFunction(() => window.__game.state === 'play');
  await page.keyboard.press('Escape');
  check('リプレイを止めても、音量は今の設定のまま', await ev(() => window.__game.audio.seVol === 0.4 && document.getElementById('psevol').value === '40'));
  await setSe('psevol', 60);
  await page.keyboard.press('Escape');
  await page.waitForFunction(() => window.__game.state === 'over', null, { timeout: 90000 }); // 再生は実際の時間で進む
  const shown = await ev(() => [...document.querySelectorAll('#ranking td.sc')].map((e) => Number(e.textContent.replace(/,/g, ''))));
  check('リプレイが記録と同じ結果で終わる', (await state()) === 'over' && JSON.stringify(shown) === JSON.stringify([...scores].sort((a, b) => b - a)) && !(await ev(() => document.getElementById('fdetail').textContent.includes('違う展開'))), JSON.stringify([shown, scores]));
  await page.click('#titlebtn');
  await steps(0.2);

  check('リプレイ中に変えた音量は、終わった後も残る', await ev(() => window.__game.settings.seVol === 60 && document.getElementById('sevol').value === '60' && window.__game.settings.players === 3));

  // 設定は（ゲームを始めると保存され）再読み込みしても残る
  await ev(() => { const e = document.getElementById('size'); e.value = '18'; e.dispatchEvent(new Event('input')); });
  await page.click('#startbtn');
  await steps(0.5);
  await page.reload();
  await page.waitForFunction(() => window.__game && window.__game.step);
  await ev(() => window.__game.hold(true));
  check('設定が保存される（盤面の広さ）', (await ev(() => window.__game.settings.size)) === 18, String(await ev(() => window.__game.settings.size)));

  // 同じ設定で試合をくり返しても、GPU に置く形と絵が増え続けない（生き物・名札・景色の片づけと使い回し）
  const gpu = await ev(() => {
    const g = window.__game, { memory } = g.renderer.info, seen = [];
    // 生き物の種類と色は試合ごとに変わり、初めての見た目の分だけは増えるので、決めておく
    const slots = g.settings.aiSlots.map((s) => ({ ...s }));
    g.settings.aiSlots.forEach((s) => Object.assign(s, { species: 1, color: 1 }));
    for (let i = 0; i < 6; i++) { g.startGame(); g.setState('play'); g.draw(0.016); seen.push([memory.geometries, memory.textures]); }
    g.settings.aiSlots.forEach((s, i) => Object.assign(s, slots[i]));
    return seen;
  });
  check('試合をくり返しても GPU の記憶が増えない', gpu[5][0] <= gpu[1][0] && gpu[5][1] <= gpu[1][1], JSON.stringify(gpu));

  // いちばん拡大しても、盤面の四隅が画面に入っている（追う視点・固定、向きを変えている途中も）。値は画面の端を 1 とした、いちばん外の角の場所
  const seen = await ev(async () => {
    const g = window.__game, { zoom, setCamFix, setCamLimit, rotateCam, updateCamera } = await import('/src/app/camera.js'), half = g.settings.size / 2, out = [];
    const edge = () => {
      g.camera.updateMatrixWorld();
      return Math.max(...[[-half, -half], [half, -half], [-half, half], [half, half]].flatMap(([x, z]) => { const p = g.camera.position.clone().set(x, 0, z).project(g.camera); return [Math.abs(p.x), Math.abs(p.y)]; }));
    };
    for (const fix of [true, false]) {
      setCamFix(fix, true); zoom(-999); rotateCam(1);
      let worst = 0;
      for (let i = 0; i < 90; i++) { updateCamera(1 / 30); worst = Math.max(worst, edge()); }
      out.push(worst);
    }
    // 制限をなしにすると、盤の角がはみ出すまで近づける
    setCamLimit(false); zoom(-999);
    for (let i = 0; i < 90; i++) updateCamera(1 / 30);
    const free = edge();
    setCamLimit(true);
    return { limited: out, free };
  });
  check('いちばん拡大しても盤面全体が見える', seen.limited.every((v) => v > 0.5 && v <= 1), JSON.stringify(seen));
  check('拡大の制限をなしにすると、もっと近づける', seen.free > 1.5, JSON.stringify(seen));
} catch (e) {
  check('テストの途中で失敗', false, e.message.split('\n')[0]);
}
check('ページのエラーが無い', errors.length === 0, errors.slice(0, 3).join(' / '));
await close();
finish('smoke');
