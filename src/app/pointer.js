// マウス・タッチ：ドラッグで視点回転、クリックで移動、2本指で拡大縮小、指している先の目印
import * as THREE from '../../vendor/three.module.min.js';
import { DRAG } from '../data/camera.js';
import { MARKER, MARKER_COLORS } from '../data/display.js';
import { DIRS } from '../game/constants.js';
import { at, inBounds, surfaceY, worldX, worldZ } from '../game/board.js';
import { G } from './state.js';
import { cam, camera, renderer, scene } from './core.js';
import { act } from './actions.js';
import { tiltCam, zoom } from './camera.js';
import { clearOneShot, mods } from './input-state.js';

// ---- マウス / タッチ：ドラッグで視点回転、クリックで移動 ----
const canvasEl = renderer.domElement;
const activePtrs = new Set(); // 今触れている指（2本ならつまむ操作）
export const ptr = { id: null, x0: 0, y0: 0, x: 0, y: 0, btn: 0, shift: false, dragging: false, t0: 0, moving: false }; // 押し始めの位置・今の位置・ボタン・始まった時刻・視点を回しているか など
const hover = { x: -1, y: -1, on: false }; // 押していないマウスの位置（行き先の印に使う）
// 画面の点の先が、自分の足元の高さの水平な面 _plane のどこに当たるか（_hit）を調べる道具
const raycaster = new THREE.Raycaster();
// 床の高さの平らな面と、指した所がそこに当たる点（使い回す）
const _plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
const _hit = new THREE.Vector3();
canvasEl.addEventListener('contextmenu', (e) => e.preventDefault());
canvasEl.addEventListener('mousedown', (e) => { if (e.button === 1) e.preventDefault(); });

// 画面上の点から、操作中の生き物に対する方向（ワールド）を求める
function pointerDir(sx, sy) {
  if (!G.human) return -1;
  // 画面の点を -1〜1 に直す（縦は上がプラス）
  const ndc = new THREE.Vector2((sx / window.innerWidth) * 2 - 1, -(sy / window.innerHeight) * 2 + 1);
  raycaster.setFromCamera(ndc, camera);
  _plane.constant = -G.human.mesh.position.y;
  if (!raycaster.ray.intersectPlane(_plane, _hit)) return -1;
  // 自分から見てどちらへ何マス離れているか
  const dx = _hit.x - worldX(G.human.x), dz = _hit.z - worldZ(G.human.z);
  if (Math.max(Math.abs(dx), Math.abs(dz)) < 0.5) return -1;
  ptrDist = Math.max(Math.abs(dx), Math.abs(dz)) < 1.5 ? 1 : 2; // 隣のマスなら1マス、その先なら2マス
  return Math.abs(dx) > Math.abs(dz) ? (dx > 0 ? 1 : 3) : (dz > 0 ? 2 : 0);
}
let ptrDist = 2; // 指した所が隣のマスなら 1、その先なら 2
// 修飾キー（押している間）か画面の釦（切り替え）で、いま選ばれているやり方
const wantFlip = () => mods.flipHeld || mods.flipToggle, wantJump = () => mods.spaceHeld || mods.jumpToggle, wantShift = () => mods.shiftHeld || mods.shiftToggle;
// 押したボタンと修飾キーから、動きのやり方を決める：中ボタン サイコロごと／右ボタン 跳ぶ／Shift 押す・降りる
function pointerMode() {
  if (ptr.btn === 1 || wantFlip()) return 'flip';
  if (ptr.btn === 2 || wantJump()) return 'jump';
  return ptr.shift || wantShift() ? 'special' : 'normal';
}
// マウス・タッチの操作：指している方向へ動く。跳ぶ・サイコロごとは、隣のマスなら1マス、その先なら2マス
export function mouseAct() {
  if (!G.human || G.state !== 'play') return;
  // 指した向きへ動く
  const dir = pointerDir(ptr.x, ptr.y);
  if (dir < 0) return;
  const mode = pointerMode(), short = (mode === 'jump' || mode === 'flip') && (ptrDist === 1 || wantShift());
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
  // 前からの指の動き。押し始めから 8 ピクセルを超えたら、視点を回す操作とみなす
  const dx = e.clientX - ptr.x, dy = e.clientY - ptr.y;
  ptr.x = e.clientX; ptr.y = e.clientY;
  // 中ボタン・Ctrl+ドラッグ、または左ドラッグ（移動を始める前）で視点を回す
  if (!ptr.dragging && !ptr.moving && Math.hypot(ptr.x - ptr.x0, ptr.y - ptr.y0) > DRAG.start) ptr.dragging = true;
  if (ptr.dragging && G.state !== 'title') {
    cam.yawTarget -= dx * DRAG.yaw; cam.yaw = cam.yawTarget;
    tiltCam(dy * DRAG.tilt);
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
const marker = new THREE.Mesh(new THREE.PlaneGeometry(MARKER.size, MARKER.size),
  new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: MARKER.alpha, depthWrite: false }));
marker.rotation.x = -Math.PI / 2; marker.renderOrder = 5; marker.visible = false;
scene.add(marker);
// いま押したら、どの動きになるか：目印の色と、2マス先へ行くか（サイコロの上から跳ぶ時だけ）
function markerKind() {
  const flip = wantFlip(), jump = flip || wantJump(), shift = wantShift();
  const far = jump && ptrDist !== 1 && !shift && !!at(G.human.x, G.human.z);
  return { color: MARKER_COLORS[flip ? 'flip' : jump ? 'jump' : shift ? 'shift' : 'move'], far };
}
// マウスが指している方向のマスに出す目印（移動の先）を、毎フレーム更新する
export function updateMarker() {
  marker.visible = false;
  if (!G.human || G.state !== 'play' || !hover.on || ptr.dragging) return;
  const dir = pointerDir(hover.x, hover.y);
  if (dir < 0) return;
  // 行き先のマスを求める（k：何マス先か）。盤の外なら出さない
  const { color, far } = markerKind(), k = far ? 2 : 1;
  const tx = G.human.x + DIRS[dir][0] * k, tz = G.human.z + DIRS[dir][1] * k;
  if (!inBounds(tx, tz)) return;
  // そのマスのいちばん上の面から、少しだけ浮かせて置く
  marker.position.set(worldX(tx), surfaceY(tx, tz) + MARKER.lift, worldZ(tz));
  marker.material.color.set(color);
  marker.visible = true;
}

// 2本指の間の長さ
const fingerGap = ([a, b]) => Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY);
let pinch = null; // つまむ操作の、始まりの指の間隔と距離
renderer.domElement.addEventListener('touchstart', (e) => {
  if (e.touches.length === 2) pinch = fingerGap(e.touches);
}, { passive: true });
renderer.domElement.addEventListener('touchmove', (e) => {
  if (e.touches.length === 2 && pinch) {
    const d = fingerGap(e.touches);
    zoom((pinch - d) * DRAG.pinch); pinch = d;
  }
}, { passive: true });
