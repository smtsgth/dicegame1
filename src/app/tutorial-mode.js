// チュートリアル：お手本の盤面と自分の盤面・課題の進み
import * as THREE from '../../vendor/three.module.min.js';
import { DIRS } from '../game/constants.js';
import { settings } from '../game/settings.js';
import { FACES, faceToward, snapQuat, topValue } from '../game/orient.js';
import { createDie, creatures, dice, liftDie } from '../game/board.js';
import { LESSONS, TUT_SETTINGS } from '../tutorial.js';
import { SPECIES } from '../creatures.js';
import { G } from './state.js';
import { $, audio, cam, fx, saveSettings } from './core.js';
import { buildBoard } from './build.js';
import { act } from './actions.js';
import { held } from './input-state.js';
import { bigText } from './messages.js';
import { startGameMusic } from './music.js';
import { toTitle } from './flow.js';

// 押すキーの表示：キーごとに明るい色のキーの形で出す（矢印は太い矢印、Shift・Space はアイコン付き）
const KEY_ARROW = { '↑': 0, '→': 90, '↓': 180, '←': 270 };
const KEY_SVG = {
  arrow: (deg) => `<svg viewBox="0 0 24 24" style="transform:rotate(${deg}deg)"><path d="M12 2.5 L21.5 12.5 H15.6 V21.5 H8.4 V12.5 H2.5 Z"/></svg>`,
  shift: '<svg viewBox="0 0 24 24"><path d="M12 3 L21 12.5 H16 V20.5 H8 V12.5 H3 Z" fill="none" stroke="currentColor" stroke-width="2.8" stroke-linejoin="round"/></svg>',
  space: '<svg viewBox="0 0 36 20"><path d="M4 5 V14 H32 V5" fill="none" stroke="currentColor" stroke-width="3.4" stroke-linecap="round" stroke-linejoin="round"/></svg>',
};
// 「Shift ＋ Space ＋ ↑」のような文字から、キーの形を並べた HTML を作る
function keyCapsHTML(text) {
  return text.split('＋').map((k) => k.trim()).filter(Boolean).map((k) => {
    if (k in KEY_ARROW) return `<span class="kc arrow">${KEY_SVG.arrow(KEY_ARROW[k])}</span>`;
    if (k === 'Shift') return `<span class="kc shift">${KEY_SVG.shift}<b>Shift</b></span>`;
    if (k === 'Space') return `<span class="kc space">${KEY_SVG.space}<b>Space</b></span>`;
    return `<span class="kc letter"><b>${k}</b></span>`;
  }).join('<span class="kplus">＋</span>');
}

