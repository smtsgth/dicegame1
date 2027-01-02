// 生き物の置き方：歩く・跳ぶ・乗る・喜ぶ・倒れる（魂）の位置と向き、空中技
import * as THREE from '../../vendor/three.module.min.js';
import { ARC, BREATH, CHEER, FAINT, FALL_SPEED, JUMP_TILT, LABEL_UP, RIDE, SQUISH, TRICK, TURN_RATE } from '../data/motion.js';
import { DIRS } from '../game/constants.js';
import { rand } from '../game/rng.js';
import { at, creatures, surfaceY, worldX, worldZ } from '../game/board.js';
import { startTricks } from '../game/tricks.js';
import { ease } from '../game/ease.js';
import { G } from './state.js';
import { audio, fx } from './core.js';
import { diePose } from './die-pose.js';
import { popup } from './messages.js';
import { ghostY } from './puzzle-board.js';
import { rep, recAct } from './replay.js';
import { hideSoul, poseSoul } from './soul.js';

const _pos = new THREE.Vector3(), _quat = new THREE.Quaternion(); // 使い回す計算用の入れ物

// 生き物・サイコロの見た目の足元の高さ（いるサイコロの上面。お題で消えかけのサイコロも含む）
const visY = (x, z) => (at(x, z) ? surfaceY(x, z) : ghostY(x, z)); // 見た目の足元（お題の消えかけのサイコロも含む）

// 手が空いているか（動いている・技の最中・持っている・倒れている のどれでもない）
const isFree = (c) => !(c.anim || c.tricks || c.held || c.faint);
// 自分の生き物が好きな時に出す空中技（J：Lv.2〜4、Shift+J：大技 Lv.7〜9）。動いている間・持っている間・技の最中は出せない
export function humanTrick(big = false) {
  const c = G.human;
  if ((rep.play && !rep.driving) || G.state !== 'play' || G.tut || !c || !isFree(c)) return false;
  // 技の難しさ：大きく消したほど難しく、少しばらつかせる
  const L = (big ? 8 : 3) + Math.floor(rand() * 3) - 1;
  startTricks(c, L, big ? 2 : 1);
  recAct('t', big);
  return true;
}
const _te = new THREE.Euler(0, 0, 0, 'YXZ'), _tc = new THREE.Vector3(); // 空中技の回転の計算用
const STILL = { y: 0, rx: 0, ry: 0, rz: 0, squash: 0 }; // 技の合間：体は動かさない
// 技 tr の途中（k：進み 0〜1）の高さと回転。踏み切り・着地はゆっくり、空中ですばやく回る
function trickPose({ h, rx = 0, ry = 0, rz = 0 }, k) {
  const e = k < 0.5 ? 2 * k * k : 1 - 2 * (1 - k) * (1 - k);
  return { y: Math.sin(Math.PI * k) * h, rx: rx * e, ry: ry * e, rz: rz * e, squash: k > TRICK.land ? (1 - k) * 10 : 0 };
}
// i 番目の技の始まり：音と、技の名前（1回だけ）
function announceTrick(c, i) {
  if (c.trickShown >= i) return;
  c.trickShown = i; audio.sfx('jump', 0.8);
  const { x, y, z } = c.mesh.position;
  popup(_tc.set(x, y + TRICK.name, z), `${c.tricks[i].name}！`, 'chain', c.slotColor);
}
// i 番目の技の着地：音と土ぼこり（1回だけ）
function landTrick(c, i) {
  if (c.trickLanded === i) return;
  c.trickLanded = i; audio.sfx('land', 0.5); fx.dust(_tc.copy(c.mesh.position), 6);
}
// 今の技の高さ・回転 { y, rx, ry, rz, squash 着地の縮み }。技をしていない・終わった時は null
function applyTrick(c) {
  // 続けてする技のうち、今の時間に当たるものを探す。1つの技は「跳んで回る（dur 秒）→ 着地してひと呼吸（TRICK.rest 秒）」
  let t = c.trickT;
  for (const [i, tr] of (c.tricks || []).entries()) {
    if (t < 0) return STILL;
    if (t < tr.dur) { announceTrick(c, i); return trickPose(tr, t / tr.dur); }
    t -= tr.dur;
    if (t < TRICK.rest) { landTrick(c, i); return { ...STILL, squash: 1 - t / TRICK.rest }; }
    t -= TRICK.rest;
  }
  return null;
}

