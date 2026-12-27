// 生き物の置き方：歩く・跳ぶ・乗る・喜ぶ・倒れる（魂）の位置と向き、空中技
import * as THREE from '../../vendor/three.module.min.js';
import { DIRS } from '../game/constants.js';
import { rand } from '../game/rng.js';
import { at, creatures, surfaceY, worldX, worldZ } from '../game/board.js';
import { startTricks } from '../game/tricks.js';
import { ease } from '../game/ease.js';
import { G } from './state.js';
import { audio, fx, scene } from './core.js';
import { diePose } from './die-pose.js';
import { popup } from './messages.js';
import { ghostY } from './puzzle-board.js';
import { rep, recAct } from './replay.js';

const _pos = new THREE.Vector3(), _quat = new THREE.Quaternion(); // 使い回す計算用の入れ物

// 生き物・サイコロの見た目の足元の高さ（いるサイコロの上面。お題で消えかけのサイコロも含む）
const visY = (x, z) => (at(x, z) ? surfaceY(x, z) : ghostY(x, z)); // 見た目の足元（お題の消えかけのサイコロも含む）

// 難しさ L で技を続けて決める（L が上がるほど続ける数も増える）。n を渡すと続ける数はそれで
// 自分の生き物が好きな時に出す空中技（J：Lv.2〜4、Shift+J：大技 Lv.7〜9）。動いている間・持っている間・技の最中は出せない
export function humanTrick(big = false) {
  const c = G.human;
  if (rep.play && !rep.driving) return false;
  if (!c || G.state !== 'play' || G.tut || c.anim || c.tricks || c.held || c.faint) return false;
  // 技の難しさ：大きく消したほど難しく、少しばらつかせる
  const L = (big ? 8 : 3) + Math.floor(rand() * 3) - 1;
  startTricks(c, L, big ? 2 : 1);
  recAct('t', big);
  return true;
}
const _tq = new THREE.Quaternion(), _te = new THREE.Euler(0, 0, 0, 'YXZ'), _tc = new THREE.Vector3(); // 空中技の回転の計算用
const TRICK_CENTER = 0.42; // 回る中心（体のまん中）の高さ
// 今の技の高さ・回転を足す。終わったら null
function applyTrick(c) {
  if (!c.tricks || !c.tricks.length) return null;
  // 続けてする技のうち、今の時間に当たるもの
  let t = c.trickT;
  for (let i = 0; i < c.tricks.length; i++) {
    const tr = c.tricks[i];
    if (t < 0) return { y: 0, rx: 0, ry: 0, rz: 0, squash: 0 };
    if (t < tr.dur) {
      const k = t / tr.dur, e = k < 0.5 ? 2 * k * k : 1 - 2 * (1 - k) * (1 - k); // 踏み切り・着地はゆっくり、空中ですばやく回る
      if (c.trickShown < i) {
        c.trickShown = i; audio.sfx('jump', 0.8);
        popup(_tc.set(c.mesh.position.x, c.mesh.position.y + 1.6, c.mesh.position.z), `${tr.name}！`, 'chain', c.slotColor);
      }
      return { y: Math.sin(Math.PI * k) * tr.h, rx: (tr.rx || 0) * e, ry: (tr.ry || 0) * e, rz: (tr.rz || 0) * e, squash: k > 0.9 ? (1 - k) * 10 : 0 };
    }
    t -= tr.dur;
    if (t < 0.12) { // 着地してひと呼吸
      if (c.trickLanded !== i) { c.trickLanded = i; audio.sfx('land', 0.5); fx.dust(_tc.copy(c.mesh.position), 6); }
      return { y: 0, rx: 0, ry: 0, rz: 0, squash: 1 - t / 0.12 };
    }
    t -= 0.12;
  }
  return null;
}

