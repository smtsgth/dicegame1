// 入力：キーボードと画面の釦（マウス・タッチは pointer.js、視点は camera.js）
import { creatures } from '../game/board.js';
import { G } from './state.js';
import { $, audio, cam } from './core.js';
import { act } from './actions.js';
import { humanTrick } from './creature-pose.js';
import { toggleCompass } from './compass.js';
import { cycleMap } from './minimap.js';
import { nextSong, prevSong, toggleMute, toggleShuffle } from './music.js';
import { toTitle, togglePause } from './flow.js';
import { closeSub, partOpen, subOpen, togglePart } from './pause-panel.js';
import { pzUndo } from './puzzle-mode.js';
import { rotateCam, tiltCam, toggleCamFix, zoom } from './camera.js';
import { clearOneShot, held, mods, screenToWorldDir } from './input-state.js';
import { KEYS } from '../data/storage-keys.js';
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
  // 押している釦（Shift・Space・X・持つ）から、動きの種類を決める
  const mode = humanMode();
  // Shift を一緒に押すと 1マスだけ跳ぶ
  const short = (mode === 'jump' || mode === 'flip') && (mods.shiftHeld || mods.shiftToggle);
  const ok = act(G.human, screenToWorldDir(screenDir), mode, short ? 1 : 2);
  if (ok) clearOneShot();
}
// ---- キーボード ----
const KEYMAP = { ArrowUp: 0, KeyW: 0, ArrowRight: 1, KeyD: 1, ArrowDown: 2, KeyS: 2, ArrowLeft: 3, KeyA: 3 };
// 一時停止中のキー
const PAUSE_KEYS = {
  KeyC: () => { if (!G.tut && !G.pz) $('pauseaibtn').click(); }, KeyV: togglePart, KeyD: () => $('pdicebtn').click(),
  KeyN: nextSong, ArrowRight: nextSong, KeyB: prevSong, ArrowLeft: prevSong, KeyS: toggleShuffle, KeyM: toggleMute, KeyT: toTitle,
};
// 一時停止から戻るキー
const RESUME_KEYS = ['KeyP', 'Escape', 'Enter', 'Space'];
// 遊んでいる間のキー（動きのキーは下の keydown で扱う）
const undo = (e) => { if (G.pz) { e.preventDefault(); pzUndo(); } };
// Q・E 視点を回す／R・F 見下ろす角度／Z・C 少しだけ回す。ほかは右の処理のとおり
const PLAY_KEYS = {
  KeyQ: () => rotateCam(-1), KeyE: () => rotateCam(1), KeyR: () => tiltCam(0.12), KeyF: () => tiltCam(-0.12),
  KeyZ: () => { cam.yawTarget += Math.PI / 12; }, KeyC: () => { cam.yawTarget -= Math.PI / 12; },
  KeyV: () => { cam.pitchAdj = 0; cam.yawTarget = Math.round(cam.yawTarget / (Math.PI / 2)) * (Math.PI / 2); }, // 視点を正面にそろえる
  KeyG: toggleCamFix, Tab: (e) => { e.preventDefault(); G.followIdx = (G.followIdx + 1) % creatures.length; },
  KeyP: togglePause, Escape: togglePause, KeyU: undo, Backspace: undo,
  KeyN: nextSong, KeyB: prevSong, KeyM: toggleMute, KeyL: () => cycleMap(), Digit1: toggleCompass, KeyH: () => toggleHelp(),
  NumpadAdd: () => zoom(-2), NumpadSubtract: () => zoom(2),
};
// お題解き・チュートリアルの間だけのキー：上の窓の釦を押したのと同じ
const PANEL_KEYS = {
  pz: { KeyT: 'pzretry', KeyO: 'pzans', KeyI: 'pzmenu', Comma: 'pzprev', Period: 'pznext' },
  tut: { KeyT: 'tuttry', KeyO: 'tutdemo', Period: () => ($('tutskip').hidden ? 'tutnext' : 'tutskip') }, // できた後は「次のレッスン」に替わる
};
// やめる（Y）は、押し間違いでやめてしまわないように確認の窓を出す。窓が出ている間は、もう一度 Y でやめ、Esc で続ける（ほかのキーは効かない）
const askOpen = () => !$('askquit').classList.contains('hidden'); // 「やめますか」の窓が出ているか
// 「やめますか」を出す・閉じる。押したままの方向は忘れる
function askQuit(open) {
  held.clear(); audio.sfx('ui');
  $('askquitmsg').textContent = `${G.pz ? 'お題解き' : 'チュートリアル'}をやめて、タイトルへ戻りますか？`;
  $('askquit').classList.toggle('hidden', !open);
}
// 窓が出ている間は、Y（はい）と Esc（いいえ）だけを受ける
function askKey(e) {
  e.preventDefault();
  if (e.repeat) return;
  if (e.code === 'KeyY') $('askquityes').click(); else if (e.code === 'Escape') $('askquitno').click();
}
$('askquitno').addEventListener('click', () => askQuit(false));
// 「はい」なら、上の窓の「やめる」と同じ処理へ
$('askquityes').addEventListener('click', () => { $('askquit').classList.add('hidden'); $(G.pz ? 'pzquit' : 'tutquit').click(); });
const ZOOM_KEYS = { '+': -2, '=': -2, '-': 2 }; // 配列によって場所の違うキーは、出る文字で見分ける
// 一時停止中：開いている窓があれば、Esc でその窓を閉じるのが先
function pauseKey(e) {
  if (!$('aipanel').classList.contains('hidden')) { if (e.code === 'Escape') $('aiclose').click(); return; } // CPU設定を開いている間
  if (subOpen()) { if (e.code === 'Escape') { e.preventDefault(); closeSub(); } return; } // サイコロの速さの窓を開いている間
  if (e.code === 'Escape' && partOpen()) { e.preventDefault(); togglePart(); return; } // 声部ごとの音量の小窓
  if (RESUME_KEYS.includes(e.code)) { e.preventDefault(); togglePause(); return; }
  if (document.activeElement?.type !== 'range') PAUSE_KEYS[e.code]?.(e); // 音量のつまみを動かしている間は矢印で曲を変えない
}
// 動きのキー：Shift・Space・X・K は押している間のやり方、J は空中技、方向キーで動く。動きのキーなら true
function moveKey(e) {
  if (e.key === 'Shift') mods.shiftHeld = true;
  if (e.code === 'Space') { e.preventDefault(); mods.spaceHeld = true; }
  else if (e.code === 'KeyX') mods.flipHeld = true;
  // K：向いている方のサイコロを持ち上げる／持っていれば投げる（K を押しながら方向でその向きへ）
  else if (e.code === 'KeyK') { if (!e.repeat) { mods.grabHeld = true; mods.grabUsed = false; } }
  // J：その場で空中技（Shift+J：大技）
  else if (e.code === 'KeyJ') { if (!e.repeat) humanTrick(e.shiftKey || mods.shiftToggle); }
  else if (e.code in KEYMAP) {
    e.preventDefault();
    const d = KEYMAP[e.code];
    if (!held.has(d)) { held.set(d, performance.now()); humanAct(d); }
  } else return false;
  return true;
}
// お題解き・チュートリアルの窓の釦のキー。そのキーなら true
function panelKey(e) {
  // お題・チュートリアルの窓の釦を、対応するキーで押す。どの窓でもなければ何もしない
  const keys = PANEL_KEYS[G.pz ? 'pz' : G.tut ? 'tut' : ''];
  if (!keys || !(e.code in keys || e.code === 'KeyY')) return false;
  if (e.repeat || !$('pzlist').classList.contains('hidden')) return true; // 一覧を開いている間は効かない
  if (e.code === 'KeyY') { askQuit(true); return true; }
  // 押す釦が場面で変わるものは、関数で決める
  const k = keys[e.code], b = $(typeof k === 'function' ? k() : k);
  if (!b.hidden) b.click();
  return true;
}
window.addEventListener('keydown', (e) => {
  // 音はキーや指の操作があって初めて鳴らせるので、ここで用意する
  audio.init();
  if (G.state === 'title') return;
  // 上から順に、受け持つ所が先に受け取る：一時停止 → 確認の窓 → 動き → 窓の釦 → その他
  if (G.state === 'pause') { pauseKey(e); return; }
  if (askOpen()) { askKey(e); return; }
  if (moveKey(e) || panelKey(e)) return;
  if (PLAY_KEYS[e.code]) PLAY_KEYS[e.code](e); else if (e.key in ZOOM_KEYS) zoom(ZOOM_KEYS[e.key]);
});
window.addEventListener('keyup', (e) => {
  // 離したキーを「押していない」に戻す
  if (e.key === 'Shift') mods.shiftHeld = false;
  if (e.code === 'Space') mods.spaceHeld = false;
  if (e.code === 'KeyX') mods.flipHeld = false;
  // K は、押しながら方向を押せばその向きを、すぐ離せば今向いている方を持つ
  if (e.code === 'KeyK') { if (mods.grabHeld && !mods.grabUsed && G.human) act(G.human, G.human.facing, e.shiftKey || mods.shiftToggle ? 'place' : 'grab'); mods.grabHeld = false; }
  if (e.code in KEYMAP) held.delete(KEYMAP[e.code]);
});
// 別の窓へ移ったときは、離したことが届かないので全部忘れる
window.addEventListener('blur', () => { held.clear(); mods.shiftHeld = mods.spaceHeld = mods.flipHeld = mods.grabHeld = false; });
window.addEventListener('pointerdown', () => audio.init());

