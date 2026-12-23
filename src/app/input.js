// 入力：キーボード・マウス・タッチ・視点の操作
import * as THREE from '../../vendor/three.module.min.js';
import { DIRS } from '../game/constants.js';
import { settings } from '../game/settings.js';
import { N, at, creatures, dice, inBounds, surfaceY, worldX, worldZ } from '../game/board.js';
import { G } from './state.js';
import { $, audio, cam, camQuadrant, camera, renderer, saveSettings, scene } from './core.js';
import { act } from './actions.js';
import { humanTrick } from './render.js';
import { cycleMap, toast } from './hud.js';
import { nextSong, prevSong, toggleShuffle } from './music.js';
import { closeSub, partOpen, subOpen, toTitle, togglePart, togglePause } from './flow.js';
import { pzUndo } from './puzzle-mode.js';

export const held = new Map();
let grabHeld = false, grabUsed = false;
let shiftHeld = false, spaceHeld = false, flipHeld = false, shiftToggle = false, jumpToggle = false, flipToggle = false;
// 画面の方向（上・右・下・左）を、カメラの向きに合わせたゲームの方向（奥・右・手前・左）に直す
export const screenToWorldDir = (i) => (i - camQuadrant() + 8) % 4;
// いま押している修飾キー（Shift・Space・X・K）や釦のトグルから、動きのやり方を決める。
// 優先：持つ/置く(K) → サイコロごと(X) → 跳ぶ(Space) → 押す・降りる(Shift) → 歩く
function humanMode() {
  if (grabHeld) { grabUsed = true; return shiftHeld || shiftToggle ? 'place' : 'grab'; } // Shift+K＋方向：その向きへ置く
  if (flipHeld || flipToggle) return 'flip';
  if (spaceHeld || jumpToggle) return 'jump';
  if (shiftHeld || shiftToggle) return 'special';
  return 'normal';
}
// 方向キーが押された時：操作中の生き物に動きを頼む（跳ぶ・サイコロごとは Shift で1マスだけ）。動けたら1回きりの釦を戻す
export function humanAct(screenDir) {
  if (!G.human) return;
  const mode = humanMode();
  // Shift を一緒に押すと 1マスだけ跳ぶ
  const short = (mode === 'jump' || mode === 'flip') && (shiftHeld || shiftToggle);
  const ok = act(G.human, screenToWorldDir(screenDir), mode, short ? 1 : 2);
  if (ok) clearOneShot();
}
// 1回だけ有効な釦（ジャンプ・サイコロごと）を、動けたら元に戻す（スマホの釦用）
function clearOneShot() {
  if (jumpToggle) { jumpToggle = false; $('jumpbtn').classList.remove('on'); }
  if (flipToggle) { flipToggle = false; $('flipbtn').classList.remove('on'); }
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
  if (e.key === 'Shift') shiftHeld = true;
  if (e.code === 'Space') { e.preventDefault(); spaceHeld = true; return; }
  if (e.code === 'KeyX') { flipHeld = true; return; }
  // K：向いている方のサイコロを持ち上げる／持っていれば投げる（K を押しながら方向でその向きへ）
  if (e.code === 'KeyK') { if (!e.repeat) { grabHeld = true; grabUsed = false; } return; }
  // J：その場で空中技（Shift+J：大技）
  if (e.code === 'KeyJ') { if (!e.repeat) humanTrick(e.shiftKey || shiftToggle); return; }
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
  if (e.key === 'Shift') shiftHeld = false;
  if (e.code === 'Space') spaceHeld = false;
  if (e.code === 'KeyX') flipHeld = false;
  if (e.code === 'KeyK') { if (grabHeld && !grabUsed && G.human) act(G.human, G.human.facing, e.shiftKey || shiftToggle ? 'place' : 'grab'); grabHeld = false; }
  if (e.code in KEYMAP) held.delete(KEYMAP[e.code]);
});
window.addEventListener('blur', () => { held.clear(); shiftHeld = spaceHeld = flipHeld = grabHeld = false; });
window.addEventListener('wheel', (e) => { if (G.state !== 'title') zoom(Math.sign(e.deltaY) * 1.5); }, { passive: true });
window.addEventListener('pointerdown', () => audio.init());

