// お題のテスト：お題の答え（puzzles.js の a）を自分のキャラクターで打って、クリアになるかを確かめる
//   node tests/puzzles.mjs          全部（2,000問）
//   node tests/puzzles.mjs --quick  各段階から20問ずつ（10問おき）
// 自作（cu）には、条件つき（手数・連鎖数・本数）の問題をその場で作って入れる
import { openGame } from './lib.mjs';

const ALL = !process.argv.includes('--quick'); // --quick なら 10 問に1問
const { page, errors, close } = await openGame();
const t0 = Date.now(); // 始めた時刻（かかった秒を出す）
// ページの中で、段階ごとに全部のお題を解く
const res = await page.evaluate(async (ALL) => {
  const g = window.__game;
  const out = { tried: 0, fails: [] };
  const busy = () => [...g.dice()].some((d) => d.anim) || !!g.creatures[0].anim; // まだ動いているか
  const run = (n) => { for (let i = 0; i < n; i++) g.step(1 / 30); }; // n コマ進める
  const { LEVELS } = await import('/src/game/puzzle-gen.js'), { setSeed } = await import('/src/game/puzzle-rand.js'), { generatePlanned } = await import('/src/game/puzzle-plan-gen.js');
  // 条件つきの自動作成（手数・連鎖・本数）でも作って、一緒に確かめる
  setSeed(3); g.PUZZLES.cu = [];
  for (const [m, c, k] of [[30, 0, 0], [0, 10, 0], [0, 0, 10], [30, 10, 10], [8, 3, 2]]) for (const n of [1, 6, 10]) g.PUZZLES.cu.push(generatePlanned(LEVELS[n - 1], { m, c, k }));
  // lv：段階（自作は cu）
  for (const lv of Object.keys(g.PUZZLES)) {
    const list = g.PUZZLES[lv];
    for (let i = 0; i < list.length; i += ALL || lv === 'cu' ? 1 : 10) {
      g.seed(1);
      g.startPuzzle(lv, i);
      // 始まりの動きが落ち着くまで少し進める
      run(5);
      // 答えの手を1つずつ打つ。動きが止まってから次へ
      const steps = g.pzSteps(list[i].a);
      let ok = true;
      for (const st of steps) {
        let t = 0;
        // 前の手の動きが終わるのを待つ（300 コマで打ち切り）
        while (busy() && t++ < 300) run(1);
        if (g.act(g.creatures[0], st.dir, st.mode, st.dist) === false) { ok = false; break; }
        run(2);
      }
      let t = 0;
      // 最後の手の後、沈み終わってクリアになるまで待つ
      while (ok && !g.pz.solved && t++ < 600) run(1);
      out.tried++;
      if (!ok || !g.pz.solved) out.fails.push(`${lv} No.${i + 1}${ok ? '' : '（手が打てない）'}`);
    }
  }
  return out;
}, ALL);
await close();
// 結果：解けなかったお題は 20 件まで名前を出す
for (const f of res.fails.slice(0, 20)) console.log('NG ', f);
if (errors.length) console.log('NG  ページのエラー', errors.slice(0, 3));
const fails = res.fails.length + (errors.length ? 1 : 0);
console.log(`お題 ${res.tried}問を答えどおりに解いた：クリア ${res.tried - res.fails.length}問 (${((Date.now() - t0) / 1000).toFixed(1)}秒)`);
console.log(JSON.stringify({ test: 'puzzles', tried: res.tried, fails }));
process.exit(fails ? 1 : 0);