// 魂（解けなかったときに体から抜けて昇っていく）
let soul = null;
// 魂（白いおばけ）の3D を作る。解けなかったお題で、倒れた生き物から抜けて昇っていく
function makeSoul() {
  // 気絶したときに頭から出る、しずく形のたましい
  const g = new THREE.Group();
  const mat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.8, depthWrite: false });
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.2, 16, 12), mat); head.position.y = 0.12; g.add(head);
  const tail = new THREE.Mesh(new THREE.ConeGeometry(0.17, 0.42, 14), mat); tail.rotation.x = Math.PI; tail.position.y = -0.16; g.add(tail);
  const eyeMat = new THREE.MeshBasicMaterial({ color: 0x5a6a90, transparent: true, opacity: 0.8, depthWrite: false });
  for (const sx of [-1, 1]) { const e = new THREE.Mesh(new THREE.SphereGeometry(0.025, 8, 6), eyeMat); e.position.set(sx * 0.07, 0.16, 0.18); g.add(e); }
  g.userData.mats = [mat, eyeMat];
  g.visible = false; scene.add(g);
  return g;
}
// 魂の位置と透明度を、倒れてからの時間 c.faint.t に合わせて決める
function poseSoul(c) {
  if (!soul) soul = makeSoul();
  const t = c.faint.t - 0.45; // 倒れてから少しして抜け出す
  if (t < 0) { soul.visible = false; return; }
  // 2.2 秒かけて昇り、終わりへ向けて薄くなる
  const k = Math.min(1, t / 2.2);
  soul.visible = k < 1;
  const p = _tc.set(0, TRICK_CENTER, 0).applyQuaternion(c.mesh.quaternion).add(c.mesh.position); // 倒れた体のまん中から
  soul.position.set(p.x + Math.sin(t * 4) * 0.2 * k, p.y + 0.2 + k * 2.0, p.z);
  soul.rotation.set(0, c.yawS + Math.sin(t * 3) * 0.3, Math.sin(t * 4) * 0.25);
  soul.scale.setScalar(1.0 + k * 0.7);
  const op = 0.92 * (k < 0.12 ? k / 0.12 : 1 - Math.max(0, (k - 0.65) / 0.35));
  for (const m of soul.userData.mats) m.opacity = op;
}

// 歩く・跳ぶ動き a の途中の位置。hop：跳ねの大きさ（体の伸び縮みに使う）
function moveSpot(c, a, body) {
  // k 進み（0〜1）、t なめらかにした進み、y0・y1 始まりと終わりの高さ
  const k = Math.min(a.t, 1), t = ease(k), y0 = visY(a.fx, a.fz), y1 = visY(a.tx, a.tz), hop = Math.sin(Math.PI * k);
  // 動きの種類ごとの弧の高さ：2マス跳び・1マスジャンプ・飛び降り・歩き
  let arc = a.kind === 'jump' ? 1.1 : a.kind === 'jump1' ? 0.8 + Math.max(0, y1 - y0) * 0.3 : a.kind === 'hop' ? 0.35 : 0.25 + Math.abs(y1 - y0) * 0.4;
  if (a.kind === 'jump' || a.kind === 'jump1' || a.kind === 'hop') arc *= c.jumpArc || 1; // CPU の「ジャンプの高さ（見た目）」
  if (a.arcMin) arc = Math.max(arc, a.arcMin); // 間のマスの山や生き物を飛び越える
  if (a.kind === 'jump') body.rotation.x = Math.sin(Math.PI * 2 * k) * 0.3;
  const { lerp } = THREE.MathUtils;
  return { px: lerp(worldX(a.fx), worldX(a.tx), t), py: lerp(y0, y1, t) + hop * arc, pz: lerp(worldZ(a.fz), worldZ(a.tz), t), hop };
}
// 動いているサイコロ die に乗っている時の位置
function rideSpot(die) {
  diePose(die, _pos, _quat);
  // サイコロごと跳ぶ間は、少し浮いて付いていく
  const lift = die.anim && die.anim.type === 'flip' ? Math.sin(Math.PI * Math.min(die.anim.t, 1)) * 0.45 : 0;
  return { px: _pos.x, py: _pos.y + 0.5 + lift, pz: _pos.z, hop: 0 };
}
// 止まっている時の位置。足元が下がったときは落ちるように追従する
function restSpot(c, dt) {
  const target = visY(c.x, c.z), cur = c.baseY ?? c.mesh.position.y; // 技で跳んだ分は含めない
  return { px: worldX(c.x), py: target < cur - 0.01 ? Math.max(target, cur - dt * 6) : target, pz: worldZ(c.z), hop: 0 };
}
// 動き（歩く・跳ぶ・サイコロに乗る・止まる）と喜びの跳ねから、体の置き場所と跳ねの大きさを求める
function creatureSpot(c, dt, a, body) {
  const spot = a?.type === 'move' ? moveSpot(c, a, body) : a?.type === 'ride' ? rideSpot(a.die) : restSpot(c, dt);
  if (c.cheer > 0) { // 得点したときに小さく跳ねて喜ぶ
    c.cheer = Math.max(0, c.cheer - dt);
    const ph = 1 - c.cheer / 0.7;
    if (!a) spot.py += Math.abs(Math.sin(ph * Math.PI * 2)) * 0.35 * (1 - ph * 0.6);
  }
  return spot;
}

