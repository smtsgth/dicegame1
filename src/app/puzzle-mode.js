// お題解き：問題の盤面・手数・もどす・クリアの判定・問題の一覧
import * as THREE from '../../vendor/three.module.min.js';
import { JUMP_TIME, ROLL_TIME, WALK_TIME } from '../game/constants.js';
import { rand } from '../game/rng.js';
import { settings } from '../game/settings.js';
import { faceToward, topValue } from '../game/orient.js';
import { N, createDie, creatures, dice, liftDie, resetBoard } from '../game/board.js';
import { startTricks } from '../game/tricks.js';
import { makeLabel } from '../gfx/label.js';
import { PZ_LEVELS, PZ_SETTINGS, PZ_STORE, pzGoalText, pzSteps } from '../game/puzzle-data.js';
import { PUZZLES } from '../puzzles.js';
import { SPECIES, buildCreature } from '../creatures.js';
import { G } from './state.js';
import { $, audio, cam, fx, saveSettings, scene } from './core.js';
import { buildBoard } from './build.js';
import { act, actRaw } from './actions.js';
import { held } from './input.js';
import { bigText, toast } from './hud.js';
import { startGameMusic } from './music.js';
import { toTitle } from './flow.js';
import { ALL_QUATS, tutKey } from './tutorial-mode.js';

