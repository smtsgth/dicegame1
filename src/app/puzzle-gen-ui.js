// 「自作」のお題の自動作成の操作：難しさ・問題数・条件のつまみと、作る Web Worker（puzzle-gen-worker.js）とのやりとり
import { PUZZLES } from '../data/puzzles.js';
import { planMin } from '../game/puzzle-plan-gen.js';
import { $, audio } from './core.js';
import { MAX_CUSTOM } from '../data/limits.js';
import { addCustom, clearCustom } from './puzzle-store.js';

let onChange; // 自作のお題が増えた・消えた時に呼ぶ関数（puzzle-list.js から受け取る）
// 起動の時に1度だけ呼ぶ
export function initPzGen(changed) { onChange = changed; }
let genW = null; // 作っている係（Worker）。作っていなければ null
// 自動作成の状態の文字を出す
function genStatus(t) { $('pzgenst').textContent = t; }
// 自動作成の Worker を止める
function stopGen() { if (genW) { genW.terminate(); genW = null; } syncGenUI(); }
// 自作のお題を自動作成する：専用の Worker で、選んだ難易度・数のお題を作って端末に保存する
// 裏で作り始める。1問できるたびに一覧へ足す
function startGen() {
  if (genW) return;
  const lv = 'l' + $('pzgenlv').value, count = +$('pzgencnt').value;
  if (PUZZLES.cu.length >= MAX_CUSTOM) { genStatus(`自作は ${MAX_CUSTOM} 問までです。いらないものを消してください。`); return; }
  try {
    genW = new Worker(new URL('./puzzle-gen-worker.js', import.meta.url), { type: 'module' });
  } catch (e) { genStatus('この端末では自動作成を使えません。'); return; }
  $('pzgenbtn').disabled = true; genStatus('作っています…');
  // m.puzzle は1問できた知らせ、m.done は終わりの知らせ（時間切れでも来る）
  genW.onmessage = (e) => {
    const m = e.data;
    if (m.puzzle) { addCustom(m.puzzle); onChange(); genStatus(`作っています… ${m.made} / ${count}`); }
    if (m.done) {
      stopGen();
      genStatus(m.made >= count ? `${m.made} 問できました` : m.made ? `${m.made} 問できました（時間内にここまで。もう一度つくると増えます）`
        : '時間内に作れませんでした。難しさや条件を変えてみてください。');
    }
  };
  genW.onerror = () => { stopGen(); genStatus('作れませんでした。'); };
  // 種に今の時刻を使い、毎回ちがう問題にする
  genW.postMessage({ id: 1, level: lv, count, seed: (Date.now() % 2147483646) + 1, all: false, plan: genPlan() });
}
// 自動作成に付ける条件 { m 手数, c 連鎖数, k 本数 }（0 は無効。連鎖数は1なら必ず満たすので、つまみの1を無効にする）
function genPlan() { const c = +$('pzgenc').value; return { m: +$('pzgenm').value, c: c > 1 ? c : 0, k: +$('pzgenk').value }; }
// 自動作成の設定の表示を更新する。手数が条件に足りない時は、いる手数を知らせて作れないようにする
function syncGenUI() {
  // 選んだ条件に最低いる手数 least より手数が少なければ、作れないので釦を止める
  const p = genPlan(), least = planMin(p), short = p.m > 0 && p.m < least;
  const shown = { lv: 'Lv.' + $('pzgenlv').value, cnt: $('pzgencnt').value, m: p.m ? `${p.m}手` : '無効', c: p.c ? `${p.c}チェイン` : '無効', k: p.k ? `${p.k}本` : '無効' };
  for (const [k, t] of Object.entries(shown)) $(`pzgen${k}val`).textContent = t;
  $('pzgenbtn').disabled = !!genW || short;
  if (!genW) genStatus(short ? `この条件には ${least}手以上がいります。手数を増やすか、無効にしてください。` : '');
}
for (const k of ['lv', 'cnt', 'm', 'c', 'k']) $(`pzgen${k}`).addEventListener('input', syncGenUI);
$('pzgenbtn').addEventListener('click', () => { audio.sfx('ui'); startGen(); });
$('pzgenclear').addEventListener('click', () => {
  // 消すのは自動で作ったお題だけ
  if (!PUZZLES.cu.length || !confirm('自動で作ったお題を全部消します。よろしいですか？')) return;
  stopGen(); clearCustom();
  genStatus('消しました。'); onChange();
});