// 視点固定：盤面の真ん中を見たまま、全体が入る距離にする（回転・傾き・ズームはそのまま使える）
export const fixDist = () => Math.min(Math.max(45, N * 1.5), N * 1.15 + 6);
// 視点固定の切り替え（ゲーム中の 📌・G キー・設定のボタンから）
export function setCamFix(v, quiet = false) {
  settings.camFix = !!v; saveSettings();
  if (G.state !== 'title') cam.dist = settings.camFix ? fixDist() : 13;
  $('camfixbtn').classList.toggle('on', settings.camFix);
  if (!quiet) toast(settings.camFix ? '📌 視点固定' : '🎥 視点：生き物を追う');
  if ($('camfix')) $('camfix').value = settings.camFix ? 'fix' : 'follow';
}
// 視点固定／生き物を追う、の切り替え
function toggleCamFix() { setCamFix(!settings.camFix); }
// 視点を s×90度 回す（目標の角度 yawTarget を動かし、なめらかな追従は描画側）
function rotateCam(s) { cam.yawTarget = (Math.round(cam.yawTarget / (Math.PI / 2)) + s) * Math.PI / 2; }
// 視点の見下ろし角を d だけ変える（-0.6〜0.6 に制限）
function tiltCam(d) { cam.pitchAdj = THREE.MathUtils.clamp(cam.pitchAdj + d, -0.6, 0.6); }
// 拡大・縮小（距離の増減）。盤面が全部収まる距離より遠くへは引かない
function zoom(d) {
  if (G.state === 'pause') return; // 一時停止中は拡大縮小しない（ホイールで曲名や設定を操作しても視点が動かない）
  if (fitMode()) { cam.dist = THREE.MathUtils.clamp(Math.max(cam.dist, G.fitD) + d, G.fitD, G.fitD + 30); return; } // 全部収まる距離より近づかない
  cam.dist = THREE.MathUtils.clamp(cam.dist + d, 5, Math.max(5, boardDist()));
}
// 盤面全体（四隅）がいまの注視点・向きで画面に入る距離（これより遠くへは引かない）
const camPitchAt = (dist) => THREE.MathUtils.clamp(THREE.MathUtils.mapLinear(THREE.MathUtils.clamp(dist, 5, 30), 5, 30, 0.62, 1.05) + cam.pitchAdj, 0.12, 1.5);
// （上の計算の続き）盤面の四隅が画面に収まる距離を、数回の繰り返しで求める
function boardDist() {
  const h = N / 2 + 0.3, t = settings.camFix ? _fc.set(0, 0, 0) : cam.target;
  const tanV = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)), tanH = tanV * camera.aspect;
  let dist = 30;
  for (let it = 0; it < 3; it++) { // 距離で傾きが変わるので数回くり返して合わせる
    const pitch = camPitchAt(dist), cp = Math.cos(pitch);
    _fb.set(Math.sin(cam.yaw) * cp, Math.sin(pitch), Math.cos(cam.yaw) * cp);
    _fr.crossVectors(_UP, _fb).normalize(); _fu.crossVectors(_fb, _fr);
    let need = 5;
    for (const [x, z] of [[-h, -h], [h, -h], [-h, h], [h, h]]) {
      const rx = x - t.x, ry = -t.y, rz = z - t.z;
      const px = rx * _fr.x + ry * _fr.y + rz * _fr.z, py = rx * _fu.x + ry * _fu.y + rz * _fu.z, pz2 = rx * _fb.x + ry * _fb.y + rz * _fb.z;
      need = Math.max(need, Math.abs(px) / (tanH * 0.96) + pz2, Math.abs(py) / (tanV * 0.9) + pz2);
    }
    dist = need;
  }
  return dist;
}
// ---- 全体が収まる視点（チュートリアル・お題） ----
export const fitMode = () => !!(G.tut || G.pz) && G.state !== 'title';
const _fp = [], _UP = new THREE.Vector3(0, 1, 0), _fb = new THREE.Vector3(), _fr = new THREE.Vector3(), _fu = new THREE.Vector3(), _fc = new THREE.Vector3();
// 盤面の四隅・サイコロ・生き物の点が全部、画面（上のパネルと下の説明を除いた所）に入る中心と距離
export function fitView(yaw, pitch) {
  _fp.length = 0;
  const h = N / 2 + 0.3;
  for (const [x, z] of [[-h, -h], [h, -h], [-h, h], [h, h]]) _fp.push([x, 0, z]);
  for (const d of dice) {
    const x = worldX(d.x), z = worldZ(d.z), top = d.lv + Math.max(0, d.h);
    for (const ox of [-0.5, 0.5]) for (const oz of [-0.5, 0.5]) { _fp.push([x + ox, top, z + oz]); }
  }
  for (const c of creatures) { const p = c.mesh.position; _fp.push([p.x, p.y + 1.4, p.z]); }
  let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity, z0 = Infinity, z1 = -Infinity;
  for (const [x, y, z] of _fp) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); z0 = Math.min(z0, z); z1 = Math.max(z1, z); }
  _fc.set((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2);
  const cp = Math.cos(pitch);
  _fb.set(Math.sin(yaw) * cp, Math.sin(pitch), Math.cos(yaw) * cp); // 中心からカメラへ
  _fr.crossVectors(_UP, _fb).normalize(); _fu.crossVectors(_fb, _fr);
  const tanV = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)), tanH = tanV * camera.aspect;
  // 上のパネルと下の操作説明の分だけ使える高さを減らす
  const H = window.innerHeight;
  const pan = [$('tutpanel'), $('pzpanel')].find((e) => e && !e.classList.contains('hidden'));
  const top = pan ? pan.getBoundingClientRect().bottom + 8 : 10;
  const help = $('help'), bot = help && help.offsetParent ? H - help.getBoundingClientRect().top + 8 : 10; // 画面下の操作説明（3行）の上まで
  const yMax = 1 - 2 * top / H, yMin = -(1 - 2 * bot / H), xm = 0.94;
  // 使える範囲の真ん中（yMid）に中心が来るよう、画面の描く範囲をずらす（render で setViewOffset）
  const yMid = (yMax + yMin) / 2, yHalf = (yMax - yMin) / 2;
  let dist = 4;
  for (const [x, y, z] of _fp) {
    const rx = x - _fc.x, ry = y - _fc.y, rz = z - _fc.z;
    const px = rx * _fr.x + ry * _fr.y + rz * _fr.z, py = rx * _fu.x + ry * _fu.y + rz * _fu.z, pz2 = rx * _fb.x + ry * _fb.y + rz * _fb.z;
    // カメラからの奥行き = dist - pz2。|px| <= tanH*xm*(dist-pz2), |py - yMid*tanV*(dist-pz2)| <= yHalf*tanV*(dist-pz2)
    dist = Math.max(dist, Math.abs(px) / (tanH * xm) + pz2);
    dist = Math.max(dist, Math.abs(py) / (tanV * yHalf) + pz2);
  }
  return { center: _fc, dist, yMid };
}

