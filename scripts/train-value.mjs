// 先読みの価値関数を、遊ばせて集めたデータで学習する（ブラウザを自動操作して、局面の特徴と、そのあとの得点の増え方を集めて回帰する）
// 使い方：node scripts/train-value.mjs [回数] [1回の試合数] [beta] [書き出す先]
import { writeFileSync } from 'node:fs';
import { openGame } from '../tests/lib.mjs';

const [rounds = 3, games = 60, beta = 1] = process.argv.slice(2, 5).map(Number), out = process.argv[5] || 'assets/nn/value.json';
const { page, close } = await openGame();
page.on('pageerror', (e) => console.log('ERR', e.message));
page.on('console', (m) => { if (!m.text().includes('GL Driver')) console.log(m.text()); });
const net = await page.evaluate(async ([rounds, games, beta]) => {
  const { loadDefault } = await import('/src/app/weights.js'), { playGame } = await import('/src/app/selfplay.js');
  const { searchCfg } = await import('/src/game/nn-search.js'), { VF, fitValue, valueState } = await import('/src/game/nn-value.js');
  await loadDefault(true);
  valueState.net = null;
  const X = [], Y = []; let seed = 7000, net = null;
  // 強さ：ふつうの CPU 3 体と n 試合した、ニューラルの平均得点
  const strength = (n, seed0, depth) => {
    let sum = 0; for (let i = 0; i < n; i++) sum += playGame({ kind: 'eval', level: 'normal', seed: seed0 + i, depth }).scores[0];
    return Math.round(sum / n);
  };
  for (let round = 0; round < rounds; round++) {
    const t0 = performance.now(); searchCfg.beta = round === 0 ? 0 : beta;
    for (let g = 0; g < games; g++) { const { vx, vy } = playGame({ kind: 'value', level: 'normal', seed: ++seed, depth: 4 }); X.push(...vx); Y.push(...vy); }
    const n = Y.length, flat = new Float32Array(n * VF); X.forEach((f, k) => flat.set(f, k * VF));
    net = fitValue(flat, Float32Array.from(Y), { epochs: 25, log: (e, l) => { if (e % 8 === 7) console.log('round', round, 'epoch', e, 'loss', l.toFixed(3)); } });
    valueState.net = net; searchCfg.beta = beta;
    console.log('round', round, 'samples', n, `eval(beta=${beta})`, strength(24, 9000, 4), 'sec', Math.round((performance.now() - t0) / 1000));
  }
  return net.toJSON();
}, [rounds, games, beta]);
writeFileSync(out, JSON.stringify(net));
await close();
