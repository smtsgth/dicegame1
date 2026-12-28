// サイコロ全部を 1 回で描く入れ物（InstancedMesh）と、毎フレームの位置・向き・色の書き込み
import * as THREE from '../../vendor/three.module.min.js';
import { DICE_LOOK } from '../data/display.js';
import { PIP_COLORS } from '../game/constants.js';
import { settings } from '../game/settings.js';
import { dice, worldX, worldZ } from '../game/board.js';
import { G } from './state.js';
import { diceGeo, diceMat, fx, scene } from './core.js';
import { diePose } from './die-pose.js';

// 使い回す入れ物（毎コマ作ると、片付けで画面が止まりやすくなる）
const _pos = new THREE.Vector3(), _quat = new THREE.Quaternion();
const _col = new THREE.Color(), _white = new THREE.Color(1, 1, 1); // 色の計算用・まっ白
const _pipCols = Object.fromEntries(Object.entries(PIP_COLORS).map(([k, v]) => [k, new THREE.Color(v)])); // 目の色を three.js の色にしたもの

const RISING = DICE_LOOK.rising; // 出てくる途中の色

// サイコロの入れ物を捨てる
export function dropDiceMesh() { if (G.diceMesh) { scene.remove(G.diceMesh); G.diceMesh.dispose(); } }
// 全サイコロを1回で描く入れ物（InstancedMesh）を、cap 個ぶんの大きさで作る（足りなくなったら render が作り直す）
export function makeDiceMesh(cap) {
  dropDiceMesh();
  G.diceMesh = new THREE.InstancedMesh(diceGeo, diceMat, cap);
  G.diceMesh.castShadow = true; G.diceMesh.receiveShadow = true;
  G.diceMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  G.diceMesh.setColorAt(0, new THREE.Color(1, 1, 1));
  G.diceMesh.instanceColor.setUsage(THREE.DynamicDrawUsage);
  G.diceMesh.frustumCulled = false;
  G.diceMesh.userData.cap = cap;
  scene.add(G.diceMesh);
}

// 1 個ぶんの描く値：向き x,y,z,w・大きさ s・位置 px,py,pz・色 r,g,b（使い回す）
const VALS = 11, _v = new Float64Array(VALS);
const setVals = (q, s, px, py, pz, r, g, b) => { _v[0] = q.x; _v[1] = q.y; _v[2] = q.z; _v[3] = q.w; _v[4] = s; _v[5] = px; _v[6] = py; _v[7] = pz; _v[8] = r; _v[9] = g; _v[10] = b; }; // 1個ぶんの見た目（向き4・大きさ・位置3・色3）を _v に並べる
// サイコロ d の描く値を _v に入れる。沈み中のものからは、ときどき光の粒が昇る
function readDie(d, dt, clockT) {
  const rising = d.state === 'rising', sinking = d.state === 'sinking';
  // 出てくる途中は少し暗い灰色
  let r = 1, g = 1, b = 1; if (rising) [r, g, b] = RISING;
  // 止まっているサイコロ（ほとんどがこれ）：diePose の最後の場合と同じ式で、関数を通さずに求める
  if (!d.anim && !sinking) { setVals(d.q, 1, worldX(d.x), d.lv + d.h - 0.5, worldZ(d.z), r, g, b); return; }
  const s = diePose(d, _pos, _quat);
  if (sinking) {
    const L = DICE_LOOK.sinking, pulse = 0.5 + 0.5 * Math.sin(clockT * L.rate + d.x + d.z);
    _col.copy(_pipCols[d.top]).lerp(_white, L.white).multiplyScalar(1.0 + pulse * L.pulse + Math.min(d.chain, L.max) * L.chain);
    if (Math.random() < dt * L.sparks[settings.fxLevel === 'calm' ? 'calm' : 'normal']) fx.rise(new THREE.Vector3(worldX(d.x), d.h, worldZ(d.z)), _pipCols[d.top]);
    ({ r, g, b } = _col);
  }
  setVals(_quat, s, _pos.x, _pos.y, _pos.z, r, g, b);
}
// 前のフレームの値 pv（i 個目）と _v が違えば、pv を書き換えて true
function changed(pv, i) {
  const p = i * VALS; let k = 0;
  while (k < VALS && pv[p + k] === _v[k]) k++;
  if (k === VALS) return false;
  for (; k < VALS; k++) pv[p + k] = _v[k];
  return true;
}
// _v の値を、i 個目の行列 ma と色 ca の配列へ直接書く（Matrix4.compose と同じ式。大きさは3方向とも同じ）
function writeDie(ma, ca, i) {
  // 向き・大きさ・位置から、4×4 の行列を直接書く（関数を呼ぶより速い）
  const x = _v[0], y = _v[1], z = _v[2], w = _v[3], s = _v[4], o = i * 16;
  const x2 = x + x, y2 = y + y, z2 = z + z, xx = x * x2, xy = x * y2, xz = x * z2, yy = y * y2, yz = y * z2, zz = z * z2, wx = w * x2, wy = w * y2, wz = w * z2;
  ma[o] = (1 - (yy + zz)) * s; ma[o + 1] = (xy + wz) * s; ma[o + 2] = (xz - wy) * s; ma[o + 3] = 0;
  ma[o + 4] = (xy - wz) * s; ma[o + 5] = (1 - (xx + zz)) * s; ma[o + 6] = (yz + wx) * s; ma[o + 7] = 0;
  ma[o + 8] = (xz + wy) * s; ma[o + 9] = (yz - wx) * s; ma[o + 10] = (1 - (xx + yy)) * s; ma[o + 11] = 0;
  ma[o + 12] = _v[5]; ma[o + 13] = _v[6]; ma[o + 14] = _v[7]; ma[o + 15] = 1;
  ca[i * 3] = _v[8]; ca[i * 3 + 1] = _v[9]; ca[i * 3 + 2] = _v[10];
}
// サイコロ全部を 1 つの InstancedMesh に書き出す。前のフレームと同じサイコロは書かず、変わった所だけを GPU へ送る
// clockT：始まってからの秒数（沈むサイコロの点滅に使う）
export function updateDiceMesh(dt, clockT) {
  const mesh = G.diceMesh; if (!mesh) return;
  const ud = mesh.userData, im = mesh.instanceMatrix, ic = mesh.instanceColor;
  if (!ud.prev || ud.prev.length < ud.cap * VALS) ud.prev = new Float64Array(ud.cap * VALS).fill(NaN);
  im.clearUpdateRanges(); ic.clearUpdateRanges();
  let i = 0, runS = -1, runE = -1; // runS〜runE：送る範囲（変わったサイコロの番号。近いものはまとめる）
  const flush = () => { if (runS >= 0) { im.addUpdateRange(runS * 16, (runE - runS + 1) * 16); ic.addUpdateRange(runS * 3, (runE - runS + 1) * 3); } }; // たまった範囲（runS〜runE）を「変わった所」として GPU に知らせる
  for (const d of dice) {
    readDie(d, dt, clockT);
    // 前のコマと同じサイコロは書かない
    if (changed(ud.prev, i)) {
      writeDie(im.array, ic.array, i);
      // 変わったものどうしが離れていたら、範囲を分ける
      if (runS >= 0 && i - runE > 32) { flush(); runS = -1; }
      if (runS < 0) runS = i;
      runE = i;
    }
    i++;
  }
  flush();
  mesh.count = i;
  if (runS >= 0) { im.needsUpdate = true; ic.needsUpdate = true; }
}