// ---- マウス / タッチ：ドラッグで視点回転、クリックで移動 ----
const canvasEl = renderer.domElement;
const activePtrs = new Set();
export const ptr = { id: null, x0: 0, y0: 0, x: 0, y: 0, btn: 0, shift: false, dragging: false, t0: 0, moving: false };
const hover = { x: -1, y: -1, on: false };
const raycaster = new THREE.Raycaster();
const _plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
const _hit = new THREE.Vector3();
canvasEl.addEventListener('contextmenu', (e) => e.preventDefault());
canvasEl.addEventListener('mousedown', (e) => { if (e.button === 1) e.preventDefault(); });

// 画面上の点から、操作中の生き物に対する方向（ワールド）を求める
function pointerDir(sx, sy) {
  if (!G.human) return -1;
  const ndc = new THREE.Vector2((sx / window.innerWidth) * 2 - 1, -(sy / window.innerHeight) * 2 + 1);
  raycaster.setFromCamera(ndc, camera);
  _plane.constant = -G.human.mesh.position.y;
  if (!raycaster.ray.intersectPlane(_plane, _hit)) return -1;
  const dx = _hit.x - worldX(G.human.x), dz = _hit.z - worldZ(G.human.z);
  if (Math.max(Math.abs(dx), Math.abs(dz)) < 0.5) return -1;
  ptrDist = Math.max(Math.abs(dx), Math.abs(dz)) < 1.5 ? 1 : 2; // 隣のマスなら1マス、その先なら2マス
  return Math.abs(dx) > Math.abs(dz) ? (dx > 0 ? 1 : 3) : (dz > 0 ? 2 : 0);
}
let ptrDist = 2;
// マウス・タッチの操作：指している方向へ動く。ボタンや修飾キーで やり方（押す・跳ぶ・サイコロごと）を決める。隣のマスなら1マス、その先なら2マス
export function mouseAct() {
  if (!G.human || G.state !== 'play') return;
  const dir = pointerDir(ptr.x, ptr.y);
  if (dir < 0) return;
  let mode = 'normal';
  if (ptr.btn === 1 || flipHeld || flipToggle) mode = 'flip';
  else if (ptr.btn === 2 || jumpToggle || spaceHeld) mode = 'jump';
  else if (ptr.shift || shiftToggle || shiftHeld) mode = 'special';
  const short = (mode === 'jump' || mode === 'flip') && (ptrDist === 1 || shiftHeld || shiftToggle);
  if (act(G.human, dir, mode, short ? 1 : 2)) clearOneShot();
}
canvasEl.addEventListener('pointerdown', (e) => {
  activePtrs.add(e.pointerId);
  if (activePtrs.size > 1) { ptr.id = null; return; } // 2本指はピンチズーム
  Object.assign(ptr, { id: e.pointerId, x0: e.clientX, y0: e.clientY, x: e.clientX, y: e.clientY, btn: e.button,
    shift: e.shiftKey, dragging: false, t0: performance.now(), moving: false });
  canvasEl.setPointerCapture(e.pointerId);
});
canvasEl.addEventListener('pointermove', (e) => {
  hover.x = e.clientX; hover.y = e.clientY; hover.on = e.pointerType === 'mouse';
  if (e.pointerId !== ptr.id) return;
  const dx = e.clientX - ptr.x, dy = e.clientY - ptr.y;
  ptr.x = e.clientX; ptr.y = e.clientY;
  // 中ボタン・Ctrl+ドラッグ、または左ドラッグ（移動を始める前）で視点を回す
  if (!ptr.dragging && !ptr.moving && Math.hypot(ptr.x - ptr.x0, ptr.y - ptr.y0) > 8) ptr.dragging = true;
  if (ptr.dragging && G.state !== 'title') {
    cam.yawTarget -= dx * 0.008; cam.yaw = cam.yawTarget;
    tiltCam(dy * 0.006);
  }
});
// 指を離した・取り消された時：ドラッグでなければ、その場で1回動く
const ptrEnd = (e) => {
  activePtrs.delete(e.pointerId);
  if (e.pointerId !== ptr.id) return;
  if (!ptr.dragging && !ptr.moving && e.type === 'pointerup') mouseAct();
  ptr.id = null;
};
canvasEl.addEventListener('pointerup', ptrEnd);
canvasEl.addEventListener('pointercancel', ptrEnd);
canvasEl.addEventListener('pointerleave', (e) => { if (e.pointerType === 'mouse') hover.on = false; });

