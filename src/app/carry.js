// サイコロを持ち上げる・そっと置く・投げる。できるかどうかと落ちる所は PureScript（src/game/rules.js）が決める
import * as THREE from '../../vendor/three.module.min.js';
import { GRAB, PLACE, THROW } from '../data/moves.js';
import { DIRS } from '../game/constants.js';
import { rand } from '../game/rng.js';
import { at, liftDie, placeDie } from '../game/board.js';
import { grabbable, placeTarget, throwTarget } from '../game/rules.js';
import { G } from './state.js';
import { checkMatch, hearVol } from './match.js';
import { diePos, rollAxis } from './die-moves.js';
import { diePose } from './die-pose.js';
import { view } from './view.js';

// 手の動作の始まり：dir を向く。できない時（ok でない）はぶつかる音だけ鳴らして null。できる時は音の大きさ { vol }
function reach(c, dir, ok) {
  const vol = hearVol(c);
  c.facing = dir;
  if (ok) return { vol };
  view.audio.sfx('bump', vol * 0.6);
  return null;
}
// 持っているサイコロを離して (tx,tz) の列の上へ移し、そこへ動く動きの元（始まりと終わりの位置・向き・軸）を作る
function release(c, tx, tz, dir) {
  const d = c.held, p0 = new THREE.Vector3();
  diePose(d, p0, new THREE.Quaternion());
  c.held = null;
  placeDie(d, tx, tz); d.owner = c.id;
  return { type: 'flip', t: 0, p0, p1: diePos(d), q0: d.q.clone(), axis: rollAxis(dir) };
}
// 隣のサイコロを持ち上げる（頭の上へ）。下のサイコロは顔を出すので、そろい判定をする。どれも、できたら true
export function grabDie(c, dir) {
  const d = grabbable(c, dir), r = reach(c, dir, d); if (!r) return false;
  const p0 = diePos(d), { x, z } = d;
  liftDie(d);
  d.anim = { type: 'held', t: 0, dur: GRAB.secs, p0, by: c };
  d.owner = c.id; c.held = d;
  const below = at(x, z); if (below && G.state === 'play') checkMatch(below); // 下のサイコロが顔を出す
  view.audio.sfx('climb', r.vol);
  return true;
}
// 持っているサイコロを隣のマスへそっと置く（向きはそのまま＝上の目は変わらない）。サイコロがあればその上に積む
export function placeHeld(c, dir) {
  const d = c.held; if (!d) return false;
  const r = reach(c, dir, placeTarget(c, dir)); if (!r) return false;
  const [dx, dz] = DIRS[dir];
  d.anim = { ...release(c, c.x + dx, c.z + dz, dir), dur: PLACE.secs, angle: 0, arc: PLACE.arc, soft: true };
  view.audio.sfx('hop', r.vol);
  return true;
}
// 持っているサイコロを投げる。落ちる所は throwTarget（遠くまで空いていれば遠く）。出る目は回る数とひねりでランダム（nn-sim.js の先読みは、この6通りの平均で読む）
export function throwDie(c, dir) {
  const d = c.held; if (!d) return false;
  const T = throwTarget(c, dir), r = reach(c, dir, T); if (!r) return false;
  const [dx, dz] = DIRS[dir], k = Math.abs(T.x - c.x) + Math.abs(T.z - c.z), a = release(c, T.x, T.z, dir);
  // 遠くへ投げるほど高く。間の列や生き物の上も越える
  const arc = Math.max(THROW.arc + THROW.perArc * k, T.top + THROW.clear - Math.min(a.p0.y, a.p1.y));
  // 90度回すのを 0〜3 回（乱数）。空中では 2〜5 回ぶん回って、転がった目で落ちる
  const quarter = () => Math.floor(rand() * 4), angle = (THROW.turns + quarter()) * Math.PI / 2;
  // 横向きのひねりも入れて、6つの目のどれも出るように
  d.anim = { ...a, dur: THROW.secs + THROW.perSecs * k, angle, arc, twAxis: new THREE.Vector3(dx, 0, dz), twist: quarter() * Math.PI / 2 };
  view.audio.sfx('jump', r.vol);
  return true;
}