// 歩く・跳ぶ動き a の途中の位置。hop：跳ねの大きさ（体の伸び縮みに使う）
function moveSpot(c, a, body) {
  // k 進み（0〜1）、t なめらかにした進み、y0・y1 始まりと終わりの高さ
  const k = Math.min(a.t, 1), t = ease(k), y0 = visY(a.fx, a.fz), y1 = visY(a.tx, a.tz), hop = Math.sin(Math.PI * k);
  // 動きの種類ごとの弧の高さ：2マス跳び・1マスジャンプ・飛び降り・歩き
  let arc = a.kind === 'jump' ? ARC.jump : a.kind === 'jump1' ? ARC.jump1 + Math.max(0, y1 - y0) * ARC.climb : a.kind === 'hop' ? ARC.hop : ARC.walk + Math.abs(y1 - y0) * ARC.step;
  if (a.kind === 'jump' || a.kind === 'jump1' || a.kind === 'hop') arc *= c.jumpArc || 1; // CPU の「ジャンプの高さ（見た目）」
  if (a.arcMin) arc = Math.max(arc, a.arcMin); // 間のマスの山や生き物を飛び越える
  if (a.kind === 'jump') body.rotation.x = Math.sin(Math.PI * 2 * k) * JUMP_TILT;
  const { lerp } = THREE.MathUtils;
  return { px: lerp(worldX(a.fx), worldX(a.tx), t), py: lerp(y0, y1, t) + hop * arc, pz: lerp(worldZ(a.fz), worldZ(a.tz), t), hop };
}
// 動いているサイコロ die に乗っている時の位置
function rideSpot(die) {
  diePose(die, _pos, _quat);
  // サイコロごと跳ぶ間は、少し浮いて付いていく
  const lift = die.anim && die.anim.type === 'flip' ? Math.sin(Math.PI * Math.min(die.anim.t, 1)) * RIDE.lift : 0;
  return { px: _pos.x, py: _pos.y + 0.5 + lift, pz: _pos.z, hop: 0 };
}
// 止まっている時の位置。足元が下がったときは落ちるように追従する
function restSpot(c, dt) {
  const target = visY(c.x, c.z), cur = c.baseY ?? c.mesh.position.y; // 技で跳んだ分は含めない
  return { px: worldX(c.x), py: target < cur - 0.01 ? Math.max(target, cur - dt * FALL_SPEED) : target, pz: worldZ(c.z), hop: 0 };
}
// 動き（歩く・跳ぶ・サイコロに乗る・止まる）と喜びの跳ねから、体の置き場所と跳ねの大きさを求める
function creatureSpot(c, dt, a, body) {
  const spot = a?.type === 'move' ? moveSpot(c, a, body) : a?.type === 'ride' ? rideSpot(a.die) : restSpot(c, dt);
  if (c.cheer > 0) { // 得点したときに小さく跳ねて喜ぶ
    c.cheer = Math.max(0, c.cheer - dt);
    const ph = 1 - c.cheer / CHEER.secs;
    if (!a) spot.py += Math.abs(Math.sin(ph * Math.PI * 2)) * CHEER.height * (1 - ph * 0.6);
  }
  return spot;
}

// 仰向けに倒れる（足元を軸に後ろへ）。体が床に埋まらないよう少し持ち上げ、着いたら小さく弾む
function poseFaint(c, px, py, pz) {
  const { t } = c.faint, { secs, up, bounce: [bLen, bUp] } = FAINT, k = Math.min(1, t / secs), e = k * k * (3 - 2 * k);
  const bounce = t > secs && t < secs + bLen ? Math.sin((t - secs) / bLen * Math.PI) * bUp : 0;
  c.mesh.quaternion.setFromEuler(_te.set(-Math.PI / 2 * e, c.yawS, 0));
  c.mesh.position.set(px, py + up * e + bounce, pz);
  poseSoul(c, _tc.set(0, TRICK.center, 0).applyQuaternion(c.mesh.quaternion).add(c.mesh.position)); // 魂は、倒れた体のまん中から
}
// 空中技の回転 tr：体のまん中を中心に回るよう、回した分だけ位置をずらす
function poseTrick(c, tr, px, py, pz) {
  c.mesh.quaternion.setFromEuler(_te.set(tr.rx, c.yawS + tr.ry, tr.rz));
  _tc.set(0, TRICK.center, 0).applyQuaternion(c.mesh.quaternion);
  c.mesh.position.set(px - _tc.x, py + tr.y + TRICK.center - _tc.y, pz - _tc.z);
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
  c.yawS += dy * Math.min(1, dt * TURN_RATE);
  c.baseY = py;
  const tr = applyTrick(c);
  if (c.faint) poseFaint(c, px, py, pz);
  else if (tr) {
    poseTrick(c, tr, px, py, pz);
    if (tr.squash > 0) squish = Math.max(squish, tr.squash * SQUISH.trick);
  } else {
    c.mesh.position.set(px, py, pz);
    c.mesh.rotation.set(0, c.yawS, 0);
  }
  if (!c.faint && c === creatures[0]) hideSoul();
  // 息をするように、少しだけ伸び縮みする
  const breath = 1 + Math.sin(clockT * BREATH.rate + c.id) * BREATH.depth;
  body.scale.set(1 + squish * SQUISH.wide, breath * (1 - squish * SQUISH.low), 1 + squish * SQUISH.wide);
  if (!(a && a.type === 'move' && a.kind === 'jump')) body.rotation.x = (a && a.type === 'ride') ? RIDE.tilt : 0;
  // 名札は頭の上
  c.label.position.set(px, c.mesh.position.y + LABEL_UP, pz);
}