// マウスの指す方向に出す目印
const marker = new THREE.Mesh(new THREE.PlaneGeometry(0.92, 0.92),
  new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.35, depthWrite: false }));
marker.rotation.x = -Math.PI / 2; marker.renderOrder = 5; marker.visible = false;
scene.add(marker);
// マウスが指している方向のマスに出す目印（移動の先）を、毎フレーム更新する
export function updateMarker() {
  marker.visible = false;
  if (!G.human || G.state !== 'play' || !hover.on || ptr.dragging) return;
  const dir = pointerDir(hover.x, hover.y);
  if (dir < 0) return;
  const flip = flipHeld || flipToggle;
  const jump = flip || spaceHeld || jumpToggle;
  const short = ptrDist === 1 || shiftHeld || shiftToggle;
  const k = jump && !short && at(G.human.x, G.human.z) ? 2 : 1;
  const tx = G.human.x + DIRS[dir][0] * k, tz = G.human.z + DIRS[dir][1] * k;
  if (!inBounds(tx, tz)) return;
  marker.position.set(worldX(tx), surfaceY(tx, tz) + 0.02, worldZ(tz));
  marker.material.color.set(flip ? 0xff8fd0 : jump ? 0x7fd4ff : (shiftHeld || shiftToggle) ? 0xffb35a : 0xffffff);
  marker.visible = true;
}