// 上の目 top、方向 next[0] へ転がすと next[1] が上に来る向き
export const ALL_QUATS = (() => {
  const out = [], Y = new THREE.Vector3(0, 1, 0);
  for (const f of FACES) for (let k = 0; k < 4; k++) {
    const q = new THREE.Quaternion().setFromAxisAngle(Y, k * Math.PI / 2).multiply(new THREE.Quaternion().setFromUnitVectors(f.n, Y));
    out.push(snapQuat(q));
  }
  return out;
})();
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
let tutKeyText = '';
// 画面の下の「いま押すキー」の案内を出す・消す
export function tutKey(text) {
  const el = $('tutkey');
  if (!text) { el.classList.remove('show'); tutKeyText = ''; return; }
  if (text !== tutKeyText) {
    el.innerHTML = keyCapsHTML(text);
  }
  tutKeyText = text;
  el.classList.add('show');
  // キーを押したように小さく弾ませる
  el.classList.remove('pop'); void el.offsetWidth; el.classList.add('pop');
}
// レッスンの盤面：左半分でお手本の CPU が技を見せ続け、右半分で自分が同じ盤面を練習する
// レッスンで使うマスの範囲（置くサイコロ・始めの位置・お手本の動き）から、左右の盤面をできるだけ近づけて並べる
function tutExtent(L) {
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
  const ox = Math.floor((TUT_BOARD - (2 * e.span + 1)) / 2) - e.minX;
  return { ox: [ox, ox + e.span + 1], oz: Math.floor((TUT_BOARD - e.zspan) / 2) - e.minZ, split: ox + e.maxX + 1 };
}
// 盤を左右に分けたレッスンで、x がどちら側か
const tutSide = (x) => (x > G.tut.lay.split ? 1 : 0);
// レッスンの片側のサイコロを片付けて、お手本の配置に置き直す
function tutPlace(side) {
  const L = LESSONS[G.tut.i], ox = G.tut.lay.ox[side], oz = G.tut.lay.oz;
  // その側のサイコロを片付けて置き直す
  for (const d of [...dice]) if (tutSide(d.x) === side) { liftDie(d); dice.delete(d); }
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
  if (document.activeElement && document.activeElement.blur) document.activeElement.blur(); // Space で押したボタンがまた押されないように
  G.tut.i = i; G.tut.step = 0; G.tut.wait = 1.2; G.tut.cleared = false; G.tut.shown = false; G.tut.left = 0; G.tut.cap = 'お手本を見てみよう';
  settings.sinkTime = L.sink ?? TUT_SETTINGS.sinkTime;
  fx.clear(); $('popups').innerHTML = '';
  G.tut.lay = tutLayout(L);
  // 盤面・景色・視点はそのまま。サイコロと生き物だけ置き直す
  for (const d of [...dice]) { liftDie(d); dice.delete(d); }
  tutPlace(0); tutPlace(1);
  G.human = creatures[1];
  G.followIdx = 1; G.elapsed = 0; G.spawnTimer = 0; G.level = 1; G.fill = 0; G.shake = 0;
  held.clear();
  $('compass').classList.remove('hidden');
  G.state = 'play';
  tutKey('');
  tutUI();
}
// お手本をもう一度（左半分だけ置き直す）
function tutReplay() { tutPlace(0); G.tut.step = 0; G.tut.wait = 1.0; G.tut.cap = 'お手本を見てみよう'; tutKey(''); tutUI(); }
// 自分の側をやり直す（右半分だけ置き直す）
function tutRetry() { tutPlace(1); G.tut.cleared = false; held.clear(); tutUI(); }
const TUT_NEXT_DELAY = 3.2; // できてから次のレッスンへ進むまで（秒）
// 毎フレーム：できた後は少し見せて次のレッスンへ／それ以外は、お手本の手を1手ずつ自動で見せ（キーの案内つき）、終わったら最初から繰り返す
export function tutUpdate(dt) {
  if (G.tut.cleared) {
    // できた！ → 少し見せてから自動で次のレッスンへ
    G.tut.doneT += dt;
    if (!G.tut.shown && G.tut.doneT >= 0.7) { G.tut.shown = true; bigText('できた！', 2.5); audio.sfx('win', 0.8); tutUI(); }
    if (G.tut.shown && G.tut.i + 1 < LESSONS.length) {
      const left = Math.ceil(TUT_NEXT_DELAY - G.tut.doneT);
      if (left !== G.tut.left) { G.tut.left = left; tutUI(); }
      if (G.tut.doneT >= TUT_NEXT_DELAY) { tutSetup(G.tut.i + 1); return; }
    }
  }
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
// レッスンの選択・説明・進み具合の表示を更新する
function tutUI() {
  if (!G.tut) return;
  const L = LESSONS[G.tut.i];
  $('tutlesson').innerHTML = LESSONS.map((l, k) => `<option value="${k}"${k === G.tut.i ? ' selected' : ''}>${G.tut.done.has(k) ? '✔ ' : ''}${k + 1}. ${l.title}</option>`).join('');
  $('tutcap').innerHTML = `<span class="who cpu">👀 お手本（左）</span>${G.tut.cap}<br><span class="who me">✋ あなた（右）</span>` +
    (G.tut.cleared ? `<b class="ok">できた！ ${G.tut.i + 1 < LESSONS.length ? (G.tut.shown ? `${Math.max(1, G.tut.left)}秒後に次のレッスンへ…` : '') : 'これで全部のレッスンが終わり！'}</b>` : L.task);
  $('tutnext').hidden = !G.tut.cleared && !G.tut.done.has(G.tut.i);
  $('tutnext').textContent = G.tut.i + 1 < LESSONS.length ? '次のレッスン ▶' : 'おわる';
  $('tutnext').classList.toggle('glow', G.tut.cleared);
  $('tutskip').hidden = G.tut.i + 1 >= LESSONS.length;
}
// チュートリアルを始める：遊ぶ前の設定を預かり、専用の設定・盤で始める
export function startTutorial(i = 0) {
  audio.init(); audio.sfx('ui');
  saveSettings();
  const saved = {};
  for (const k of Object.keys(TUT_SETTINGS)) saved[k] = settings[k];
  Object.assign(settings, TUT_SETTINGS);
  G.tut = { saved, done: new Set(), i };
  for (const id of ['title', 'over', 'pause']) $(id).classList.add('hidden');
  $('hud').classList.remove('hidden');
  document.body.classList.add('tutorial');
  $('tutpanel').classList.remove('hidden');
  // 盤面はチュートリアルの最初に1回だけ作る
  buildBoard(TUT_BOARD, 0, [
    { name: 'お手本', isAI: true, species: (settings.species + 1) % SPECIES.length, color: 0 },
    { name: 'あなた', isAI: false, species: settings.species, color: settings.color },
  ]);
  const cpu = creatures[0];
  cpu.scripted = true; cpu.walkT *= 1.3; cpu.rollT *= 1.3; cpu.jumpT *= 1.3;
  for (const c of creatures) c.label.visible = true;
  cam.yaw = cam.yawTarget = 0; cam.dist = 0; cam.eff = 0; cam.pitchAdj = 0; cam.target.set(0, 0, 0);
  tutSetup(i);
  startGameMusic();
}
// チュートリアルを終える：預かった設定を戻す
export function endTutorial() {
  Object.assign(settings, G.tut.saved);
  G.tut = null;
  document.body.classList.remove('tutorial');
  $('tutpanel').classList.add('hidden');
  tutKey('');
  saveSettings();
}
$('tutdemo').addEventListener('click', () => { audio.sfx('ui'); tutReplay(); document.activeElement.blur(); });
$('tuttry').addEventListener('click', () => { audio.sfx('ui'); tutRetry(); document.activeElement.blur(); });
$('tutnext').addEventListener('click', () => { audio.sfx('ui'); if (G.tut.i + 1 < LESSONS.length) tutSetup(G.tut.i + 1); else toTitle(); });
$('tutskip').addEventListener('click', () => { audio.sfx('ui'); tutSetup(G.tut.i + 1); });
$('tutlesson').addEventListener('change', (e) => { audio.sfx('ui'); tutSetup(Number(e.target.value)); e.target.blur(); });
$('tutquit').addEventListener('click', () => { audio.sfx('ui'); toTitle(); });
$('tutbtn').addEventListener('click', () => startTutorial(0));
