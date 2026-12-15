// 再現テスト：ゲームの乱数を固定して、いろいろな設定で CPU どうしのゲームを進め、
// 5秒ごとの盤面（サイコロ・生き物・点数）が記録（tests/golden/replay.json）と同じかを確かめる。
// ルールや CPU の考え方を変えたつもりがないのに違ったら、どこかが壊れている。
//   node tests/replay.mjs           記録と比べる
//   node tests/replay.mjs --update  記録を作り直す（わざとルールや CPU を変えた時だけ。変えた理由をコミットに書く）
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { openGame, replay, hash, ROOT } from './lib.mjs';

const FILE = join(ROOT, 'tests/golden/replay.json');
const UPDATE = process.argv.includes('--update');

// 試す設定（よく変える所をひと通り）
export const SCENARIOS = [
  { name: 'よわい・4人・16マス', seed: 101, level: 'easy', sec: 40, settings: { players: 4, control: 'watch', size: 16, dens: 30, time: 0, endFill: 100 } },
  { name: 'ふつう・6人・20マス', seed: 202, level: 'normal', sec: 60, settings: { players: 6, control: 'watch', size: 20, dens: 40, time: 0, endFill: 100 } },
  { name: 'つよい・3人・12マス・高く積む・埋まって終わる', seed: 303, level: 'hard', sec: 60, settings: { players: 3, control: 'watch', size: 12, dens: 50, time: 0, endFill: 100, maxStack: 5, throwMax: 4, climb: 2, jump1H: 3 } },
  { name: 'おに・6人・24マス', seed: 404, level: 'oni', sec: 45, settings: { players: 6, control: 'watch', size: 24, dens: 35, time: 0, endFill: 100 } },
  { name: 'つよい・湧き上がり速い・連鎖倍率・1の目すべて', seed: 505, level: 'hard', sec: 45, settings: { players: 4, control: 'watch', size: 14, dens: 45, time: 0, endFill: 100, spawn: 500, riseTime: 0.5, sinkTime: 0.5, chainRate: 2, oneRange: 'all', pushMax: 3 } },
  { name: 'ふつう・自分あり（動かない）・時間切れ', seed: 606, level: 'normal', sec: 35, settings: { players: 4, control: 'human', size: 14, dens: 30, time: 30, endFill: 100 } },
  { name: 'よわい・2人・広い盤面・湧き上がり多め', seed: 707, level: 'easy', sec: 40, settings: { players: 2, control: 'watch', size: 30, dens: 75, time: 0, endFill: 80, spawn: 100 } },
];

const golden = existsSync(FILE) ? JSON.parse(readFileSync(FILE, 'utf8')) : {};
const out = {};
let fails = 0;
const { page, errors, close } = await openGame();
for (const sc of SCENARIOS) {
  const t0 = Date.now();
  const r = await replay(page, { seed: sc.seed, level: sc.level, settings: sc.settings, frames: sc.sec * 30, every: 150 });
  const marks = [];
  for (const m of r.marks) marks.push(await hash(JSON.stringify(m)));
  const summary = { state: r.state, t: r.end.t, fill: r.end.fill, dice: r.end.dice.length, scores: r.end.creatures.map((c) => c[2]), chains: r.end.creatures.map((c) => c[3]) };
  out[sc.name] = { marks, end: await hash(JSON.stringify(r.end)), summary };
  const g = golden[sc.name];
  let msg = '記録なし';
  let ok = true;
  if (r.aiErrors) { ok = false; msg = `CPU のエラー ${r.aiErrors} 回`; }
  else if (g && !UPDATE) {
    const i = g.marks.findIndex((h, k) => h !== marks[k]);
    if (i >= 0 || g.end !== out[sc.name].end) {
      ok = false;
      msg = `${i >= 0 ? (i + 1) * 5 : sc.sec}秒の時点で違う  記録 ${JSON.stringify(g.summary)}  今 ${JSON.stringify(summary)}`;
    } else msg = '同じ';
  } else if (UPDATE) msg = '記録した';
  if (!ok) fails++;
  console.log(`${ok ? 'OK' : 'NG'}  ${sc.name}  点数 ${summary.scores.join(',')}  ${msg}  (${((Date.now() - t0) / 1000).toFixed(1)}秒)`);
}
if (errors.length) { fails++; console.log('NG  ページのエラー', errors.slice(0, 3)); }
await close();
if (UPDATE) { writeFileSync(FILE, JSON.stringify(out, null, 1) + '\n'); console.log('記録を書きました:', FILE); }
else if (!Object.keys(golden).length) { console.log('記録がありません。node tests/replay.mjs --update で作ってください'); fails++; }
console.log(JSON.stringify({ test: 'replay', scenarios: SCENARIOS.length, fails }));
process.exit(fails ? 1 : 0);
