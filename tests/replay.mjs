// 再現テスト：ゲームの乱数を固定して、いろいろな設定で CPU どうしのゲームを進め、
// 5秒ごとの盤面（サイコロ・生き物・点数）が記録（tests/golden/replay.json）と同じかを確かめる。
// ルールや CPU の考え方を変えたつもりがないのに違ったら、どこかが壊れている。
//   node tests/replay.mjs           記録と比べる
//   node tests/replay.mjs --update  記録を作り直す（わざとルールや CPU を変えた時だけ。変えた理由をコミットに書く）
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { openGame, replay, ROOT } from './lib.mjs';
import { hash } from './hash.mjs';
import { SCENARIOS } from './scenarios.mjs';

// 記録の置き場
const FILE = join(ROOT, 'tests/golden/replay.json');
const UPDATE = process.argv.includes('--update'); // 記録し直すか

const golden = existsSync(FILE) ? JSON.parse(readFileSync(FILE, 'utf8')) : {}; // 記録してある正解
const out = {}; // 今回の結果（--update なら、これが新しい記録になる）
let fails = 0; // 違った場面の数
const { page, errors, close } = await openGame();
for (const sc of SCENARIOS) {
  const t0 = Date.now();
  const r = await replay(page, { seed: sc.seed, level: sc.level, settings: sc.settings, frames: sc.sec * 30, every: 150 });
  // 5秒ごとの盤面の印を、記録と順に比べる
  const marks = [];
  for (const m of r.marks) marks.push(hash(JSON.stringify(m)));
  const summary = { state: r.state, t: r.end.t, fill: r.end.fill, dice: r.end.dice.length, scores: r.end.creatures.map((c) => c[2]), chains: r.end.creatures.map((c) => c[3]) };
  out[sc.name] = { marks, end: hash(JSON.stringify(r.end)), summary };
  // 記録と比べた結果の文（msg）と、合っているか（ok）
  const g = golden[sc.name];
  let msg = '記録なし';
  let ok = true;
  if (r.aiErrors) { ok = false; msg = `CPU のエラー ${r.aiErrors} 回`; }
  else if (g && !UPDATE) {
    const i = g.marks.findIndex((h, k) => h !== marks[k]);
    // 違っていたら、最初に違った時刻と、点などのまとめを出す
    if (i >= 0 || g.end !== out[sc.name].end) {
      ok = false;
      msg = `${i >= 0 ? (i + 1) * 5 : sc.sec}秒の時点で違う  記録 ${JSON.stringify(g.summary)}  今 ${JSON.stringify(summary)}`;
    } else msg = '同じ';
  } else if (UPDATE) msg = '記録した';
  if (!ok) fails++;
  console.log(`${ok ? 'OK' : 'NG'}  ${sc.name}  点数 ${summary.scores.join(',')}  ${msg}  (${((Date.now() - t0) / 1000).toFixed(1)}秒)`);
}
// ページのエラーも失敗に数える
if (errors.length) { fails++; console.log('NG  ページのエラー', errors.slice(0, 3)); }
await close();
if (UPDATE) { writeFileSync(FILE, JSON.stringify(out, null, 1) + '\n'); console.log('記録を書きました:', FILE); }
else if (!Object.keys(golden).length) { console.log('記録がありません。node tests/replay.mjs --update で作ってください'); fails++; }
console.log(JSON.stringify({ test: 'replay', scenarios: SCENARIOS.length, fails }));
process.exit(fails ? 1 : 0);