document.querySelectorAll('#pad [data-dir]').forEach((b) => {
  const d = Number(b.dataset.dir);
  const down = (e) => { e.preventDefault(); held.set(d, performance.now()); humanAct(d); };
  const up = (e) => { e.preventDefault(); held.delete(d); };
  b.addEventListener('pointerdown', down);
  for (const ev of ['pointerup', 'pointerleave', 'pointercancel']) b.addEventListener(ev, up);
});
$('shiftbtn').addEventListener('pointerdown', (e) => { e.preventDefault(); shiftToggle = !shiftToggle; $('shiftbtn').classList.toggle('on', shiftToggle); });
$('jumpbtn').addEventListener('pointerdown', (e) => { e.preventDefault(); jumpToggle = !jumpToggle; $('jumpbtn').classList.toggle('on', jumpToggle); });
$('grabbtn').addEventListener('pointerdown', (e) => { e.preventDefault(); if (G.human) act(G.human, G.human.facing, 'grab'); });
$('placebtn').addEventListener('pointerdown', (e) => { e.preventDefault(); if (G.human) act(G.human, G.human.facing, 'place'); });
$('trickbtn').addEventListener('pointerdown', (e) => { e.preventDefault(); humanTrick(shiftToggle); });
$('flipbtn').addEventListener('pointerdown', (e) => { e.preventDefault(); flipToggle = !flipToggle; $('flipbtn').classList.toggle('on', flipToggle); });
$('rotL').addEventListener('pointerdown', (e) => { e.preventDefault(); rotateCam(-1); });
$('camfixbtn').addEventListener('pointerdown', (e) => { e.preventDefault(); toggleCamFix(); });
$('rotR').addEventListener('pointerdown', (e) => { e.preventDefault(); rotateCam(1); });
$('pausebtn').addEventListener('pointerdown', (e) => { e.preventDefault(); togglePause(); });
let pinch = null;
renderer.domElement.addEventListener('touchstart', (e) => {
  if (e.touches.length === 2) pinch = Math.hypot(e.touches[0].clientX - e.touches[1].clientX, e.touches[0].clientY - e.touches[1].clientY);
}, { passive: true });
renderer.domElement.addEventListener('touchmove', (e) => {
  if (e.touches.length === 2 && pinch) {
    const d = Math.hypot(e.touches[0].clientX - e.touches[1].clientX, e.touches[0].clientY - e.touches[1].clientY);
    zoom((pinch - d) * 0.05); pinch = d;
  }
}, { passive: true });

// 下の操作説明を出す／しまう（H キー・右下の釦）。どちらにしたかは覚えておく
const HELP_KEY = 'korokoro-help';
// 操作説明の表示・非表示
function setHelp(on) {
  document.body.classList.toggle('nohelp', !on);
  $('helpbtn').textContent = on ? '⌨ しまう' : '⌨ 操作説明';
  try { localStorage.setItem(HELP_KEY, on ? '1' : '0'); } catch (e) { /* 保存できなくても表示は切り替える */ }
}
// 操作説明の切り替え
function toggleHelp() { setHelp(document.body.classList.contains('nohelp')); }
$('helpbtn').addEventListener('click', (e) => { toggleHelp(); e.currentTarget.blur(); });
setHelp((() => { try { return localStorage.getItem(HELP_KEY) !== '0'; } catch (e) { return true; } })());
