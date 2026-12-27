// 速さの計測：ゲームの乱数を固定して同じ展開を進め、1フレームあたりの「ゲームを進める時間（CPU の思考を含む）」
// 「CPU が1回考える時間」「描く時間」を測る。直す前と後で比べる用（合否は出さない）
//   node tests/bench.mjs          測って、前に保存した結果（tests/golden/bench.json）と比べる
//   node tests/bench.mjs --save   測った結果を保存する
// 注意：テストのブラウザは GPU を使わない（ソフトウェアで描く）ので、描く時間は実際の画面よりずっと遅い。前後の比較だけに使う
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { openGame, ROOT } from './lib.mjs';

const FILE = join(ROOT, 'tests/golden/bench.json'); // 前に測った記録
const SAVE = process.argv.includes('--save'); // 今回の結果を記録に残すか
const REPEAT = 3; // 3回測って一番速いもの（ほかの処理によるぶれを減らす）

// 測る場面：人数・盤の広さ・CPU の強さ
const CASES = [
  { name: 'ふつう・6人・20マス', seed: 11, level: 'normal', sec: 40, settings: { players: 6, control: 'watch', size: 20, dens: 40, time: 0 } },
  { name: 'おに・6人・24マス', seed: 12, level: 'oni', sec: 40, settings: { players: 6, control: 'watch', size: 24, dens: 40, time: 0 } },
  { name: 'おに・6人・50マス', seed: 13, level: 'oni', sec: 30, settings: { players: 6, control: 'watch', size: 50, dens: 40, time: 0, endFill: 100 } },
  { name: 'ふつう・4人・100マス', seed: 14, level: 'normal', sec: 20, settings: { players: 4, control: 'watch', size: 100, dens: 40, time: 0, endFill: 100 } },
];

const { page, errors, close } = await openGame();
const out = {}; // 場面の名前 → 測った値
for (const c of CASES) {
  // 同じ場面を REPEAT 回測って、いちばん速かった回を使う（ほかの仕事の影響を除く）
  let best = null;
  for (let k = 0; k < REPEAT; k++) {
    const r = await page.evaluate(({ c }) => {
      // 設定を初期値に戻してから、場面の設定を当てる
      const g = window.__game;
      for (const key of Object.keys(g.settings)) if (!(key in window.__defaults)) delete g.settings[key];
      Object.assign(g.settings, JSON.parse(JSON.stringify(window.__defaults)));
      const el = document.getElementById('ailevel'); el.value = c.level; el.dispatchEvent(new Event('change'));
      Object.assign(g.settings, { countdown: 0, ...c.settings });
      g.seed(c.seed); g.startGame(); g.setState('play');
      // CPU の思考・進める計算・描く時間を分けて測る
      const n0 = g.psStats.think, m0 = g.psStats.ms;
      let upd = 0, draw = 0, drawN = 0;
      const frames = c.sec * 30;
      for (let i = 0; i < frames; i++) {
        let t = performance.now(); g.step(1 / 30); upd += performance.now() - t;
        if (i % 10 === 0) { t = performance.now(); g.draw(1 / 30); draw += performance.now() - t; drawN++; } // 描くのは10フレームに1回だけ測る（遅いので）
      }
      const thinks = g.psStats.think - n0;
      return { updateMs: upd / frames, thinkMs: thinks ? (g.psStats.ms - m0) / thinks : 0, thinksPerSec: thinks / c.sec, drawMs: draw / drawN, dice: g.dice().size };
    }, { c });
    // 進める時間が最も短い回を残す。描く時間は、それとは別に最も短い値
    if (!best || r.updateMs < best.updateMs) best = { ...r, drawMs: best ? Math.min(best.drawMs, r.drawMs) : r.drawMs };
    else best.drawMs = Math.min(best.drawMs, r.drawMs);
  }
  out[c.name] = Object.fromEntries(Object.entries(best).map(([k, v]) => [k, +v.toFixed(3)]));
}
await close();

// 前に --save で残した値（無ければ比べない）
const base = existsSync(FILE) ? JSON.parse(readFileSync(FILE, 'utf8')).results : null;
// 計測値 v を、前の記録 b との割合つきで表示する
const fmt = (v, b) => (b ? `${v.toFixed(2)}（${b.toFixed(2)} の ${Math.round((v / b) * 100)}%）` : v.toFixed(2));
console.log('| 場面 | ゲームを進める ms/フレーム | CPU 1回の思考 ms | 描く ms/フレーム | サイコロの数 |');
console.log('|---|---|---|---|---|');
for (const [name, r] of Object.entries(out)) {
  // 記録と比べた割合
  const b = base && base[name];
  console.log(`| ${name} | ${fmt(r.updateMs, b?.updateMs)} | ${fmt(r.thinkMs, b?.thinkMs)} | ${fmt(r.drawMs, b?.drawMs)} | ${r.dice} |`);
}
if (base) console.log('（かっこの中は保存した結果。100% より小さいほど速くなった）');
if (errors.length) console.log('ページのエラー', errors.slice(0, 3));
if (SAVE) { writeFileSync(FILE, JSON.stringify({ note: 'node tests/bench.mjs --save で保存。測った環境によって値は変わるので、同じ環境での前後の比較に使う', results: out }, null, 1) + '\n'); console.log('保存しました:', FILE); }