// 生き物の位置・向き・弾み・空中技の回転・持っているサイコロを決めて、モデルに反映する
// clockT：始まってからの秒数（呼吸の動きに使う）
export function poseCreature(c, dt, clockT) {
  const a = c.anim, body = c.mesh.userData.body;
  const { px, py, pz, hop } = creatureSpot(c, dt, a, body);
  let squish = hop; // 体の伸び縮みの大きさ
  const [fdx, fdz] = DIRS[c.facing];
  if (c.yawS === undefined) c.yawS = c.mesh.rotation.y;
  // 向きは近い方へ回す（350 度 → 10 度は 20 度だけ）
  let dy = Math.atan2(fdx, fdz) - c.yawS;
  dy = Math.atan2(Math.sin(dy), Math.cos(dy));
  c.yawS += dy * Math.min(1, dt * 18);
  c.baseY = py;
  const tr = applyTrick(c);
  if (c.faint) {
    // 仰向けに倒れる（足元を軸に後ろへ）。体が床に埋まらないよう少し持ち上げる
    const k = Math.min(1, c.faint.t / 0.35), e = k * k * (3 - 2 * k);
    const bounce = c.faint.t > 0.35 && c.faint.t < 0.6 ? Math.sin((c.faint.t - 0.35) / 0.25 * Math.PI) * 0.08 : 0;
    _te.set(-Math.PI / 2 * e, c.yawS, 0); _tq.setFromEuler(_te);
    c.mesh.quaternion.copy(_tq);
    c.mesh.position.set(px, py + 0.32 * e + bounce, pz);
    poseSoul(c);
  } else if (tr) {
    // 体のまん中を中心に回るよう、回した分だけ位置をずらす
    _te.set(tr.rx, c.yawS + tr.ry, tr.rz);
    _tq.setFromEuler(_te);
    _tc.set(0, TRICK_CENTER, 0).applyQuaternion(_tq);
    c.mesh.position.set(px, py + tr.y + TRICK_CENTER - _tc.y, pz);
    c.mesh.position.x -= _tc.x; c.mesh.position.z -= _tc.z;
    c.mesh.quaternion.copy(_tq);
    if (tr.squash > 0) squish = Math.max(squish, tr.squash * 0.8);
  } else {
    c.mesh.position.set(px, py, pz);
    c.mesh.rotation.set(0, c.yawS, 0);
  }
  if (!c.faint && soul && soul.visible && c === creatures[0]) soul.visible = false;
  // 息をするように、少しだけ伸び縮みする
  const breath = 1 + Math.sin(clockT * 3 + c.id) * 0.03;
  body.scale.set(1 + squish * 0.08, breath * (1 - squish * 0.1), 1 + squish * 0.08);
  if (!(a && a.type === 'move' && a.kind === 'jump')) body.rotation.x = (a && a.type === 'ride') ? -0.25 : 0;
  // 名札は頭の上
  c.label.position.set(px, c.mesh.position.y + 1.15, pz);
}
