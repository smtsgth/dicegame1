// サイコロの動きを始める：転がす・サイコロごと跳ぶ・滑らせる。盤面の中身は先に書き換え、見た目は anim（update.js が進め、die-pose.js が形にする）が追う
import * as THREE from '../../vendor/three.module.min.js';
import { CREATURE_H, FLIP, LEAP, SLIDE } from '../data/moves.js';
import { SPECIES } from '../creatures.js';
import { ACT_SPEED, DIRS, FLIP_TIME, ROLL_TIME, SLIDE_TIME } from '../game/constants.js';
import { creatureAt, inBounds, liftDie, placeDie, surfaceY, worldX, worldZ } from '../game/board.js';
import { ease } from '../game/ease.js';
import { view } from './view.js';

const { lerp } = THREE.MathUtils;
// サイコロ d のいる所（中心の位置）
export const diePos = (d) => new THREE.Vector3(worldX(d.x), d.lv + 0.5, worldZ(d.z));
// 転がる向き dir（0〜3）の回転の軸
export const rollAxis = (dir) => new THREE.Vector3(DIRS[dir][1], 0, -DIRS[dir][0]);

// マス (x, z) にある物の、いちばん上の高さ（サイコロの上に生き物がいれば、その頭まで。self は数えない）
const obstacleTop = (x, z, self) => (inBounds(x, z) ? surfaceY(x, z) + (creatureAt(x, z, self) ? CREATURE_H : 0) : 0);
// 生き物 c が2マス跳ぶとき、間のマスの上を飛び越えるのに要る弧の高さ（生き物の足が間のマスの上にいるあいだ、障害物より上を通る）
export function jumpArcMin(c, fx0, fz0, tx, tz) {
  const top = obstacleTop((fx0 + tx) / 2, (fz0 + tz) / 2, c), y0 = surfaceY(fx0, fz0), y1 = surfaceY(tx, tz);
  let need = 0;
  // 跳び始めから終わりまでを 50 に分けて、間のマスの上にいる所だけを調べる
  for (let k = 0.02; k < 1; k += 0.02) {
    const t = ease(k);
    if (Math.abs(t - 0.5) > 0.25) continue;
    need = Math.max(need, (top + LEAP.clear - lerp(y0, y1, t)) / Math.sin(Math.PI * k));
  }
  return need;
}

// 生き物 c を、動き出したサイコロ d に乗せる（動かした持ち主にもなり、サイコロと一緒に運ばれる）
function ride(c, d) {
  d.owner = c.id;
  c.x = d.x; c.z = d.z;
  c.anim = { type: 'ride', die: d };
}
// サイコロ d の上にいる生き物が、そのサイコロを dir へ1マス転がして進む
export function startRoll(c, d, dir) {
  const [dx, dz] = DIRS[dir], fromLv = d.lv, c0 = diePos(d);
  liftDie(d);
  placeDie(d, d.x + dx, d.z + dz);
  const pivot = c0.clone().add(new THREE.Vector3(dx * 0.5, -0.5, dz * 0.5)); // 回す軸：進む側の底の辺
  d.anim = { type: 'roll', t: 0, dur: c.rollT ?? ROLL_TIME, q0: d.q.clone(), axis: rollAxis(dir), pivot, off: c0.clone().sub(pivot), fromLv };
  ride(c, d);
}

// サイコロごと跳ぶ動きの、弧の高さと時間 { arc, dur }。p0・p1 始まりと終わりの位置、top 間のマスの物の高さ（1マスだけなら null）
function flipArc(c, p0, p1, top) {
  // 1段上へ跳ぶときは高く、種族・速さの設定で時間が変わる
  const arc = (FLIP.arc + Math.max(0, p1.y - p0.y) * FLIP.climb) * (c.flipArc || 1), dur = FLIP_TIME * (SPECIES[c.species]?.jump ?? 1) / (c.jumpSpd || 1);
  if (top === null) return { arc, dur };
  // 2マス先へ跳ぶときは、間のマスに積んだサイコロや生き物をすり抜けないよう、その上を飛び越える高さにする。
  // 通り過ぎるのは跳び始めから 1/4〜3/4 の間で、そこでは弧が sin45° = 1/√2 倍になっている
  const need = (top + FLIP.clear - Math.min(lerp(p0.y, p1.y, 0.25), lerp(p0.y, p1.y, 0.75))) / Math.SQRT1_2;
  return need > arc ? { arc: need, dur: dur * Math.min(FLIP.slowest, Math.sqrt(need / arc)) } : { arc, dur }; // 高く跳ぶぶん、時間も少し延ばす
}
// サイコロごとジャンプ：足元のサイコロ d を rolls 回転がしながら (tx,tz) へ跳ばす
export function startFlip(c, d, dir, tx, tz, rolls) {
  const [dx, dz] = DIRS[dir], far = Math.abs(tx - d.x) + Math.abs(tz - d.z) >= 2, mx = d.x + dx, mz = d.z + dz; // (mx, mz)：間のマス
  const p0 = diePos(d);
  liftDie(d);
  placeDie(d, tx, tz);
  const p1 = diePos(d), { arc, dur } = flipArc(c, p0, p1, far ? obstacleTop(mx, mz, c) : null);
  // 描く側が使う動き：始まりと終わりの位置・元の向き・回す軸と角度
  d.anim = { type: 'flip', t: 0, dur, p0, p1, q0: d.q.clone(), axis: rollAxis(dir), angle: rolls * Math.PI / 2, arc };
  ride(c, d);
  view.fx.dust(new THREE.Vector3(p0.x, p0.y - 0.5, p0.z), 6);
}

// 押されたサイコロが dist マス滑る
export function startSlide(c, d, dir, dist = 1) {
  const [dx, dz] = DIRS[dir], fx = d.x, fz = d.z;
  liftDie(d);
  placeDie(d, fx + dx * dist, fz + dz * dist);
  d.anim = { type: 'slide', t: 0, dur: SLIDE_TIME * SLIDE.start + dist * SLIDE.perCell / ACT_SPEED, fx, fz, dist };
  d.owner = c.id;
}
