// サイコロの向き（クォータニオン）と目：上の目・各方向の目・ランダムな向き・90°刻みへのそろえ
import * as THREE from '../../vendor/three.module.min.js';
import { rand } from './rng.js';

// サイコロの面：n は「サイコロ自身の座標での、その面の外向きの向き」、v はその面の目。向い合う面の目の和は 7
export const FACES = [
  { n: new THREE.Vector3(1, 0, 0), v: 3 },
  { n: new THREE.Vector3(-1, 0, 0), v: 4 },
  { n: new THREE.Vector3(0, 1, 0), v: 1 },
  { n: new THREE.Vector3(0, -1, 0), v: 6 },
  { n: new THREE.Vector3(0, 0, 1), v: 2 },
  { n: new THREE.Vector3(0, 0, -1), v: 5 },
];
const _v = new THREE.Vector3();
// 向き q のサイコロの、上（+y）を向いている面の目
export function topValue(q) {
  for (const f of FACES) { _v.copy(f.n).applyQuaternion(q); if (_v.y > 0.5) return f.v; }
  return 1;
}
// 向き q のサイコロの、水平の向き (dx,dz) を向いている面の目（どの面も向いていなければ 0）
export function faceToward(q, dx, dz) {
  for (const f of FACES) { _v.copy(f.n).applyQuaternion(q); if (_v.x * dx + _v.z * dz > 0.5) return f.v; }
  return 0;
}
// サイコロ d の6面の目：t 上・b 下・n 奥・s 手前・e 右・w 左（CPU の思考とニューラルの観測で使う）
export function faces(d) {
  return { t: d.top, b: 7 - d.top, n: faceToward(d.q, 0, -1), s: faceToward(d.q, 0, 1), e: faceToward(d.q, 1, 0), w: faceToward(d.q, -1, 0) };
}
// 転がし中・サイコロごと跳んでいる途中のサイコロが、着いた時の面（回し方は app/update.js の finishAnim と同じ）。
// それ以外の動きと、投げたサイコロ（出る目が読めない）は、今の面
export function landingFaces(d) {
  const A = d.anim;
  if (!A || (A.type !== 'roll' && A.type !== 'flip') || A.twist !== undefined) return faces(d);
  const q = new THREE.Quaternion().setFromAxisAngle(A.axis, A.type === 'flip' ? A.angle : Math.PI / 2);
  snapQuat(q.multiply(A.q0));
  return faces({ top: topValue(q), q });
}
const _m = new THREE.Matrix4();
// 向きを 90 度刻みにそろえる（回転行列の各成分を 0/±1 に丸める。転がしたあとの誤差をためないため）
export function snapQuat(q) {
  _m.makeRotationFromQuaternion(q);
  const e = _m.elements;
  for (let i = 0; i < 16; i++) e[i] = Math.round(e[i]);
  return q.setFromRotationMatrix(_m).normalize();
}
const AXES = [new THREE.Vector3(1, 0, 0), new THREE.Vector3(0, 1, 0), new THREE.Vector3(0, 0, 1)];
// ランダムな向き：90 度の回転を 8 回重ねる。乱数は rng.js（種を決めれば同じ向きになる）
export function randomQuat() {
  const q = new THREE.Quaternion(), r = new THREE.Quaternion();
  for (let i = 0; i < 8; i++) {
    r.setFromAxisAngle(AXES[Math.floor(rand() * 3)], (Math.PI / 2) * (1 + Math.floor(rand() * 3)));
    q.premultiply(r);
  }
  return snapQuat(q);
}