// 手数 = サイコロを動かした回数（転がす・サイコロごとジャンプ・押す）。歩く・跳ぶ・飛び降りるは数えない。
// 沈み始めたサイコロは、次にサイコロを動かす手のあいだだけ残り（チェインを繋げられる）、その手が終わると最後まで沈んで消える
// 難易度は10段階。同じ難易度の問題は同じ広さの盤面なので、問題を切り替えても盤面は作り直さない
let pzDone = {};
try { pzDone = JSON.parse(localStorage.getItem(PZ_STORE) || '{}'); } catch (e) { pzDone = {}; }
// 自動で作ったお題（端末に保存）。PUZZLES.cu に入れて、ほかの段階と同じように遊べる
const CUSTOM_KEY = 'korokoro-pz-custom', MAX_CUSTOM = 100;
try { const a = JSON.parse(localStorage.getItem(CUSTOM_KEY) || '[]'); PUZZLES.cu = Array.isArray(a) ? a : []; } catch (e) { PUZZLES.cu = []; }
PUZZLES.cu = PUZZLES.cu || [];
// 自作のお題を端末に保存する
const saveCustom = () => { try { localStorage.setItem(CUSTOM_KEY, JSON.stringify(PUZZLES.cu)); } catch (e) { /* なし */ } };
// お題 (lv, i) を解いたか
const pzIsDone = (lv, i) => (pzDone[lv] || []).includes(i);
// お題の目標（全部消す・Nチェイン・N個以上）を達成したか
function pzGoalMet(P) {
  if (P.g === 'all') { for (const d of dice) if (d.state !== 'sinking') return false; return true; }
  if (P.g.startsWith('chain')) return G.pz.maxChain >= Number(P.g.slice(5));
  return G.pz.cleared >= Number(P.g.slice(5));
}
// 1手前に戻せるように、盤面（生き物・サイコロ・得点）の状態を丸ごと写し取る
function pzSnapshot() {
  const c = creatures[0];
  return { cx: c.x, cz: c.z, facing: c.facing, score: c.score, maxChain: c.maxChain, cleared: c.cleared, moves: G.pz.moves, dm: G.pz.dm, pc: G.pz.cleared, pm: G.pz.maxChain,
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
  G.pz.moves = sn.moves; G.pz.dm = sn.dm; G.pz.cleared = sn.pc; G.pz.maxChain = sn.pm; G.pz.check = true; G.pz.solved = false;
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
  if (document.activeElement && document.activeElement.blur) document.activeElement.blur();
  const P = PUZZLES[lv][i];
  Object.assign(G.pz, { lv, i, P, phase, autoNext: 0, retryT: 0, moves: 0, dm: 0, cleared: 0, maxChain: 0, solved: false, failed: false, check: false, history: [], step: 0, wait: 1.0, demoDone: false });
  fx.clear(); $('popups').innerHTML = '';
  const who = phase === 'demo'
    ? { name: 'お手本', isAI: true, species: (settings.species + 1) % SPECIES.length, color: 0 }
    : { name: 'あなた', isAI: false, species: settings.species, color: settings.color };
  // 盤面は広さが変わるとき（最初・別の広さの難易度へ移ったとき）だけ作る。視点もそのときだけ戻す
  if (!G.pz.built || N !== P.N || !creatures.length) {
    buildBoard(P.N, 0, [who]);
    G.pz.built = true;
    cam.yaw = cam.yawTarget = 0; cam.dist = 0; cam.eff = 0; cam.pitchAdj = 0; cam.target.set(0, 0, 0);
  } else pzSetCreature(creatures[0], who);
  for (const d of [...dice]) { liftDie(d); dice.delete(d); }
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
  G.followIdx = 0; G.elapsed = 0; G.spawnTimer = 0; G.level = 1; G.fill = 0; G.shake = 0;
  held.clear(); tutKey('');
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
const PZ_AUTO_NEXT = 3.2;
const PZ_RETRY = 3.0; // 解けなかったとき、倒れてからやり直すまでの秒数 // クリアしてから次の問題へ進むまでの秒数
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
  const L = pzDone[G.pz.lv] || (pzDone[G.pz.lv] = []);
  if (!L.includes(G.pz.i)) { L.push(G.pz.i); try { localStorage.setItem(PZ_STORE, JSON.stringify(pzDone)); } catch (e) { /* なし */ } }
  bigText('クリア！', 2.5, `${G.pz.moves}手`); audio.sfx('win', 0.8);
  fx.confetti(new THREE.Vector3(0, 2, 0), 80, 1.2);
  // 解けたら空中技：お題の難易度が上がるほど複雑に（同じ難易度でも ±1 の幅で毎回変わる）
  const lvN = PZ_LEVELS.findIndex((l) => l[0] === G.pz.lv) + 1;
  const tt = startTricks(creatures[0], lvN + Math.floor(rand() * 3) - 1);
  G.pz.autoNext = pzNeighbor(1) ? Math.max(PZ_AUTO_NEXT, tt + 0.6) : 0; // 技を決め終えてから次へ // 少し喜んでから、次の問題へ自動で進む（最後の問題では進まない）
  pzUI();
}
// 毎フレーム：お手本の再生（demo）／目標の達成の判定／手数の上限で解けなければ、倒れて魂が抜け、少ししてから自動でやり直す／解けたら次のお題へ自動で進む
export function pzUpdate(dt) {
  const c = creatures[0];
  const still = !diceBusy() && !c.anim;
  if (G.pz.autoNext > 0 && G.pz.solved && G.pz.phase === 'try') {
    G.pz.autoNext -= dt;
    if (G.pz.autoNext <= 0) { G.pz.autoNext = 0; pzGo(1); return; }
  }
  if (G.pz.phase === 'demo') { pzDemoStep(c, dt, still); return; }
  if (G.pz.check && still) {
    G.pz.check = false;
    if (!G.pz.solved && pzGoalMet(G.pz.P)) pzSolved();
  }
  if (still) pzVanish(G.pz.solved);
  if (!G.pz.solved && !G.pz.failed && G.pz.moves >= G.pz.P.m && !diceBusy() && !c.anim && !G.pz.check) {
    // 解けなかった：仰向けに倒れて魂が抜け、少ししたら自動でやり直す
    G.pz.failed = true; c.tricks = null; c.faint = { t: 0 }; G.pz.retryT = PZ_RETRY;
    audio.sfx('over'); pzUI();
  }
  if (c.faint) c.faint.t += dt;
  if (G.pz.retryT > 0 && G.pz.failed) { G.pz.retryT -= dt; if (G.pz.retryT <= 0) { G.pz.retryT = 0; pzSetup(G.pz.lv, G.pz.i, 'try'); } }
}
// お題の名前・目標・手数・手順の表示を更新する
function pzUI() {
  const P = G.pz.P, [, name, sub] = PZ_LEVELS.find((l) => l[0] === G.pz.lv);
  $('pzname').textContent = `${name} ${sub} No.${G.pz.i + 1}${pzIsDone(G.pz.lv, G.pz.i) ? ' ✔' : ''}`;
  $('pzgoal').textContent = pzGoalText(P);
  $('pzmoves').innerHTML = G.pz.phase === 'demo' ? `👀 お手本（答え）を見せています` :
    `サイコロを動かせるのは <b>${P.m}回</b>まで　あと <b class="${P.m - G.pz.moves <= 0 ? 'zero' : ''}">${Math.max(0, P.m - G.pz.moves)}回</b>`;
  $('pzmsg').textContent = G.pz.phase === 'demo' ? (G.pz.demoDone ? 'これで達成！自分でもやってみよう' : '')
    : G.pz.solved ? `クリア！（${G.pz.moves}手）${G.pz.autoNext > 0 ? '　まもなく次の問題へ…' : ''}` : G.pz.failed ? (G.pz.retryT > 0 ? '回数を使い切った……まもなくやり直し（「1手もどす」で続きから）' : '回数を使い切った……「1手もどす」か「やり直す」で')
    : '歩く・跳ぶ・飛び降りるは回数に入らない。沈んだサイコロは、次にサイコロを動かすと消える';
  $('pzmsg').className = G.pz.solved ? 'ok' : G.pz.failed ? 'ng' : '';
  $('pzundo').hidden = G.pz.phase !== 'try';
  $('pzundo').disabled = !G.pz.history.length;
  $('pzretry').textContent = G.pz.phase === 'try' ? 'やり直す' : '自分でやる';
  $('pzretry').classList.toggle('glow', G.pz.phase === 'demo' && G.pz.demoDone || G.pz.failed);
  $('pzans').textContent = G.pz.phase === 'demo' ? 'もう一度見る' : '答えを見る';
  // 前後の問題（段階の端では隣の段階へ。最初・最後の問題では押せない／一覧へ）
  const nx = pzNeighbor(1), pv = pzNeighbor(-1);
  $('pznext').textContent = !nx ? '一覧へ' : nx[0] !== G.pz.lv ? '次の段階へ ▶' : '次の問題 ▶';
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
  if (n) pzSetup(n[0], n[1], 'try'); else if (dir > 0) { pzTab = G.pz.lv; openPzList(); }
}
// 1手戻す（動いている最中は戻せない）
export function pzUndo() {
  if (!G.pz || G.pz.phase !== 'try' || !G.pz.history.length || diceBusy() || creatures[0].anim) return;
  pzRestore(G.pz.history.pop()); G.pz.failed = false; G.pz.autoNext = 0; G.pz.retryT = 0; creatures[0].faint = null; audio.sfx('ui'); pzUI();
}
// お題の一覧：難易度のタブと、問題のボタン（解いたものに印）
function renderPzList() {
  const lv = pzTab;
  $('pztabs').innerHTML = PZ_LEVELS.map(([k, n, sub]) => `<button class="sp${k === lv ? ' on' : ''}" data-l="${k}" title="${sub}">${n}<small>${sub}</small><small>${(pzDone[k] || []).length}/${PUZZLES[k].length}</small></button>`).join('');
  $('pzgrid').innerHTML = PUZZLES[lv].map((P, i) => `<button class="pzb${pzIsDone(lv, i) ? ' done' : ''}" data-i="${i}" title="${pzGoalText(P)}（${P.m}回）">${i + 1}<small>${P.m}手</small></button>`).join('');
}
let pzTab = 'l1';
// ---- お題の自動作成：Web Worker の専用ソルバーに作らせる ----
let genW = null;
// 自動作成の状態の文字を出す
function genStatus(t) { $('pzgenst').textContent = t; }
// 自動作成の Worker を止める
function stopGen() { if (genW) { genW.terminate(); genW = null; } $('pzgenbtn').disabled = false; }
// 自作のお題を自動作成する：専用の Worker で、選んだ難易度・数のお題を作って端末に保存する
function startGen() {
  if (genW) return;
  const lv = 'l' + $('pzgenlv').value, count = +$('pzgencnt').value;
  if (PUZZLES.cu.length >= MAX_CUSTOM) { genStatus(`自作は ${MAX_CUSTOM} 問までです。いらないものを消してください。`); return; }
  try { genW = new Worker(new URL('./puzzle-gen-worker.js', import.meta.url), { type: 'module' }); } catch (e) { genStatus('この端末では自動作成を使えません。'); return; }
  $('pzgenbtn').disabled = true; genStatus('作っています…');
  genW.onmessage = (e) => {
    const m = e.data;
    if (m.puzzle) { PUZZLES.cu.push(m.puzzle); saveCustom(); pzTab = 'cu'; renderPzList(); genStatus(`作っています… ${m.made} / ${count}`); }
    if (m.done) { genStatus(m.made >= count ? `${m.made} 問できました（自作のタブ）` : `${m.made} 問できました（時間内にここまで。もう一度つくると増えます）`); stopGen(); }
  };
  genW.onerror = () => { genStatus('作れませんでした。'); stopGen(); };
  genW.postMessage({ id: 1, level: lv, count, seed: (Date.now() % 2147483646) + 1, all: false });
}
// 自動作成の難易度・数の表示を更新する
const syncGenUI = () => { $('pzgenlvval').textContent = 'Lv.' + $('pzgenlv').value; $('pzgencntval').textContent = $('pzgencnt').value; };
$('pzgenlv').addEventListener('input', syncGenUI);
$('pzgencnt').addEventListener('input', syncGenUI);
$('pzgenbtn').addEventListener('click', () => { audio.sfx('ui'); startGen(); });
$('pzgenclear').addEventListener('click', () => {
  if (!PUZZLES.cu.length || !confirm('自動で作ったお題を全部消します。よろしいですか？')) return;
  stopGen(); PUZZLES.cu = []; pzDone.cu = []; saveCustom();
  try { localStorage.setItem(PZ_STORE, JSON.stringify(pzDone)); } catch (e) { /* なし */ }
  genStatus('消しました。'); renderPzList();
});
// お題の一覧を開く
function openPzList() {
  audio.init(); audio.sfx('ui');
  renderPzList();
  $('pzlist').classList.remove('hidden');
}
// お題 (lv, i) を始める（初めてなら遊ぶ前の設定を預かり、専用の設定にする）
export function startPuzzle(lv, i) {
  $('pzlist').classList.add('hidden');
  if (!G.pz) {
    saveSettings();
    const saved = {};
    for (const k of Object.keys(PZ_SETTINGS)) saved[k] = settings[k];
    Object.assign(settings, PZ_SETTINGS);
    G.pz = { saved };
    for (const id of ['title', 'over', 'pause']) $(id).classList.add('hidden');
    $('hud').classList.remove('hidden');
    document.body.classList.add('tutorial');
    $('pzpanel').classList.remove('hidden');
    startGameMusic();
  }
  pzSetup(lv, i, 'try');
}
// お題を終える：預かった設定を戻す
export function endPuzzle() {
  Object.assign(settings, G.pz.saved);
  G.pz = null;
  document.body.classList.remove('tutorial');
  $('pzpanel').classList.add('hidden');
  tutKey('');
  saveSettings();
}
$('pzbtn').addEventListener('click', openPzList);
$('pzlistclose').addEventListener('click', () => { audio.sfx('ui'); $('pzlist').classList.add('hidden'); if (G.pz) { /* お題の途中なら続ける */ } });
$('pztabs').addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) { pzTab = b.dataset.l; audio.sfx('ui'); renderPzList(); } });
$('pzgrid').addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) { audio.sfx('ui'); startPuzzle(pzTab, Number(b.dataset.i)); } });
$('pzundo').addEventListener('click', pzUndo);
$('pzretry').addEventListener('click', () => { audio.sfx('ui'); pzSetup(G.pz.lv, G.pz.i, 'try'); });
$('pzans').addEventListener('click', () => { audio.sfx('ui'); pzSetup(G.pz.lv, G.pz.i, 'demo'); });
$('pznext').addEventListener('click', () => pzGo(1));
$('pzprev').addEventListener('click', () => pzGo(-1));
$('pzmenu').addEventListener('click', () => { pzTab = G.pz.lv; openPzList(); });
$('pzquit').addEventListener('click', () => { audio.sfx('ui'); toTitle(); });
