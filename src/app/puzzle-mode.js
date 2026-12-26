// お題解き：問題の盤面・手数・もどす・クリアの判定・お手本（一覧と自動作成は puzzle-list.js、保存は puzzle-store.js）
import * as THREE from '../../vendor/three.module.min.js';
import { JUMP_TIME, ROLL_TIME, WALK_TIME } from '../game/constants.js';
import { rand } from '../game/rng.js';
import { settings } from '../game/settings.js';
import { ALL_QUATS, faceToward, topValue } from '../game/orient.js';
import { N, createDie, creatures, dice, liftDie, resetBoard } from '../game/board.js';
import { startTricks } from '../game/tricks.js';
import { makeLabel } from '../gfx/label.js';
import { PZ_LEVELS, PZ_SETTINGS } from '../data/puzzle-levels.js';
import { pzConds, pzGoalText, pzSteps } from '../game/puzzle-data.js';
import { PUZZLES } from '../data/puzzles.js';
import { SPECIES, buildCreature } from '../creatures.js';
import { G } from './state.js';
import { $, audio, fx, scene } from './core.js';
import { listHtml } from './html.js';
import { buildBoard } from './build.js';
import { act, actRaw } from './actions.js';
import { bigText, toast } from './messages.js';
import { startGameMusic } from './music.js';
import { toTitle } from './flow.js';
import { tutKey } from './key-caps.js';
import { initPzList, openPzList } from './puzzle-list.js';
import { pzIsDone, pzMarkDone } from './puzzle-store.js';
import { blurActive, clearDice, enterSpecial, resetCam, resetClock } from './special-mode.js';

