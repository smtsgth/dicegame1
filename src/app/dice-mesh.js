// サイコロ全部を 1 回で描く入れ物（InstancedMesh）と、毎フレームの位置・向き・色の書き込み
import * as THREE from '../../vendor/three.module.min.js';
import { PIP_COLORS } from '../game/constants.js';
import { settings } from '../game/settings.js';
import { dice, worldX, worldZ } from '../game/board.js';
import { G } from './state.js';
import { diceGeo, diceMat, fx, scene } from './core.js';
import { diePose } from './die-pose.js';

const _pos = new THREE.Vector3(), _quat = new THREE.Quaternion();
const _col = new THREE.Color(), _white = new THREE.Color(1, 1, 1);
const _pipCols = Object.fromEntries(Object.entries(PIP_COLORS).map(([k, v]) => [k, new THREE.Color(v)]));

// 全サイコロを1回で描く入れ物（InstancedMesh）を、cap 個ぶんの大きさで作る（足りなくなったら render が作り直す）
export function makeDiceMesh(cap) {
  if (G.diceMesh) { scene.remove(G.diceMesh); G.diceMesh.dispose(); }
  G.diceMesh = new THREE.InstancedMesh(diceGeo, diceMat, cap);
  G.diceMesh.castShadow = true; G.diceMesh.receiveShadow = true;
  G.diceMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  G.diceMesh.setColorAt(0, new THREE.Color(1, 1, 1));
  G.diceMesh.instanceColor.setUsage(THREE.DynamicDrawUsage);
  G.diceMesh.frustumCulled = false;
  G.diceMesh.userData.cap = cap;
  scene.add(G.diceMesh);
}

// サイコロ全部を 1 つの InstancedMesh に書き出す（変わった所だけ GPU へ送る）
// clockT：始まってからの秒数（沈むサイコロの点滅に使う）
export function updateDiceMesh(dt, clockT) {
  if (G.diceMesh) {
    let i = 0;
    // 行列と色は配列へ直接書く（Matrix4.compose と同じ式。大きさは3方向とも同じ）
    // 前のフレームと位置・向き・大きさ・色が同じサイコロは書かず、変わった所だけを GPU へ送る
    const mesh = G.diceMesh, ud = mesh.userData;
    const ma = mesh.instanceMatrix.array, ca = mesh.instanceColor.array;
    if (!ud.prev || ud.prev.length < ud.cap * 11) ud.prev = new Float64Array(ud.cap * 11).fill(NaN);
    const pv = ud.prev;
    const im = mesh.instanceMatrix, ic = mesh.instanceColor;
    im.clearUpdateRanges(); ic.clearUpdateRanges();
    let runS = -1, runE = -1; // 送る範囲（変わったサイコロの番号。近いものはまとめる）
    const flush = () => { if (runS >= 0) { im.addUpdateRange(runS * 16, (runE - runS + 1) * 16); ic.addUpdateRange(runS * 3, (runE - runS + 1) * 3); } };
    for (const d of dice) {
      let s, x, y, z, w, px, py, pz, cr, cg, cb;
      if (!d.anim && d.state !== 'sinking') {
        // 止まっているサイコロ（ほとんどがこれ）：diePose の最後の場合と同じ式で、関数を通さずに求める
        const q = d.q;
        x = q.x; y = q.y; z = q.z; w = q.w; s = 1;
        px = worldX(d.x); py = d.lv + d.h - 0.5; pz = worldZ(d.z);
        if (d.state === 'rising') { cr = 0.7; cg = 0.72; cb = 0.8; } else { cr = 1; cg = 1; cb = 1; }
      } else {
        s = diePose(d, _pos, _quat);
        if (d.state === 'sinking') {
          const pulse = 0.5 + 0.5 * Math.sin(clockT * 10 + d.x + d.z);
          _col.copy(_pipCols[d.top]).lerp(_white, 0.55).multiplyScalar(1.0 + pulse * 0.35 + Math.min(d.chain, 5) * 0.05);
          if (Math.random() < dt * (settings.fxLevel === 'calm' ? 1 : 3)) fx.rise(new THREE.Vector3(worldX(d.x), d.h, worldZ(d.z)), _pipCols[d.top]);
        } else if (d.state === 'rising') {
          _col.setRGB(0.7, 0.72, 0.8);
        } else _col.setRGB(1, 1, 1);
        x = _quat.x; y = _quat.y; z = _quat.z; w = _quat.w;
        px = _pos.x; py = _pos.y; pz = _pos.z; cr = _col.r; cg = _col.g; cb = _col.b;
      }
      const p = i * 11;
      if (pv[p] !== x || pv[p + 1] !== y || pv[p + 2] !== z || pv[p + 3] !== w || pv[p + 4] !== s || pv[p + 5] !== px || pv[p + 6] !== py || pv[p + 7] !== pz ||
        pv[p + 8] !== cr || pv[p + 9] !== cg || pv[p + 10] !== cb) {
        pv[p] = x; pv[p + 1] = y; pv[p + 2] = z; pv[p + 3] = w; pv[p + 4] = s; pv[p + 5] = px; pv[p + 6] = py; pv[p + 7] = pz;
        pv[p + 8] = cr; pv[p + 9] = cg; pv[p + 10] = cb;
        const x2 = x + x, y2 = y + y, z2 = z + z, xx = x * x2, xy = x * y2, xz = x * z2, yy = y * y2, yz = y * z2, zz = z * z2, wx = w * x2, wy = w * y2, wz = w * z2;
        const o = i * 16;
        ma[o] = (1 - (yy + zz)) * s; ma[o + 1] = (xy + wz) * s; ma[o + 2] = (xz - wy) * s; ma[o + 3] = 0;
        ma[o + 4] = (xy - wz) * s; ma[o + 5] = (1 - (xx + zz)) * s; ma[o + 6] = (yz + wx) * s; ma[o + 7] = 0;
        ma[o + 8] = (xz + wy) * s; ma[o + 9] = (yz - wx) * s; ma[o + 10] = (1 - (xx + yy)) * s; ma[o + 11] = 0;
        ma[o + 12] = px; ma[o + 13] = py; ma[o + 14] = pz; ma[o + 15] = 1;
        ca[i * 3] = cr; ca[i * 3 + 1] = cg; ca[i * 3 + 2] = cb;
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
}
