// サイコロの向き（クォータニオン）と目：上の目・各方向の目・ランダムな向き・90°刻みへのそろえ
import * as THREE from '../../vendor/three.module.min.js';
import { rand } from './rng.js';

export const FACES = [
  { n: new THREE.Vector3(1, 0, 0), v: 3 },
  { n: new THREE.Vector3(-1, 0, 0), v: 4 },
  { n: new THREE.Vector3(0, 1, 0), v: 1 },
  { n: new THREE.Vector3(0, -1, 0), v: 6 },
  { n: new THREE.Vector3(0, 0, 1), v: 2 },
  { n: new THREE.Vector3(0, 0, -1), v: 5 },
];
const _v = new THREE.Vector3();
export function topValue(q) {
  for (const f of FACES) { _v.copy(f.n).applyQuaternion(q); if (_v.y > 0.5) return f.v; }
  return 1;
}
export function faceToward(q, dx, dz) {
  for (const f of FACES) { _v.copy(f.n).applyQuaternion(q); if (_v.x * dx + _v.z * dz > 0.5) return f.v; }
  return 0;
}
export function faces(d) {
  return { t: d.top, b: 7 - d.top, n: faceToward(d.q, 0, -1), s: faceToward(d.q, 0, 1), e: faceToward(d.q, 1, 0), w: faceToward(d.q, -1, 0) };
}
const _m = new THREE.Matrix4();
export function snapQuat(q) {
  _m.makeRotationFromQuaternion(q);
  const e = _m.elements;
  for (let i = 0; i < 16; i++) e[i] = Math.round(e[i]);
  return q.setFromRotationMatrix(_m).normalize();
}
const AXES = [new THREE.Vector3(1, 0, 0), new THREE.Vector3(0, 1, 0), new THREE.Vector3(0, 0, 1)];
export function randomQuat() {
  const q = new THREE.Quaternion(), r = new THREE.Quaternion();
  for (let i = 0; i < 8; i++) {
    r.setFromAxisAngle(AXES[Math.floor(rand() * 3)], (Math.PI / 2) * (1 + Math.floor(rand() * 3)));
    q.premultiply(r);
  }
  return snapQuat(q);
}
