// 画面なし再現テスト：DOM もブラウザもない Node で、盤面を進める部分（update / actions / match / setup）だけを動かし、
// tests/golden/replay.json（ブラウザで記録したもの）と同じ盤面になるかを確かめる。
// 画面から切り離した部分が、画面のあるゲームと完全に同じ結果を出すことの確認（学習を Web Worker で並列に回すための土台）。
import { readFileSync } from 'node:fs';
import { boardSnap } from './snapshot.mjs';
import { hash } from './hash.mjs';

// ゲームの部分を読む。どれか1つでも画面（document など）に触れると、ここで失敗する
const { settings } = await import('../src/game/settings.js');
const { AI_LEVELS, AUTO_DEFAULT, OFF_DEFAULT } = await import('../src/ai.js');
const { seedRandom } = await import('../src/game/rng.js');
const board = await import('../src/game/board.js'); // dice・creatures は盤面を作り直すたびに入れ替わるので、名前空間越しに読む
const { G } = await import('../src/app/state.js');
const { update } = await import('../src/app/update.js');
const { setupBoard } = await import('../src/app/setup.js');
const { initSession, makeSetups } = await import('../src/app/session.js');
const { SCENARIOS } = await import('./scenarios.mjs');

const golden = JSON.parse(readFileSync(new URL('./golden/replay.json', import.meta.url), 'utf8')); // ブラウザで記録した正解（tests/replay.mjs と同じもの）
// 各シナリオの前に設定を初期値へ戻すための控え
const DEFAULTS = JSON.parse(JSON.stringify(settings));

let fails = 0; // 違った場面の数
for (const sc of SCENARIOS) {
  const t0 = Date.now();
  for (const k of Object.keys(settings)) if (!(k in DEFAULTS)) delete settings[k];
  Object.assign(settings, JSON.parse(JSON.stringify(DEFAULTS)));
  if (sc.level) settings.aiSlots = settings.aiSlots.map((o) => ({ preset: sc.level, ...AI_LEVELS[sc.level], auto: [...AUTO_DEFAULT], off: [...OFF_DEFAULT], species: o.species ?? -1, color: o.color ?? -1 })); // 画面の「CPUの強さ」を選んだ時と同じ
  // 正解を記録したときと同じ順で、設定・種・盤・試合を用意する
  Object.assign(settings, { countdown: 0, ...sc.settings });
  seedRandom(sc.seed);
  setupBoard(settings.size, settings.dens / 100, makeSetups());
  initSession(); G.state = 'play';
  const snap = boardSnap({ dice: () => board.dice, creatures: () => board.creatures, elapsed: () => G.elapsed, fill: () => G.fill });
  const marks = [], frames = sc.sec * 30;
  for (let i = 1; i <= frames; i++) { update(1 / 30); if (i % 150 === 0) marks.push(hash(JSON.stringify(snap()))); } // 5秒（150 コマ）ごとの盤面を、短い印にして残す
  const end = hash(JSON.stringify(snap()));
  // 正解と比べて、違えば最初に違った時刻を出す
  const g = golden[sc.name];
  const bad = marks.findIndex((h, k) => h !== g.marks[k]); // 最初に違った所
  const ok = bad < 0 && end === g.end;
  if (!ok) fails++;
  console.log(`${ok ? 'OK' : 'NG'}  ${sc.name}${ok ? '' : `  ${bad >= 0 ? (bad + 1) * 5 : sc.sec}秒の時点で違う`}  (${((Date.now() - t0) / 1000).toFixed(1)}秒)`);
}
console.log(JSON.stringify({ test: 'headless', scenarios: SCENARIOS.length, fails }));
process.exit(fails ? 1 : 0);
