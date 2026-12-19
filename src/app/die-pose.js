// サイコロの今の位置・向き・大きさ（動いている最中の形も含む）。描くときと、行動の始めに使う
import * as THREE from '../../vendor/three.module.min.js';
import { HOLD_Y } from '../game/constants.js';
import { ease } from '../game/ease.js';
import { worldX, worldZ } from '../game/board.js';
import { view } from './view.js';

const _v2 = new THREE.Vector3(), _qr = new THREE.Quaternion(), _qt = new THREE.Quaternion();

// 位置と向きを求め、拡大率を返す
export function diePose(d, pos, quat) {
  const a = d.anim;
  if (a && a.type === 'held') {
    // 持ち上げる途中は隣のマスから頭の上へ、その後は生き物の頭の上
    const m = a.by.mesh.position, k = ease(Math.min(a.t, 1));
    _v2.set(m.x, m.y + HOLD_Y + 0.35, m.z);
    pos.lerpVectors(a.p0, _v2, k);
    pos.y += Math.sin(Math.PI * k) * 0.3;
    quat.copy(d.q);
    return 1 - 0.2 * k;
  }
  if (a && a.type === 'flip') {
    const k = Math.min(a.t, 1);
    _qr.setFromAxisAngle(a.axis, ease(k) * a.angle);
    if (a.twist) _qr.multiply(_qt.setFromAxisAngle(a.twAxis, ease(k) * a.twist));
    quat.copy(_qr).multiply(a.q0);
    pos.lerpVectors(a.p0, a.p1, k);
    pos.y += Math.sin(Math.PI * k) * a.arc;
    return 1;
  }
  if (a && a.type === 'fall') {
    const k = Math.min(a.t, 1);
    quat.copy(d.q);
    pos.set(worldX(d.x), THREE.MathUtils.lerp(a.y0, d.lv + 0.5, k * k), worldZ(d.z));
    return 1;
  }
  if (d.lv > 0 && d.state === 'sinking') {
    // 積んだ上のサイコロは縮みながら消える
    const sc = Math.max(0.02, d.h);
    quat.copy(d.q);
    pos.set(worldX(d.x), d.lv + sc * 0.5, worldZ(d.z));
    return sc;
  }
  if (a && a.type === 'roll') {
    _qr.setFromAxisAngle(a.axis, ease(Math.min(a.t, 1)) * Math.PI / 2);
    quat.copy(_qr).multiply(a.q0);
    pos.copy(a.off).applyQuaternion(_qr).add(a.pivot);
    return 1;
  } else if (a && a.type === 'slide') {
    const k = Math.min(a.t, 1), t = a.dist > 1 ? 1 - Math.pow(1 - k, 2) : ease(k);
    quat.copy(d.q);
    pos.set(THREE.MathUtils.lerp(worldX(a.fx), worldX(d.x), t), d.lv + 0.5, THREE.MathUtils.lerp(worldZ(a.fz), worldZ(d.z), t));
    if (a.dist > 1 && k < 1 && Math.random() < 0.25) view.fx.spark(pos.x, 0.05, pos.z, 0, 0.6, 0, 0xf2ead8, 0.3, 0.4, 0);
  } else {
    quat.copy(d.q);
    pos.set(worldX(d.x), d.lv + d.h - 0.5, worldZ(d.z));
  }
  return 1;
}
