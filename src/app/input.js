// 入力：キーボードと画面の釦（マウス・タッチは pointer.js、視点は camera.js）
import { creatures } from '../game/board.js';
import { G } from './state.js';
import { $, audio, cam } from './core.js';
import { act } from './actions.js';
import { humanTrick } from './creature-pose.js';
import { toast } from './messages.js';
import { cycleMap } from './minimap.js';
import { nextSong, prevSong, toggleShuffle } from './music.js';
import { closeSub, partOpen, subOpen, toTitle, togglePart, togglePause } from './flow.js';
import { pzUndo } from './puzzle-mode.js';
import { rotateCam, tiltCam, toggleCamFix, zoom } from './camera.js';
import { clearOneShot, held, mods, screenToWorldDir } from './input-state.js';
import { loadStr, saveStr } from '../game/storage.js';

window.addEventListener('wheel', (e) => { if (G.state !== 'title') zoom(Math.sign(e.deltaY) * 1.5); }, { passive: true });
// いま押している修飾キー（Shift・Space・X・K）や釦のトグルから、動きのやり方を決める。
// 優先：持つ/置く(K) → サイコロごと(X) → 跳ぶ(Space) → 押す・降りる(Shift) → 歩く
function humanMode() {
  if (mods.grabHeld) { mods.grabUsed = true; return mods.shiftHeld || mods.shiftToggle ? 'place' : 'grab'; } // Shift+K＋方向：その向きへ置く
  if (mods.flipHeld || mods.flipToggle) return 'flip';
  if (mods.spaceHeld || mods.jumpToggle) return 'jump';
  if (mods.shiftHeld || mods.shiftToggle) return 'special';
  return 'normal';
}
// 方向キーが押された時：操作中の生き物に動きを頼む（跳ぶ・サイコロごとは Shift で1マスだけ）。動けたら1回きりの釦を戻す
export function humanAct(screenDir) {
  if (!G.human) return;
  const mode = humanMode();
  // Shift を一緒に押すと 1マスだけ跳ぶ
  const short = (mode === 'jump' || mode === 'flip') && (mods.shiftHeld || mods.shiftToggle);
  const ok = act(G.human, screenToWorldDir(screenDir), mode, short ? 1 : 2);
  if (ok) clearOneShot();
}
const KEYMAP = { ArrowUp: 0, KeyW: 0, ArrowRight: 1, KeyD: 1, ArrowDown: 2, KeyS: 2, ArrowLeft: 3, KeyA: 3 };
window.addEventListener('keydown', (e) => {
  audio.init();
  if (G.state === 'title') return;
  // 一時停止中のキー：P/Esc/Enter/Space 再開・N/→ 次の曲・B/← 前の曲・S シャッフル・T タイトルへ
  if (G.state === 'pause') {
    if (!$('aipanel').classList.contains('hidden')) { if (e.code === 'Escape') $('aiclose').click(); return; } // CPU設定を開いている間
    if (subOpen()) { if (e.code === 'Escape') { e.preventDefault(); closeSub(); } return; } // サイコロの速さの窓を開いている間
    if (e.code === 'Escape' && partOpen()) { e.preventDefault(); togglePart(); return; } // 声部ごとの音量の小窓は Esc でまず閉じる
    if (document.activeElement && document.activeElement.type === 'range' && !['KeyP', 'Escape', 'Enter', 'Space'].includes(e.code)) return; // 音量のつまみを動かしている間は矢印で曲を変えない
    if (['KeyP', 'Escape', 'Enter', 'Space'].includes(e.code)) { e.preventDefault(); togglePause(); }
    else if (e.code === 'KeyC' && !G.tut && !G.pz) $('pauseaibtn').click();
    else if (e.code === 'KeyV') togglePart();
    else if (e.code === 'KeyD') $('pdicebtn').click();
    else if (e.code === 'KeyN' || e.code === 'ArrowRight') nextSong();
    else if (e.code === 'KeyB' || e.code === 'ArrowLeft') prevSong();
    else if (e.code === 'KeyS') toggleShuffle();
    else if (e.code === 'KeyT') toTitle();
    else if (e.code === 'KeyM') { audio.setMuted(!audio.muted); toast(audio.muted ? '🔇 消音' : '🔊 音あり'); }
    return;
  }
  if (e.key === 'Shift') mods.shiftHeld = true;
  if (e.code === 'Space') { e.preventDefault(); mods.spaceHeld = true; return; }
  if (e.code === 'KeyX') { mods.flipHeld = true; return; }
  // K：向いている方のサイコロを持ち上げる／持っていれば投げる（K を押しながら方向でその向きへ）
  if (e.code === 'KeyK') { if (!e.repeat) { mods.grabHeld = true; mods.grabUsed = false; } return; }
  // J：その場で空中技（Shift+J：大技）
  if (e.code === 'KeyJ') { if (!e.repeat) humanTrick(e.shiftKey || mods.shiftToggle); return; }
  if (e.code in KEYMAP) {
    e.preventDefault();
    const d = KEYMAP[e.code];
    if (!held.has(d)) { held.set(d, performance.now()); humanAct(d); }
    return;
  }
  if (e.code === 'KeyQ') rotateCam(-1);
  else if (e.code === 'KeyE') rotateCam(1);
  else if (e.code === 'KeyR') tiltCam(0.12);
  else if (e.code === 'KeyF') tiltCam(-0.12);
  else if (e.code === 'KeyZ') cam.yawTarget += Math.PI / 12;
  else if (e.code === 'KeyC') cam.yawTarget -= Math.PI / 12;
  else if (e.code === 'KeyV') { cam.pitchAdj = 0; cam.yawTarget = Math.round(cam.yawTarget / (Math.PI / 2)) * (Math.PI / 2); }
  else if (e.code === 'KeyP' || e.code === 'Escape') togglePause();
  else if (e.code === 'Tab') { e.preventDefault(); G.followIdx = (G.followIdx + 1) % creatures.length; }
  else if (e.code === 'KeyG') toggleCamFix();
  else if (G.pz && (e.code === 'KeyU' || e.code === 'Backspace')) { e.preventDefault(); pzUndo(); }
  else if (e.code === 'KeyN') nextSong();
  else if (e.code === 'KeyB') prevSong();
  else if (e.code === 'KeyL') cycleMap();
  else if (e.code === 'KeyH') toggleHelp();
  else if (e.code === 'KeyM') { audio.setMuted(!audio.muted); toast(audio.muted ? '🔇 消音' : '🔊 音あり'); }
  else if (e.key === '+' || e.key === '=' || e.code === 'NumpadAdd') zoom(-2);
  else if (e.key === '-' || e.code === 'NumpadSubtract') zoom(2);
});
window.addEventListener('keyup', (e) => {
  if (e.key === 'Shift') mods.shiftHeld = false;
  if (e.code === 'Space') mods.spaceHeld = false;
  if (e.code === 'KeyX') mods.flipHeld = false;
  if (e.code === 'KeyK') { if (mods.grabHeld && !mods.grabUsed && G.human) act(G.human, G.human.facing, e.shiftKey || mods.shiftToggle ? 'place' : 'grab'); mods.grabHeld = false; }
  if (e.code in KEYMAP) held.delete(KEYMAP[e.code]);
});
window.addEventListener('blur', () => { held.clear(); mods.shiftHeld = mods.spaceHeld = mods.flipHeld = mods.grabHeld = false; });
window.addEventListener('pointerdown', () => audio.init());