// 手数 = サイコロを動かした回数（転がす・サイコロごとジャンプ・押す）。歩く・跳ぶ・飛び降りるは数えない。
// 沈み始めたサイコロは、次にサイコロを動かす手のあいだだけ残り（チェインを繋げられる）、その手が終わると最後まで沈んで消える
// 難易度は10段階。同じ難易度の問題は同じ広さの盤面なので、問題を切り替えても盤面は作り直さない
// 盤面のサイコロが全部沈んだか
const allSinking = () => { for (const d of dice) if (d.state !== 'sinking') return false; return true; };
// お題の目標（全部消す・Nチェイン・N個以上）と、付いていれば条件（連鎖数・本数）を達成したか
function pzGoalMet(P) {
  if (pzConds(P, G.pz).some((c) => c.now < c.need)) return false;
  if (P.g === 'all') return allSinking();
  if (P.g.startsWith('chain')) return G.pz.maxChain >= Number(P.g.slice(5));
  return G.pz.cleared >= Number(P.g.slice(5));
}
// 1手前に戻せるように、盤面（生き物・サイコロ・得点）の状態を丸ごと写し取る
function pzSnapshot() {
  const c = creatures[0];
  return { cx: c.x, cz: c.z, facing: c.facing, score: c.score, maxChain: c.maxChain, cleared: c.cleared, moves: G.pz.moves, dm: G.pz.dm, pc: G.pz.cleared, pm: G.pz.maxChain, pr: G.pz.runs,
    dice: [...dice].filter((d) => !d.vanish).map((d) => ({ x: d.x, z: d.z, lv: d.lv, q: d.q.clone(), state: d.state, chain: d.chain, h: d.h, owner: d.owner, sinkAt: d.sinkAt })) };
}
// 写し取った状態に盤面を戻す（元に戻す・やり直し）
function pzRestore(sn) {
  resetBoard();
  for (const s of [...sn.dice].sort((a, b) => a.lv - b.lv)) {
    const d = createDie(s.x, s.z, s.h, s.state);
    d.q.copy(s.q); d.top = topValue(d.q); d.chain = s.chain; d.owner = s.owner; d.sinkAt = s.sinkAt;
  }
  const c = creatures[0];
  c.x = sn.cx; c.z = sn.cz; c.facing = sn.facing; c.anim = null; c.score = sn.score; c.maxChain = sn.maxChain; c.cleared = sn.cleared;
  G.pz.moves = sn.moves; G.pz.dm = sn.dm; G.pz.cleared = sn.pc; G.pz.maxChain = sn.pm; G.pz.runs = sn.pr; G.pz.check = true; G.pz.solved = false;
}
// お手本と自分を入れ替える（盤面は作り直さず、見た目と名前だけ替える）
function pzSetCreature(c, who) {
  if (c.name !== who.name || c.species !== who.species || c.color !== who.color) {
    scene.remove(c.mesh); scene.remove(c.label);
    c.mesh = buildCreature(who.species, who.color); scene.add(c.mesh);
    c.label = makeLabel(who.name, c.slotColor); scene.add(c.label);
    const sp = SPECIES[who.species];
    Object.assign(c, { name: who.name, isAI: who.isAI, species: who.species, color: who.color,
      rollT: ROLL_TIME * sp.roll, walkT: WALK_TIME * sp.walk, jumpT: JUMP_TIME * sp.jump });
  }
  c.isAI = who.isAI;
}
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
  const c = creatures[0];
  [c.x, c.z] = P.s; c.facing = 2; c.anim = null; c.tricks = null; c.faint = null; c.score = 0; c.maxChain = 0; c.cleared = 0;
  c.label.visible = phase === 'demo';
  c.scripted = phase === 'demo';
  for (const t of P.d.split(' ')) {
    const d = createDie(Number(t[0]), Number(t[1]));
    d.q.copy(ALL_QUATS.find((q) => topValue(q) === Number(t[2]) && faceToward(q, 0, -1) === Number(t[3])));
    d.top = topValue(d.q);
  }
  G.human = phase === 'try' ? c : null;
  resetClock(0); tutKey('');
  $('compass').classList.toggle('hidden', !G.human);
  G.state = 'play';
  pzUI();
}
// どれかのサイコロが動いている最中か（動き終わるまで次の手を受け付けない）
export const diceBusy = () => { for (const d of dice) if (d.anim) return true; return false; };
// サイコロの動きが止まったら：その手より前から沈んでいたサイコロ（クリア後・お手本の終わりは全部）を盤面から外し、最後まで沈めて消す
export function pzVanish(all) {
  for (const d of dice) if (d.state === 'sinking' && !d.vanish && (all || d.sinkAt < G.pz.dm)) { d.vanish = true; liftDie(d); }
}
// 消えかけのサイコロの見た目の高さ（生き物が上に乗っていたら一緒に沈む）
export function ghostY(x, z) {
  if (G.pz) for (const d of dice) if (d.vanish && d.x === x && d.z === z) return Math.max(0, d.h);
  return 0;
}
// お題での動き：サイコロが止まってから1手を打ち、手数を数える。戻せるように前の状態も覚える
export function pzAct(c, dir, mode, dist) {
  if (diceBusy()) return false; // サイコロが止まってから次の手
  const before = G.pz.phase === 'try' ? pzSnapshot() : null;
  const ok = actRaw(c, dir, mode, dist);
  if (!ok) return false;
  const moved = (c.anim && c.anim.type === 'ride') || diceBusy();
  if (!moved) return true;
  G.pz.dm++;
  for (const d of [...dice]) if (d.vanish) dice.delete(d); // 次の手が始まったら、消えかけのサイコロは消し切る
  if (G.pz.phase === 'try') {
    if (G.pz.solved || G.pz.moves >= G.pz.P.m) {
      // もう動かせない：元に戻す
      pzRestore(before); audio.sfx('bump', 0.6);
      toast(G.pz.solved ? 'クリア済み！次の問題へ' : 'もう動かせない（もどす・やり直し）');
      return false;
    }
    G.pz.history.push(before);
    G.pz.moves++;
    pzUI();
  }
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
  const tt = startTricks(creatures[0], lvN + Math.floor(rand() * 3) - 1);
  G.pz.autoNext = pzNeighbor(1) ? Math.max(PZ_AUTO_NEXT, tt + 0.6) : 0; // 技を決め終え、少し喜んでから次の問題へ自動で進む（最後の問題では進まない）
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
// 毎フレーム：お手本の再生（demo）／目標の達成の判定／手数の上限で解けなければ、倒れて魂が抜け、少ししてから自動でやり直す／解けたら次のお題へ自動で進む
export function pzUpdate(dt) {
  const c = creatures[0], idle = () => !diceBusy() && !c.anim, still = idle();
  if (G.pz.solved && G.pz.phase === 'try' && pzTimer('autoNext', dt)) { pzGo(1); return; }
  if (G.pz.phase === 'demo') { pzDemoStep(c, dt, still); return; }
  if (G.pz.check && still) {
    G.pz.check = false;
    if (!G.pz.solved && pzGoalMet(G.pz.P)) pzSolved();
    else if (!G.pz.solved && !G.pz.failed && allSinking()) { pzFail(c); return; } // 条件を満たす前に全部消えた
    else pzUI(); // 条件の「いま」の数を出し直す
  }
  if (still) pzVanish(G.pz.solved);
  if (!G.pz.solved && !G.pz.failed && G.pz.moves >= G.pz.P.m && idle() && !G.pz.check) pzFail(c);
  if (c.faint) c.faint.t += dt;
  if (G.pz.failed && pzTimer('retryT', dt)) pzSetup(G.pz.lv, G.pz.i, 'try');
}
const label = (id) => $(id).querySelector('span'); // 釦の文字の所（隣にキーの絵がある）
// 窓の下に出す一言：お手本・達成・失敗・ふだんの説明
function pzMessage() {
  const pz = G.pz;
  if (pz.phase === 'demo') return pz.demoDone ? 'これで達成！自分でもやってみよう' : '';
  if (pz.solved) return `クリア！（${pz.moves}手）${pz.autoNext > 0 ? '　まもなく次の問題へ…' : ''}`;
  if (pz.failed) return `${pz.moves < pz.P.m ? '条件を満たす前に全部消えた' : '回数を使い切った'}……${pz.retryT > 0 ? 'まもなくやり直し（「1手もどす」で続きから）' : '「1手もどす」か「やり直す」で'}`;
  return '';
}
const RULES = listHtml(['<b>回数に入る</b>　転がす・押す・サイコロごと跳ぶ', '<b>回数に入らない</b>　歩く・跳ぶ・飛び降りる', '沈んだサイコロは、次にサイコロを動かすと消える']);
// 付いている条件と、いまの数
const condHtml = (P) => pzConds(P, G.pz).map((c) => `<li${c.now >= c.need ? ' class="ok"' : ''}>${c.text}（いま ${c.now}${c.unit}）</li>`).join('');
// お題の名前・目標・手数・手順の表示を更新する
function pzUI() {
  const P = G.pz.P, [, name, sub] = PZ_LEVELS.find((l) => l[0] === G.pz.lv);
  $('pzname').textContent = `${name} ${sub} No.${G.pz.i + 1}\u00a0/\u00a0${PUZZLES[G.pz.lv].length}${pzIsDone(G.pz.lv, G.pz.i) ? ' ✔' : ''}`;
  $('pzgoal').textContent = pzGoalText(P);
  $('pzcond').innerHTML = condHtml(P);
  $('pzmoves').innerHTML = G.pz.phase === 'demo' ? `👀 お手本（答え）を見せています` :
    `サイコロを動かせる回数　残り <b class="${P.m - G.pz.moves <= 0 ? 'zero' : ''}">${Math.max(0, P.m - G.pz.moves)}</b> / ${P.m} 回`;
  const msg = pzMessage();
  if (msg || G.pz.phase === 'demo') $('pzmsg').textContent = msg; else $('pzmsg').innerHTML = RULES;
  $('pzmsg').className = G.pz.solved ? 'ok' : G.pz.failed ? 'ng' : '';
  $('pzundo').hidden = G.pz.phase !== 'try';
  $('pzundo').disabled = !G.pz.history.length;
  label('pzretry').textContent = G.pz.phase === 'try' ? 'やり直す' : '自分でやる';
  $('pzretry').classList.toggle('glow', G.pz.phase === 'demo' && G.pz.demoDone || G.pz.failed);
  label('pzans').textContent = G.pz.phase === 'demo' ? 'もう一度見る' : '答えを見る';
  // 前後の問題（段階の端では隣の段階へ。最初・最後の問題では押せない／一覧へ）
  const nx = pzNeighbor(1), pv = pzNeighbor(-1);
  label('pznext').textContent = !nx ? '一覧へ' : nx[0] !== G.pz.lv ? '次の段階へ ▶' : '次の問題 ▶';
  $('pznext').classList.toggle('glow', G.pz.solved);
  $('pzprev').disabled = !pv;
}
// 前後の問題：[段階, 番号]（無ければ null）
function pzNeighbor(dir) {
  let li = PZ_LEVELS.findIndex((l) => l[0] === G.pz.lv), i = G.pz.i + dir;
  if (i >= 0 && i < PUZZLES[G.pz.lv].length) return [G.pz.lv, i];
  do { li += dir; } while (li >= 0 && li < PZ_LEVELS.length && !PUZZLES[PZ_LEVELS[li][0]].length); // 問題のない段階は飛ばす
  if (li < 0 || li >= PZ_LEVELS.length) return null;
  const k = PZ_LEVELS[li][0]; return [k, dir > 0 ? 0 : PUZZLES[k].length - 1];
}
// 前（dir<0）・次（dir>0）のお題へ進む。端なら一覧を開く
function pzGo(dir) {
  audio.sfx('ui');
  const n = pzNeighbor(dir);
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
