// お題解き：問題の盤面・手数・もどす・クリアの判定・お手本の進め方（盤面は puzzle-board.js、上の窓は puzzle-panel.js、一覧は puzzle-list.js、保存は puzzle-store.js）
import * as THREE from '../../vendor/three.module.min.js';
import { rand } from '../game/rng.js';
import { settings } from '../game/settings.js';
import { N, creatures, dice } from '../game/board.js';
import { startTricks } from '../game/tricks.js';
import { PZ_LEVELS, PZ_SETTINGS } from '../data/puzzle-levels.js';
import { pzGoalMet, pzSteps } from '../game/puzzle-data.js';
import { PUZZLES } from '../data/puzzles.js';
import { SPECIES } from '../creatures.js';
import { G } from './state.js';
import { $, audio, fx } from './core.js';
import { buildBoard } from './build.js';
import { act, actRaw } from './actions.js';
import { bigText, toast } from './messages.js';
import { startGameMusic } from './music.js';
import { toTitle } from './flow.js';
import { tutKey } from './key-caps.js';
import { initPzList, openPzList } from './puzzle-list.js';
import { allSinking, diceBusy, placePuzzle, pzRestore, pzSetCreature, pzSnapshot, pzVanish } from './puzzle-board.js';
import { pzUI } from './puzzle-panel.js';
import { pzMarkDone, pzNeighbor } from './puzzle-store.js';
import { blurActive, clearDice, enterSpecial, resetCam, resetClock } from './special-mode.js';

