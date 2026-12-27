// 画面なし再現テスト：DOM もブラウザもない Node で、盤面を進める部分（update / actions / match / setup）だけを動かし、
// tests/golden/replay.json（ブラウザで記録したもの）と同じ盤面になるかを確かめる。
// 画面から切り離した部分が、画面のあるゲームと完全に同じ結果を出すことの確認（学習を Web Worker で並列に回すための土台）。
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(fileURLToPath(import.meta.url), '../..');

const { settings } = await import('../src/game/settings.js');
const { AI_LEVELS, AUTO_DEFAULT, OFF_DEFAULT } = await import('../src/ai.js');
const { seedRandom } = await import('../src/game/rng.js');
const board = await import('../src/game/board.js'); // dice・creatures は盤面を作り直すたびに入れ替わるので、名前空間越しに読む
const { G } = await import('../src/app/state.js');
const { update } = await import('../src/app/update.js');
const { setupBoard } = await import('../src/app/setup.js');
const { initSession, makeSetups } = await import('../src/app/session.js');
const { SCENARIOS } = await import('./scenarios.mjs');

const golden = JSON.parse(readFileSync(join(ROOT, 'tests/golden/replay.json'), 'utf8')); // ブラウザで記録した正解（tests/replay.mjs と同じもの）
// 盤面の状態を短い指紋（ハッシュ）にして、記録と比べる
const hash = (t) => createHash('sha1').update(t).digest('hex').slice(0, 16);
// 各シナリオの前に設定を初期値へ戻すための控え
const DEFAULTS = JSON.parse(JSON.stringify(settings));

let fails = 0;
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
  // サイコロの通し番号は毎回ずれるので、最初の番号を引いてそろえる
  const base = Math.min(...[...board.dice].map((d) => d.id), Infinity);
  const id = (d) => (d ? d.id - base : -1);
  // 今の盤面を、比べるための形に（小数は4けたに丸める）
  const snap = () => {
    const r = (v) => Math.round(v * 1e4) / 1e4;
    const ds = [...board.dice].map((d) => [id(d), d.x, d.z, d.lv, d.state, d.top, r(d.h), d.chain || 0]).sort((a, b) => a[0] - b[0]);
    const cs = board.creatures.map((c) => [c.x, c.z, c.score, c.maxChain, c.cleared, id(c.held)]);
    return { t: r(G.elapsed), fill: r(G.fill), dice: ds, creatures: cs };
  };
  const marks = [], frames = sc.sec * 30;
  for (let i = 1; i <= frames; i++) { update(1 / 30); if (i % 150 === 0) marks.push(hash(JSON.stringify(snap()))); } // 5秒（150 コマ）ごとの盤面を、短い印にして残す
  const end = hash(JSON.stringify(snap()));
  const g = golden[sc.name];
  const bad = marks.findIndex((h, k) => h !== g.marks[k]); // 最初に違った所
  const ok = bad < 0 && end === g.end;
  if (!ok) fails++;
  console.log(`${ok ? 'OK' : 'NG'}  ${sc.name}${ok ? '' : `  ${bad >= 0 ? (bad + 1) * 5 : sc.sec}秒の時点で違う`}  (${((Date.now() - t0) / 1000).toFixed(1)}秒)`);
}
console.log(JSON.stringify({ test: 'headless', scenarios: SCENARIOS.length, fails }));
process.exit(fails ? 1 : 0);
