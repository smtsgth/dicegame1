// テストをまとめて流す：npm test（または node tests/run.mjs）
//   ゲーム全体（ブラウザ）：画面の流れ・再現・お題
//   PureScript の部分：CPU の思考（記録した答えと同じか）・お題のシミュレーター・設定データ
//     （purs/output が無い時は飛ばす。cd purs && npm install && npm run build で作る）
import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { ROOT } from './lib.mjs';

// [見出し, ファイル, 引数…]
const RUNS = [
  ['読み込みが輪になっていないか（Node だけで動く）', 'tests/imports.mjs'],
  ['アプリケーションの名前と、保存の名前の引っ越し（Node だけで動く）', 'tests/names.mjs'],
  ['設定画面のシグナルの決まり（Node だけで動く）', 'tests/signal.mjs'],
  ['画面の流れ', 'tests/smoke.mjs'],
  ['得点の成績の決まり（Node だけで動く）', 'tests/records.mjs'],
  ['復元保存の合わせ方（Node だけで動く）', 'tests/transfer.mjs'],
  ['同期（Gist との送受信。Node だけで動く）', 'tests/gist.mjs'],
  ['設定の範囲と画面のつまみ（Node だけで動く）', 'tests/limits.mjs'],
  ['保存値・復元・共有リンク・同期の通し（画面の操作）', 'tests/browser-data.mjs'],
  ['外から来る値の決まり（Node だけで動く）', 'tests/sanitize.mjs'],
  ['再現（乱数を固定した CPU どうしのゲーム）', 'tests/replay.mjs'],
  ['画面なし再現（Node だけで、ブラウザと同じ盤面になる）', 'tests/headless.mjs'],
  ['お題（答えどおりに解ける）', 'tests/puzzles.mjs'],
  ['重みのファイル（safetensors）の書き出し・読み込み', 'tests/weights-io.mjs'],
  ['お題の自動作成（Node だけで作れて、同じ種なら同じ問題）', 'tests/puzzlegen.mjs'],
  ['ニューラルCPUの測定・調整の道具（Node だけで動く）', 'tests/nn-tools.mjs'],
  ['学習の対戦相手の数・CPU・重み（Node だけで動く）', 'tests/foes.mjs'],
  ['ニューラルCPUの先読み用シミュレーターの決まり（Node だけで動く）', 'tests/nn-sim.mjs'],
  ['ニューラルCPUの先読みと、本物のゲームの動きが同じか', 'scripts/sim-diff.mjs', '20'],
];
const hasPurs = existsSync(join(ROOT, 'purs/output/AI/index.js')); // PureScript のテストは、ビルドしたもの（purs/output）がある時だけ
// PureScript の答えを、記録や JavaScript の実装と比べるもの
if (hasPurs) {
  RUNS.push(['そろい判定・連鎖・得点のルール（PureScript）', 'purs/test/check-rules.mjs']);
  RUNS.push(['行動のルール（PureScript）', 'purs/test/check-act.mjs']);
  RUNS.push(['ゲームの進行（PureScript）', 'purs/test/check-progress.mjs']);
  RUNS.push(['CPU の思考（PureScript）', 'purs/test/check-ai.mjs']);
  RUNS.push(['空中技・設定の移行（PureScript）', 'purs/test/check-tricks-settings.mjs']);
  RUNS.push(['お題のシミュレーター（PureScript）', 'purs/test/compare.mjs', '3000']);
  RUNS.push(['CPU の設定データ（PureScript）', 'purs/test/compare-aiconfig.mjs']);
}
const rows = []; // 結果の表の行
let ng = 0; // 失敗した数
for (const [name, file, ...args] of RUNS) {
  const t0 = Date.now();
  // 1つずつ別の Node で動かす（前のテストの状態を持ち越さない）
  const r = spawnSync(process.execPath, [join(ROOT, file), ...args], { cwd: ROOT, encoding: 'utf8' });
  const ok = r.status === 0;
  if (!ok) { ng++; console.log(`---- ${name} ----\n${(r.stdout || '').split('\n').filter((l) => l.startsWith('NG')).slice(0, 10).join('\n')}\n${r.stderr || ''}`); }
  // 最後の行が、そのテストのまとめ
  const last = (r.stdout || '').trim().split('\n').pop();
  rows.push(`| ${name} | ${ok ? 'OK' : 'NG'} | ${last.length < 160 ? last : last.slice(0, 157) + '…'} | ${((Date.now() - t0) / 1000).toFixed(1)}秒 |`);
}
console.log('| テスト | 結果 | まとめ | 時間 |\n|---|---|---|---|\n' + rows.join('\n'));
if (!hasPurs) console.log('（PureScript のテストは飛ばした：cd purs && npm install && npm run build でビルドすると流れる）');
process.exit(ng ? 1 : 0);