// 手数 = サイコロを動かした回数（転がす・サイコロごとジャンプ・押す）。歩く・跳ぶ・飛び降りるは数えない。
// 沈み始めたサイコロは、次にサイコロを動かす手のあいだだけ残り（チェインを繋げられる）、その手が終わると最後まで沈んで消える
// 難易度は10段階。同じ難易度の問題は同じ広さの盤面なので、問題を切り替えても盤面は作り直さない
// お題 (lv, i) を盤面に作る：設定・サイコロ・生き物の位置・状態の初期化。phase は try（解く）か、お手本の再生か
function pzSetup(lv, i, phase = 'try') {
  blurActive();
  const P = PUZZLES[lv][i];
  Object.assign(G.pz, {
    lv, i, P, phase, autoNext: 0, retryT: 0,
    moves: 0, dm: 0, cleared: 0, maxChain: 0, runs: 0, solved: false, failed: false, check: false, history: [], // 解いている途中の様子
    step: 0, wait: 1.0, demoDone: false, // お手本の再生
  });
  fx.clear(); $('popups').innerHTML = '';
  // お手本を見せるのは CPU 役、解くのは自分のキャラクター
  const who = phase === 'demo'
    ? { name: 'お手本', isAI: true, species: (settings.species + 1) % SPECIES.length, color: 0 }
    : { name: 'あなた', isAI: false, species: settings.species, color: settings.color };
  // 盤面は広さが変わるとき（最初・別の広さの難易度へ移ったとき）だけ作る。視点もそのときだけ戻す
  if (!G.pz.built || N !== P.N || !creatures.length) {
    buildBoard(P.N, 0, [who]);
    G.pz.built = true;
    resetCam();
  } else pzSetCreature(creatures[0], who);
  clearDice();
  // 始まりの場所へ戻し、点や動きを消す
  const c = creatures[0];
  [c.x, c.z] = P.s; c.facing = 2; c.anim = null; c.tricks = null; c.faint = null; c.score = 0; c.maxChain = 0; c.cleared = 0;
  c.label.visible = phase === 'demo';
  c.scripted = phase === 'demo';
  placePuzzle(P);
  // お手本の間は操作を受けない
  G.human = phase === 'try' ? c : null;
  resetClock(0); tutKey('');
  $('compass').classList.toggle('hidden', !G.human);
  G.state = 'play';
  pzUI();
}
// お題での動き：サイコロが止まってから1手を打ち、手数を数える。戻せるように前の状態も覚える
export function pzAct(c, dir, mode, dist) {
  if (diceBusy()) return false; // サイコロが止まってから次の手
  const trying = G.pz.phase === 'try', before = trying ? pzSnapshot() : null;
  if (!actRaw(c, dir, mode, dist)) return false;
  // サイコロを動かした手だけを、回数に数える
  if (c.anim?.type !== 'ride' && !diceBusy()) return true;
  G.pz.dm++;
  for (const d of [...dice]) if (d.vanish) dice.delete(d); // 次の手が始まったら、消えかけのサイコロは消し切る
  return !trying || pzCount(before);
}
// 自分で解いている時の1手を数える。もう動かせなければ、手の前の盤面 before に戻して false
function pzCount(before) {
  const { solved, moves, P, history } = G.pz;
  if (solved || moves >= P.m) {
    pzRestore(before); audio.sfx('bump', 0.6);
    toast(solved ? 'クリア済み！次の問題へ' : 'もう動かせない（もどす・やり直し）');
    return false;
  }
  history.push(before);
  G.pz.moves++;
  pzUI();
  return true;
}
const PZ_AUTO_NEXT = 3.2; // クリアしてから次の問題へ進むまでの秒数
const PZ_RETRY = 3.0; // 解けなかったとき、倒れてからやり直すまでの秒数
// お手本：一手ずつ動かして見せる
function pzDemoStep(c, dt, still) {
  if (still) pzVanish(G.pz.demoDone);
  if (G.pz.demoDone) return;
  if (c.anim || diceBusy()) return;
  G.pz.wait -= dt;
  if (G.pz.wait > 0) return;
  // 答えの文字列を1手ずつに分け、動きが止まるたびに次を打つ
  const steps = pzSteps(G.pz.P.a);
  if (G.pz.step >= steps.length) { G.pz.demoDone = true; tutKey(''); pzUI(); return; }
  const st = steps[G.pz.step++];
  tutKey(st.key);
  act(c, st.dir, st.mode, st.dist);
  G.pz.wait = st.dice ? 0.9 : 0.12;
}
// 解けた：記録して祝い、空中技を決めて、次の問題へ進む用意をする
function pzSolved() {
  G.pz.solved = true;
  pzMarkDone(G.pz.lv, G.pz.i);
  bigText('クリア！', 2.5, `${G.pz.moves}手`); audio.sfx('win', 0.8);
  fx.confetti(new THREE.Vector3(0, 2, 0), 80, 1.2);
  // 解けたら空中技：お題の難易度が上がるほど複雑に（同じ難易度でも ±1 の幅で毎回変わる）
  const lvN = PZ_LEVELS.findIndex((l) => l[0] === G.pz.lv) + 1;
  // 解けたら空中技でよろこぶ
  const tt = startTricks(creatures[0], lvN + Math.floor(rand() * 3) - 1);
  G.pz.autoNext = pzNeighbor(G.pz.lv, G.pz.i, 1) ? Math.max(PZ_AUTO_NEXT, tt + 0.6) : 0; // 技を決め終え、少し喜んでから次の問題へ自動で進む（最後の問題では進まない）
  pzUI();
}
// 待ち時間 G.pz[key] を dt 進める。ちょうど終わった時だけ true
function pzTimer(key, dt) {
  if (!(G.pz[key] > 0)) return false;
  G.pz[key] -= dt;
  if (G.pz[key] > 0) return false;
  G.pz[key] = 0; return true;
}
// 解けなかった：仰向けに倒れて魂が抜け、少ししたら自動でやり直す
function pzFail(c) {
  G.pz.failed = true; c.tricks = null; c.faint = { t: 0 }; G.pz.retryT = PZ_RETRY;
  audio.sfx('over'); pzUI();
}
// 動きが止まった後の判定：達成したか、条件を満たす前に全部消えたか。まだ続くなら、窓の「いま」の数だけ出し直す
function pzJudge(c) {
  G.pz.check = false;
  // 全部沈み始めたか。生き物とサイコロが止まってから、合否を決める
  const all = allSinking();
  if (pzGoalMet(G.pz.P, { all, sunk: G.pz.cleared, maxChain: G.pz.maxChain, runs: G.pz.runs })) pzSolved();
  else if (all || G.pz.moves >= G.pz.P.m) pzFail(c);
  else pzUI();
}
// 毎フレーム：お手本を進める（demo）／手が止まるたびに判定し、解けたら次のお題へ、解けなければ倒れて少ししてからやり直す
export function pzUpdate(dt) {
  const c = creatures[0], still = !diceBusy() && !c.anim;
  if (G.pz.phase === 'demo') { pzDemoStep(c, dt, still); return; }
  if (G.pz.solved && pzTimer('autoNext', dt)) { pzGo(1); return; }
  if (still && !G.pz.solved && !G.pz.failed && (G.pz.check || G.pz.moves >= G.pz.P.m)) pzJudge(c);
  if (still) pzVanish(G.pz.solved);
  if (c.faint) c.faint.t += dt;
  if (G.pz.failed && pzTimer('retryT', dt)) pzSetup(G.pz.lv, G.pz.i, 'try');
}
// 前（dir<0）・次（dir>0）のお題へ進む。端なら一覧を開く
function pzGo(dir) {
  audio.sfx('ui');
  const n = pzNeighbor(G.pz.lv, G.pz.i, dir);
  if (n) pzSetup(n[0], n[1], 'try'); else if (dir > 0) openPzList(G.pz.lv);
}
// 1手戻す（動いている最中は戻せない）
export function pzUndo() {
  if (!G.pz || G.pz.phase !== 'try' || !G.pz.history.length || diceBusy() || creatures[0].anim) return;
  pzRestore(G.pz.history.pop()); G.pz.failed = false; G.pz.autoNext = 0; G.pz.retryT = 0; creatures[0].faint = null; audio.sfx('ui'); pzUI();
}
// お題 (lv, i) を始める（初めてなら遊ぶ前の設定を預かり、専用の設定にする）
export function startPuzzle(lv, i) {
  $('pzlist').classList.add('hidden');
  if (!G.pz) { enterSpecial('pz', PZ_SETTINGS, 'pzpanel'); startGameMusic(); }
  pzSetup(lv, i, 'try');
}
$('pzundo').addEventListener('click', pzUndo);
$('pzretry').addEventListener('click', () => { audio.sfx('ui'); pzSetup(G.pz.lv, G.pz.i, 'try'); });
$('pzans').addEventListener('click', () => { audio.sfx('ui'); pzSetup(G.pz.lv, G.pz.i, 'demo'); });
$('pznext').addEventListener('click', () => pzGo(1));
$('pzprev').addEventListener('click', () => pzGo(-1));
$('pzmenu').addEventListener('click', () => openPzList(G.pz.lv));
$('pzquit').addEventListener('click', () => { audio.sfx('ui'); toTitle(); });
initPzList(startPuzzle); // 一覧で問題を選んだら始める
