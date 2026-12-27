// チュートリアル：お手本の盤面と自分の盤面・課題の進み
import { DIRS } from '../game/constants.js';
import { settings } from '../game/settings.js';
import { ALL_QUATS, faceToward, topValue } from '../game/orient.js';
import { createDie, creatures, dice } from '../game/board.js';
import { LESSONS, TUT_SETTINGS } from '../data/lessons.js';
import { SPECIES } from '../creatures.js';
import { G } from './state.js';
import { $, audio, fx } from './core.js';
import { buildBoard } from './build.js';
import { act } from './actions.js';
import { held } from './input-state.js';
import { tutKey } from './key-caps.js';
import { bigText } from './messages.js';
import { startGameMusic } from './music.js';
import { toTitle } from './flow.js';
import { blurActive, clearDice, enterSpecial, resetCam, resetClock } from './special-mode.js';

// 上の目 top（と、方向 next の面の目）に合う向きを探す（レッスンの盤面を決めた形に作るため）
function quatFor(top, next) {
  return ALL_QUATS.find((q) => topValue(q) === top && (!next || faceToward(q, -DIRS[next[0]][0], -DIRS[next[0]][1]) === next[1])) || ALL_QUATS[0];
}
// レッスンの目標になる出来事（移動・転がし・消した、など）が起きたか確かめる。達成したらレッスンを終える
export function tutEvent(c, e) {
  if (!G.tut || c !== G.human || G.tut.cleared) return;
  if (LESSONS[G.tut.i].goal(e)) {
    G.tut.cleared = true; G.tut.done.add(G.tut.i); G.tut.doneT = 0; G.tut.shown = false;
  }
}
// 操作中の生き物が動いた時に、その動きを tutEvent に知らせる
export function tutRecord(c) {
  const a = c.anim; if (!a) return;
  if (a.type === 'move') tutEvent(c, { type: 'move', kind: a.kind });
  else if (a.type === 'ride') tutEvent(c, { type: a.die.anim?.type === 'flip' ? 'flip' : 'roll' });
  for (const d of dice) if (d.anim && d.anim.type === 'slide' && d.anim.t === 0 && d.owner === c.id) { tutEvent(c, { type: 'slide' }); break; }
}
// レッスンの盤面：左半分でお手本の CPU が技を見せ続け、右半分で自分が同じ盤面を練習する
// レッスンで使うマスの範囲（置くサイコロ・始めの位置・お手本の動き）から、左右の盤面をできるだけ近づけて並べる
function tutExtent(L) {
  // サイコロと始まりの場所を囲む範囲（手本で歩く先まで含める）
  const xs = [L.start[0], ...L.dice.map((d) => d.x)], zs = [L.start[1], ...L.dice.map((d) => d.z)];
  let [x, z] = L.start;
  for (const st of L.steps) {
    if (st.dir == null) continue;
    const k = st.mode === 'jump' || st.mode === 'flip' ? st.dist ?? 2 : 1;
    x += DIRS[st.dir][0] * k; z += DIRS[st.dir][1] * k; xs.push(x); zs.push(z);
  }
  const minX = Math.min(...xs), maxX = Math.max(...xs), minZ = Math.min(...zs), maxZ = Math.max(...zs);
  const span = maxX - minX + 1, zspan = maxZ - minZ + 1;
  return { minX, maxX, minZ, span, zspan, N: Math.max(2 * span + 1, zspan + 2) };
}
// チュートリアルの盤面の広さ：全レッスンが入る大きさで固定（レッスンが変わっても盤面は作り直さない）
const TUT_BOARD = Math.max(...LESSONS.map((L) => tutExtent(L).N));
// お手本の側と自分の側を1列あけて並べ、盤面の真ん中に置く
function tutLayout(L) {
  const e = tutExtent(L);
  // 手本と自分の盤を、1つの広い盤の左右に並べる
  const ox = Math.floor((TUT_BOARD - (2 * e.span + 1)) / 2) - e.minX;
  return { ox: [ox, ox + e.span + 1], oz: Math.floor((TUT_BOARD - e.zspan) / 2) - e.minZ, split: ox + e.maxX + 1 };
}
// 盤を左右に分けたレッスンで、x がどちら側か
const tutSide = (x) => (x > G.tut.lay.split ? 1 : 0);
// レッスンの片側のサイコロを片付けて、お手本の配置に置き直す
function tutPlace(side) {
  // レッスンの座標を、左右どちらかの盤の座標に直す
  const L = LESSONS[G.tut.i], ox = G.tut.lay.ox[side], oz = G.tut.lay.oz;
  // その側のサイコロを片付けて置き直す
  clearDice((d) => tutSide(d.x) === side);
  for (const s of L.dice) {
    const d = createDie(s.x + ox, s.z + oz);
    d.q.copy(quatFor(s.top, s.next)); d.top = topValue(d.q);
    if (s.sinking) { d.state = 'sinking'; d.chain = 1; }
  }
  const c = creatures[side ? 1 : 0];
  c.x = L.start[0] + ox; c.z = L.start[1] + oz; c.facing = 1; c.anim = null;
}
// レッスン i を始める：盤・サイコロ・お手本の動きを用意する
function tutSetup(i) {
  const L = LESSONS[i];
  blurActive();
  G.tut.i = i; G.tut.step = 0; G.tut.wait = 1.2; G.tut.cleared = false; G.tut.shown = false; G.tut.left = 0; G.tut.cap = FIRST_CAP;
  settings.sinkTime = L.sink ?? TUT_SETTINGS.sinkTime;
  fx.clear(); $('popups').innerHTML = '';
  G.tut.lay = tutLayout(L);
  // 盤面・景色・視点はそのまま。サイコロと生き物だけ置き直す
  clearDice();
  tutPlace(0); tutPlace(1);
  G.human = creatures[1];
  resetClock(1);
  $('compass').classList.remove('hidden');
  G.state = 'play';
  tutKey('');
  tutUI();
}
// お手本をもう一度（左半分だけ置き直す）
function tutReplay() { tutPlace(0); G.tut.step = 0; G.tut.wait = 1.0; G.tut.cap = FIRST_CAP; tutKey(''); tutUI(); }
// 自分の側をやり直す（右半分だけ置き直す）
function tutRetry() { tutPlace(1); G.tut.cleared = false; held.clear(); tutUI(); }
const FIRST_CAP = 'お手本を見てみよう', NEXT_LABEL = '次のレッスン ▶'; // はじめの説明・次へ進む釦の文字
const TUT_NEXT_DELAY = 3.2; // できてから次のレッスンへ進むまで（秒）
// できた後：「できた！」を出し、秒を数えて次のレッスンへ。次へ移ったら true
function tutDone(dt) {
  G.tut.doneT += dt;
  if (!G.tut.shown && G.tut.doneT >= 0.7) { G.tut.shown = true; bigText('できた！', 2.5); audio.sfx('win', 0.8); tutUI(); }
  if (!G.tut.shown || G.tut.i + 1 >= LESSONS.length) return false;
  // できた後、数秒で次のレッスンへ
  const left = Math.ceil(TUT_NEXT_DELAY - G.tut.doneT);
  if (left !== G.tut.left) { G.tut.left = left; tutUI(); }
  if (G.tut.doneT < TUT_NEXT_DELAY) return false;
  tutSetup(G.tut.i + 1); return true;
}
// 毎フレーム：できた後は少し見せて次のレッスンへ。その間も、お手本の手を1手ずつ自動で見せ（キーの案内つき）、終わったら最初から繰り返す
export function tutUpdate(dt) {
  if (G.tut.cleared && tutDone(dt)) return;
  const c = creatures[0];
  if (c.anim || [...dice].some((d) => d.anim && tutSide(d.x) === 0)) return;
  G.tut.wait -= dt;
  if (G.tut.wait > 0) return;
  const L = LESSONS[G.tut.i];
  if (G.tut.step >= L.steps.length) { tutReplay(); return; } // 終わったら少し待って最初から繰り返す
  const st = L.steps[G.tut.step++];
  G.tut.cap = st.cap;
  tutKey(st.key || '');
  if (st.dir != null) act(c, st.dir, st.mode || 'normal', st.dist ?? 2);
  G.tut.wait = st.wait ?? 1.2;
  if (G.tut.step >= L.steps.length) G.tut.wait += 1.5;
  tutUI();
}
// できた後の一言：次のレッスンまでの秒数か、全部終わったこと
function tutNextText() {
  if (G.tut.i + 1 >= LESSONS.length) return 'これで全部のレッスンが終わり！';
  return G.tut.shown ? `${Math.max(1, G.tut.left)}秒後に次のレッスンへ…` : '';
}
// 上の窓の2行の説明。名前の札は、生き物の頭の上の名前と同じ色
function capHtml(demo, mine) {
  const who = (c, text) => `<span class="who" style="background:${c.slotColor}">${text}</span>`; // 「お手本」「あなた」の札（頭の上の名札と同じ色）
  return `${who(creatures[0], '👀 お手本（左）')}${demo}<br>${who(creatures[1], '✋ あなた（右）')}${mine}`;
}
// 上の窓の高さを、全レッスンの中で一番高くなる時に固定する（説明の長さで窓や盤面の大きさが変わらないように）
const viewKey = () => `${window.innerWidth}x${window.innerHeight} ${document.fonts?.status}`;
// 窓の大きさを固定にする：全部の説明を順に入れてみて、いちばん高いものに合わせる
function fixPanel() {
  const panel = $('tutpanel'), cap = $('tutcap'), next = $('tutnext'), skip = $('tutskip');
  G.tut.fitKey = viewKey();
  next.firstElementChild.textContent = NEXT_LABEL; next.hidden = false; skip.hidden = true; // 釦の並びが一番広い時
  panel.style.height = '';
  let height = 0;
  for (const L of LESSONS) for (const demo of [FIRST_CAP, ...L.steps.map((s) => s.cap)]) {
    cap.innerHTML = capHtml(demo, L.task);
    height = Math.max(height, panel.offsetHeight);
  }
  panel.style.height = `${height}px`;
}
// レッスンの選択・説明・進み具合の表示を更新する
function tutUI() {
  if (!G.tut) return;
  const L = LESSONS[G.tut.i];
  $('tutlesson').innerHTML = LESSONS.map((l, k) => `<option value="${k}"${k === G.tut.i ? ' selected' : ''}>${G.tut.done.has(k) ? '✔ ' : ''}${k + 1}. ${l.title}</option>`).join('');
  $('tutcap').innerHTML = capHtml(G.tut.cap, G.tut.cleared ? `<b class="ok">できた！ ${tutNextText()}</b>` : L.task);
  if (G.tut.fitKey !== viewKey()) fixPanel(); // 画面の大きさが変わったら測り直す
  const last = G.tut.i + 1 >= LESSONS.length, next = $('tutnext');
  next.hidden = !G.tut.cleared && !G.tut.done.has(G.tut.i);
  next.firstElementChild.textContent = last ? 'おわる' : NEXT_LABEL;
  next.classList.toggle('glow', G.tut.cleared);
  $('tutskip').hidden = last || !next.hidden; // 「次のレッスン」が出ている間は、同じ動きなので出さない
}
// チュートリアルを始める：遊ぶ前の設定を預かり、専用の設定・盤で始める
export function startTutorial(i = 0) {
  audio.init(); audio.sfx('ui');
  enterSpecial('tut', TUT_SETTINGS, 'tutpanel', { done: new Set(), i });
  // 盤面はチュートリアルの最初に1回だけ作る
  buildBoard(TUT_BOARD, 0, [
    // 左が手本、右が自分。手本は別の種類にして見分けやすくする
    { name: 'お手本', isAI: true, species: (settings.species + 1) % SPECIES.length, color: 0 },
    { name: 'あなた', isAI: false, species: settings.species, color: settings.color },
  ]);
  const cpu = creatures[0];
  // 手本は、少しゆっくり動かす
  cpu.scripted = true; cpu.walkT *= 1.3; cpu.rollT *= 1.3; cpu.jumpT *= 1.3;
  for (const c of creatures) c.label.visible = true;
  resetCam();
  tutSetup(i);
  startGameMusic();
}
// 窓の大きさが変わったら、説明の高さを測り直す
window.addEventListener('resize', tutUI);
$('tutdemo').addEventListener('click', () => { audio.sfx('ui'); tutReplay(); blurActive(); });
$('tuttry').addEventListener('click', () => { audio.sfx('ui'); tutRetry(); blurActive(); });
// 最後のレッスンの後はタイトルへ
$('tutnext').addEventListener('click', () => { audio.sfx('ui'); if (G.tut.i + 1 < LESSONS.length) tutSetup(G.tut.i + 1); else toTitle(); });
$('tutskip').addEventListener('click', () => { audio.sfx('ui'); tutSetup(G.tut.i + 1); });
$('tutlesson').addEventListener('change', (e) => { audio.sfx('ui'); tutSetup(Number(e.target.value)); e.target.blur(); });
$('tutquit').addEventListener('click', () => { audio.sfx('ui'); toTitle(); });
$('tutbtn').addEventListener('click', () => startTutorial(0));
