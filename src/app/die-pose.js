// サイコロの今の位置・向き・大きさ（動いている最中の形も含む）。描くときと、行動の始めに使う
import * as THREE from '../../vendor/three.module.min.js';
import { DIE_POSE } from '../data/motion.js';
import { HOLD_Y } from '../game/constants.js';
import { ease } from '../game/ease.js';
import { worldX, worldZ } from '../game/board.js';
import { view } from './view.js';

const _v2 = new THREE.Vector3(), _qr = new THREE.Quaternion(), _qt = new THREE.Quaternion(); // 使い回す計算用の入れ物

const S = DIE_POSE.spark;

// 動きの種類ごとの形（位置と向きを書き込み、拡大率を返す）
const POSE = {
  // 持ち上げ：足元から、持つ生き物の頭の上へ。持っている間は少し小さい
  held(d, a, pos, quat) {
    // 持ち上げる途中は隣のマスから頭の上へ、その後は生き物の頭の上
    const m = a.by.mesh.position, k = ease(Math.min(a.t, 1));
    _v2.set(m.x, m.y + HOLD_Y + DIE_POSE.held.over, m.z);
    pos.lerpVectors(a.p0, _v2, k);
    pos.y += Math.sin(Math.PI * k) * DIE_POSE.held.arc;
    quat.copy(d.q);
    return 1 - DIE_POSE.held.shrink * k;
  },
  // サイコロごとジャンプ・投げ：弧を描きながら回る（ひねり twist があれば足す）
  flip(d, a, pos, quat) {
    const k = Math.min(a.t, 1);
    _qr.setFromAxisAngle(a.axis, ease(k) * a.angle);
    if (a.twist) _qr.multiply(_qt.setFromAxisAngle(a.twAxis, ease(k) * a.twist));
    quat.copy(_qr).multiply(a.q0);
    pos.lerpVectors(a.p0, a.p1, k);
    pos.y += Math.sin(Math.PI * k) * a.arc;
    return 1;
  },
  // 下のサイコロが消えて落ちる：だんだん速く
  fall(d, a, pos, quat) {
    const k = Math.min(a.t, 1);
    quat.copy(d.q);
    pos.set(worldX(d.x), THREE.MathUtils.lerp(a.y0, d.lv + 0.5, k * k), worldZ(d.z));
    return 1;
  },
  // 転がす：底の辺（pivot）を軸に 90 度回す
  roll(d, a, pos, quat) {
    _qr.setFromAxisAngle(a.axis, ease(Math.min(a.t, 1)) * Math.PI / 2);
    quat.copy(_qr).multiply(a.q0);
    pos.copy(a.off).applyQuaternion(_qr).add(a.pivot);
    return 1;
  },
  // すべる：1マスは押した感じ、長くすべるときは最初が速くてだんだん止まる
  slide(d, a, pos, quat) {
    const k = Math.min(a.t, 1), t = a.dist > 1 ? 1 - Math.pow(1 - k, 2) : ease(k);
    quat.copy(d.q);
    pos.set(THREE.MathUtils.lerp(worldX(a.fx), worldX(d.x), t), d.lv + 0.5, THREE.MathUtils.lerp(worldZ(a.fz), worldZ(d.z), t));
    // 長くすべる間は、ときどき火花を出す
    if (a.dist > 1 && k < 1 && Math.random() < S.rate) view.fx.spark(pos.x, S.y, pos.z, 0, S.up, 0, S.color, S.size, S.life, 0);
    return 1;
  },
};

// 位置と向きを求め、拡大率を返す
export function diePose(d, pos, quat) {
  const a = d.anim, f = a && POSE[a.type];
  // 積んだ上のサイコロは、動いていなければ縮みながら消える（持ち上げ・跳ね・落下が先）
  if (f && (a.type === 'held' || a.type === 'flip' || a.type === 'fall')) return f(d, a, pos, quat);
  if (d.lv > 0 && d.state === 'sinking') {
    const sc = Math.max(DIE_POSE.thin, d.h);
    quat.copy(d.q);
    pos.set(worldX(d.x), d.lv + sc * 0.5, worldZ(d.z));
    return sc;
  }
  if (f) return f(d, a, pos, quat);
  quat.copy(d.q);
  pos.set(worldX(d.x), d.lv + d.h - 0.5, worldZ(d.z));
  return 1;
}