document.querySelectorAll('#pad [data-dir]').forEach((b) => {
  const d = Number(b.dataset.dir);
  const down = (e) => { e.preventDefault(); held.set(d, performance.now()); humanAct(d); };
  const up = (e) => { e.preventDefault(); held.delete(d); };
  b.addEventListener('pointerdown', down);
  for (const ev of ['pointerup', 'pointerleave', 'pointercancel']) b.addEventListener(ev, up);
});
$('shiftbtn').addEventListener('pointerdown', (e) => { e.preventDefault(); mods.shiftToggle = !mods.shiftToggle; $('shiftbtn').classList.toggle('on', mods.shiftToggle); });
$('jumpbtn').addEventListener('pointerdown', (e) => { e.preventDefault(); mods.jumpToggle = !mods.jumpToggle; $('jumpbtn').classList.toggle('on', mods.jumpToggle); });
$('grabbtn').addEventListener('pointerdown', (e) => { e.preventDefault(); if (G.human) act(G.human, G.human.facing, 'grab'); });
$('placebtn').addEventListener('pointerdown', (e) => { e.preventDefault(); if (G.human) act(G.human, G.human.facing, 'place'); });
$('trickbtn').addEventListener('pointerdown', (e) => { e.preventDefault(); humanTrick(mods.shiftToggle); });
$('flipbtn').addEventListener('pointerdown', (e) => { e.preventDefault(); mods.flipToggle = !mods.flipToggle; $('flipbtn').classList.toggle('on', mods.flipToggle); });
$('rotL').addEventListener('pointerdown', (e) => { e.preventDefault(); rotateCam(-1); });
$('camfixbtn').addEventListener('pointerdown', (e) => { e.preventDefault(); toggleCamFix(); });
$('rotR').addEventListener('pointerdown', (e) => { e.preventDefault(); rotateCam(1); });
$('pausebtn').addEventListener('pointerdown', (e) => { e.preventDefault(); togglePause(); });
// 下の操作説明を出す／しまう（H キー・右下の釦）。どちらにしたかは覚えておく
const HELP_KEY = 'korokoro-help';
// 操作説明の表示・非表示
function setHelp(on) {
  document.body.classList.toggle('nohelp', !on);
  $('helpbtn').textContent = on ? '⌨ しまう' : '⌨ 操作説明';
  saveStr(HELP_KEY, on ? '1' : '0'); // 保存できなくても表示は切り替わる
}
// 操作説明の切り替え
function toggleHelp() { setHelp(document.body.classList.contains('nohelp')); }
$('helpbtn').addEventListener('click', (e) => { toggleHelp(); e.currentTarget.blur(); });
setHelp(loadStr(HELP_KEY) !== '0');
