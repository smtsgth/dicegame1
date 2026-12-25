// ニューラルCPUの測定・調整の道具（scripts/nn-*.mjs）が動くかを、ごく少ない試合数で確かめる
// （強さは測らない。ゲーム側を直して道具が壊れた時に気づくためのもの）
import { spawnSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { ROOT } from './lib.mjs';

let ok = 0, ng = 0;
const check = (name, cond, info = '') => { if (cond) ok++; else ng++; console.log(`${cond ? 'OK' : 'NG'}  ${name}${info ? `  (${info})` : ''}`); };
const run = (...args) => {
  const r = spawnSync(process.execPath, args, { cwd: ROOT, encoding: 'utf8', timeout: 240000 });
  return { code: r.status, out: r.stdout || '', err: (r.stderr || '').trim().split('\n').slice(-3).join(' / ') };
};

// 強さの測定：同じ種なら同じ結果になる（nnLevel の無指定は level と同じ）
const e = run('scripts/nn-eval.mjs', '--games', '4', '--workers', '2', '--cfg', '{}', '--cfg', '{"nnLevel":"normal"}', '--cfg', '{"depth":1,"w":{"chain":3}}', '--cfg', '{"mix":true}');
check('強さの測定が最後まで動く', e.code === 0 && /^3: /m.test(e.out), e.code === 0 ? '' : e.err);
check('同じ条件なら、同じ種の試合は同じ結果（差 +0 ±0）', /^2: .*差 \+0 ±0/m.test(e.out), (e.out.match(/^2: .*$/m) || [''])[0]);
// 併用（mix）：先読みで決まらない時の動き方だけが変わる（先読みなしの試合では、何も変わらない）
const m = run('scripts/nn-eval.mjs', '--games', '4', '--workers', '2', '--cfg', '{"depth":0}', '--cfg', '{"depth":0,"mix":true}');
check('併用は、先読みありの時だけ動きを変える', /^4: .*差 /m.test(e.out) && !/^4: .*差 \+0 ±0/m.test(e.out) && /^2: .*差 \+0 ±0/m.test(m.out), `${(e.out.match(/^4: .*$/m) || [e.err])[0]} / ${(m.out.match(/^2: .*$/m) || [m.err])[0]}`);
const bad = run('scripts/nn-eval.mjs', '--cfg', '{"widht":8}');
check('知らない設定の項目は、試合の前に止める', bad.code !== 0, `終了コード ${bad.code}`);
// 係数の調整：2 世代と検証まで通る
const t = run('scripts/nn-tune.mjs', '--gens', '2', '--pop', '4', '--elite', '2', '--games', '2', '--validate', '4', '--workers', '2', '--out', join(tmpdir(), `nn-tune-test-${process.pid}.json`));
check('係数の調整が最後まで動き、DEFAULT_W の行を出す', t.code === 0 && t.out.includes('export const DEFAULT_W = {'), t.code === 0 ? '' : t.err);
// 思考時間の測定
const k = run('scripts/nn-think.mjs', '--games', '1', '--cfg', '1:8');
check('思考時間の測定が最後まで動く', k.code === 0 && /^1:8 +\d+ +[\d.]+/m.test(k.out), k.code === 0 ? '' : k.err);

console.log(`${ok}/${ok + ng} 件 OK`);
process.exit(ng ? 1 : 0);