// 画面の十字釦：押している間は動き続け、離すか指が外れたら止まる
document.querySelectorAll('#pad [data-dir]').forEach((b) => {
  const d = Number(b.dataset.dir);
  // 押した時刻を覚えて1歩動く（押し続けている間の動きは、時刻を見て humanControl が続ける）
  const down = (e) => { e.preventDefault(); held.set(d, performance.now()); humanAct(d); };
  const up = (e) => { e.preventDefault(); held.delete(d); };
  b.addEventListener('pointerdown', down);
  for (const ev of ['pointerup', 'pointerleave', 'pointercancel']) b.addEventListener(ev, up);
});
// 画面の釦：押した瞬間に動く
const onPress = (id, fn) => $(id).addEventListener('pointerdown', (e) => { e.preventDefault(); fn(); });
for (const [id, key] of [['shiftbtn', 'shiftToggle'], ['jumpbtn', 'jumpToggle'], ['flipbtn', 'flipToggle']]) {
  onPress(id, () => { mods[key] = !mods[key]; $(id).classList.toggle('on', mods[key]); });
}
for (const [id, mode] of [['grabbtn', 'grab'], ['placebtn', 'place']]) onPress(id, () => { if (G.human) act(G.human, G.human.facing, mode); });
onPress('trickbtn', () => humanTrick(mods.shiftToggle));
onPress('rotL', () => rotateCam(-1)); onPress('rotR', () => rotateCam(1));
onPress('camfixbtn', () => toggleCamFix()); onPress('pausebtn', () => togglePause());
// 下の操作説明を出す／しまう（H キー・右下の釦）。どちらにしたかは覚えておく
// 操作説明の表示・非表示
function setHelp(on) {
  document.body.classList.toggle('nohelp', !on);
  $('helpbtn').textContent = on ? '⌨ しまう' : '⌨ 操作説明';
  saveStr(KEYS.help, on ? '1' : '0'); // 保存できなくても表示は切り替わる
}
// 操作説明の切り替え
function toggleHelp() { setHelp(document.body.classList.contains('nohelp')); }
$('helpbtn').addEventListener('click', (e) => { toggleHelp(); e.currentTarget.blur(); });
setHelp(loadStr(KEYS.help) !== '0');
