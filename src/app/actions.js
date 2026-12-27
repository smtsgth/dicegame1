// 生き物の行動：判定（PureScript）で決まった行動どおりに、生き物とサイコロを動かし、音を出す
import * as THREE from '../../vendor/three.module.min.js';
import { ACT_SPEED, DIRS, HOLD_Y, FLIP_TIME, HOP_TIME, ROLL_TIME, SLIDE_TIME, WALK_TIME } from '../game/constants.js';
import { rand } from '../game/rng.js';
import { at, colAt, creatureAt, inBounds, liftDie, placeDie, surfaceY, worldX, worldZ } from '../game/board.js';
import { decideAct, grabbable, placeTarget, throwTarget } from '../game/rules.js';
import { SPECIES } from '../creatures.js';
import { G } from './state.js';
import { checkMatch, volAt } from './match.js';
import { ease } from '../game/ease.js';
import { diePose } from './die-pose.js';
import { view } from './view.js';
import { rep, recAct } from './replay.js';

// 生き物 c が方向 dir（0〜3）へ動く。入口：お題・チュートリアルでは持ち上げを禁じ、お題は専用の判定へ、再生中は人の操作を受け付けない。
// 動けたら true（記録・チュートリアルにも知らせる）
// mode: normal | special(Shift: 飛び降り/押す) | jump(1マス跳ぶ) | flip(サイコロごとジャンプ)
export function act(c, dir, mode = 'normal', dist = 2) {
  if ((mode === 'grab' || mode === 'place') && (G.pz || G.tut)) return false; // お題・チュートリアルでは持ち上げない
  if (G.pz) return view.pzAct(c, dir, mode, dist);
  if (rep.play && !rep.driving && c === G.human) return false; // 再生中は自分の操作を受け付けない
  const ok = actRaw(c, dir, mode, dist);
  if (ok && rep.rec && c === G.human) recAct('a', dir, mode, dist);
  if (ok && G.tut) view.tutRecord(c);
  return ok;
}
// 生き物だけが動く行動：動きの種類・所要時間（決めなければ歩く速さ）・音と大きさ
const STEPS = {
  walk: { kind: 'walk' },
  step: { kind: 'walk', se: 'step', vol: 0.7 },
  hop: { kind: 'hop', dur: (c) => HOP_TIME / (c.jumpSpd || 1), se: 'hop' },
  climb: { kind: 'climb', dur: (c) => (c.walkT ?? WALK_TIME) * 1.2, se: 'climb' },
  jump1: { kind: 'jump1', dur: (c) => c.jumpT * 0.8, se: 'jump' },
};
// 実際に動かす部分。何が起きるかは decideAct（PureScript）が決め、ここはその kind ごとに、生き物・サイコロのアニメーションと音を始める
export function actRaw(c, dir, mode = 'normal', dist = 2) {
  if (G.state !== 'play' || c.anim || c.tricks || c.faint) return false; // 技を決めている間・倒れている間は動かない
  c.facing = dir;
  const here = at(c.x, c.z), vol = volAt({ x: worldX(c.x), z: worldZ(c.z) }, c);

  // できるか・何をするかは PureScript（src/game/rules.js の decideAct）。ここでは決まった行動を動かし、音を鳴らす
  const a = decideAct(c, dir, mode, dist), step = STEPS[a.kind];
  if (step) {
    startMove(c, a.x, a.z, step.kind, step.dur?.(c));
    if (step.se) view.audio.sfx(step.se, vol * (step.vol ?? 1));
    return true;
  }
  switch (a.kind) {
    case 'none': return false;
    case 'bump': view.audio.sfx('bump', vol * 0.6); return false;
    case 'grab': return grabDie(c, dir);
    case 'throw': return throwDie(c, dir);
    case 'place': return placeHeld(c, dir); // Shift+K：持っていればそっと置く
    case 'flip': // サイコロごと跳ぶ。跳び先にサイコロがあればその上に積み、無ければ rolls 回転がって着地
      startFlip(c, here, dir, a.x, a.z, a.rolls);
      view.audio.sfx('jump', vol); view.audio.sfx('roll', vol * 0.7);
      return true;
    case 'jump': {
      const arcMin = jumpArcMin(c, c.x, c.z, a.x, a.z);
      startMove(c, a.x, a.z, 'jump', c.jumpT * (arcMin > 1.1 ? Math.min(1.5, Math.sqrt(arcMin / 1.1)) : 1));
      c.anim.arcMin = arcMin;
      view.audio.sfx('jump', vol);
      return true;
    }
    case 'roll': startRoll(c, here, dir); view.audio.sfx('roll', vol); return true;
    case 'push': // 押し飛ばし：列をまるごと dist マス滑らせる（下から順に動かすと同じ段に積まれる）
      for (const d of [...colAt(a.x, a.z)]) startSlide(c, d, dir, a.dist);
      startMove(c, a.x, a.z, 'walk', c.walkT); view.audio.sfx('push', vol);
      return true;
  }
  return false;
}

// ---- サイコロを持ち上げる・投げる ----
export { HOLD_Y };
// サイコロ d のいる所（中心の位置）
const diePos = (d) => new THREE.Vector3(worldX(d.x), d.lv + 0.5, worldZ(d.z));
// 転がる向き dir の回転の軸
const rollAxis = ([dx, dz]) => new THREE.Vector3(dz, 0, -dx);
// 手の動作の始まり：dir を向く。できない時（ok でない）はぶつかる音だけ鳴らして false。戻り値は音の大きさ
function reach(c, dir, ok) {
  const vol = volAt({ x: worldX(c.x), z: worldZ(c.z) }, c);
  c.facing = dir;
  if (!ok) { view.audio.sfx('bump', vol * 0.6); return false; }
  return { vol };
}
// 持っているサイコロを離して (tx,tz) の列の上へ移し、そこへ動く動きの元（始まりと終わりの位置・向き・軸）を作る
function release(c, tx, tz, dir) {
  const d = c.held, p0 = new THREE.Vector3();
  diePose(d, p0, new THREE.Quaternion());
  c.held = null;
  placeDie(d, tx, tz); d.owner = c.id;
  return { type: 'flip', t: 0, p0, p1: diePos(d), q0: d.q.clone(), axis: rollAxis(DIRS[dir]) };
}
// 隣のサイコロを持ち上げる（頭の上へ）。下のサイコロは顔を出すので、そろい判定をする
function grabDie(c, dir) {
  const d = grabbable(c, dir), r = reach(c, dir, d); if (!r) return false;
  const p0 = diePos(d), { x, z } = d;
  liftDie(d);
  d.anim = { type: 'held', t: 0, dur: 0.22, p0, by: c };
  d.owner = c.id; c.held = d;
  const below = at(x, z); if (below && G.state === 'play') checkMatch(below); // 下のサイコロが顔を出す
  view.audio.sfx('climb', r.vol);
  return true;
}
// 持っているサイコロを隣のマスへそっと置く（向きはそのまま＝上の目は変わらない）。サイコロがあればその上に積む
function placeHeld(c, dir) {
  const d = c.held; if (!d) return false;
  const r = reach(c, dir, placeTarget(c, dir)); if (!r) return false;
  const [dx, dz] = DIRS[dir];
  d.anim = { ...release(c, c.x + dx, c.z + dz, dir), dur: 0.28, angle: 0, arc: 0.25, soft: true };
  view.audio.sfx('hop', r.vol);
  return true;
}
// 持っているサイコロを投げる。落ちる所は throwTarget（遠くまで空いていれば遠く）。出る目は回る数とひねりでランダム（nn-sim.js の先読みは、この6通りの平均で読む）
function throwDie(c, dir) {
  const d = c.held; if (!d) return false;
  const T = throwTarget(c, dir), r = reach(c, dir, T); if (!r) return false;
  const [dx, dz] = DIRS[dir], k = Math.abs(T.x - c.x) + Math.abs(T.z - c.z), a = release(c, T.x, T.z, dir);
  // 間の列や生き物の上を越える高さの弧。くるくる回って落ち、出る目は回った数で変わる
  const arc = Math.max(0.8 + 0.12 * k, T.top + 0.9 - Math.min(a.p0.y, a.p1.y)); // 遠くへ投げるほど高く
  const quarter = () => Math.floor(rand() * 4), angle = (2 + quarter()) * Math.PI / 2;
  d.anim = { ...a, dur: 0.3 + 0.07 * k, angle, arc, twAxis: new THREE.Vector3(dx, 0, dz), twist: quarter() * Math.PI / 2 }; // 横向きのひねりも入れて、6つの目のどれも出るように
  view.audio.sfx('jump', r.vol);
  return true;
}

// 跳び越えるマスのいちばん高い所（積んだサイコロの上・そこにいる生き物の頭）
// 生き物の頭の高さ（跳び越える時の障害物として数える）
const CREATURE_H = 0.95;
const obstacleTop = (x, z, self) => (inBounds(x, z) ? surfaceY(x, z) + (creatureAt(x, z, self) ? CREATURE_H : 0) : 0);
// 2マス跳ぶとき、間のマスの上を飛び越えるのに要る弧の高さ（生き物の足が間のマスの上にいるあいだ、障害物より上を通る）
function jumpArcMin(c, fx0, fz0, tx, tz) {
  // 跳ぶ途中の高さ：通り道のいちばん高い所を越えられる弧にする
  const mx = (fx0 + tx) / 2, mz = (fz0 + tz) / 2, top = obstacleTop(mx, mz, c);
  const y0 = surfaceY(fx0, fz0), y1 = surfaceY(tx, tz);
  let need = 0;
  for (let k = 0.02; k < 1; k += 0.02) {
    const t = ease(k);
    if (Math.abs(t - 0.5) > 0.25) continue;
    need = Math.max(need, (top + 0.1 - THREE.MathUtils.lerp(y0, y1, t)) / Math.sin(Math.PI * k));
  }
  return need;
}
// 生き物が (nx,nz) へ動く動きを始める（位置は先に書き換え、見た目の動きは anim が追う）。kind：walk・climb・hop・jump・jump1
export function startMove(c, nx, nz, kind, dur = c.walkT ?? WALK_TIME) {
  c.anim = { type: 'move', kind, fx: c.x, fz: c.z, tx: nx, tz: nz, t: 0, dur };
  c.x = nx; c.z = nz;
}

// サイコロ d の上にいる生き物が、そのサイコロを転がして進む（生き物は ride で乗ったまま）
function startRoll(c, d, dir) {
  const [dx, dz] = DIRS[dir];
  const fx0 = d.x, fz0 = d.z, fromLv = d.lv;
  const c0 = diePos(d);
  liftDie(d);
  placeDie(d, fx0 + dx, fz0 + dz);
  const pivot = c0.clone().add(new THREE.Vector3(dx * 0.5, -0.5, dz * 0.5));
  d.anim = { type: 'roll', t: 0, dur: c.rollT ?? ROLL_TIME, q0: d.q.clone(), axis: rollAxis(DIRS[dir]), pivot, off: c0.clone().sub(pivot), fromLv };
  d.owner = c.id;
  c.x = d.x; c.z = d.z;
  c.anim = { type: 'ride', die: d };
}

// サイコロごとジャンプ：足元のサイコロを rolls 回転がしながら (tx,tz) へ跳ばす（2マス先なら間の障害物を越える高さにする）
function startFlip(c, d, dir, tx, tz, rolls) {
  // サイコロごと跳ぶ。2マス先なら間のマス (mx, mz) を越える
  const [dx, dz] = DIRS[dir];
  const far = Math.abs(tx - d.x) + Math.abs(tz - d.z) >= 2, mx = d.x + dx, mz = d.z + dz;
  const p0 = diePos(d);
  liftDie(d);
  placeDie(d, tx, tz);
  const p1 = diePos(d);
  // 弧の高さと時間。1段上へ跳ぶときは高く、種族・速さの設定で時間が変わる
  let arc = (1.3 + Math.max(0, p1.y - p0.y) * 0.6) * (c.flipArc || 1), dur = FLIP_TIME * (SPECIES[c.species]?.jump ?? 1) / (c.jumpSpd || 1);
  if (far) {
    // 2マス先へ跳ぶときは、間のマスに積んだサイコロや生き物をすり抜けないよう、その上を飛び越える高さにする
    // （サイコロが間のマスの上にいるあいだ = 進み具合 0.25〜0.75 に、サイコロの下側（中心−0.6）が障害物の上を通る）
    const top = obstacleTop(mx, mz, c);
    // 間の物にぶつからない高さ。通り過ぎるのは跳び始めから 1/4〜3/4 の間で、そこでは弧が sin45° = 1/√2 倍になっている
    const need = (top + 0.75 - Math.min(THREE.MathUtils.lerp(p0.y, p1.y, 0.25), THREE.MathUtils.lerp(p0.y, p1.y, 0.75))) / Math.SQRT1_2;
    // 高く跳ぶぶん、時間も少し延ばす（1.6 倍まで）
    if (need > arc) { dur *= Math.min(1.6, Math.sqrt(need / arc)); arc = need; }
  }
  // 描く側が使う動き：始まりと終わりの位置・元の向き・回す軸と角度
  d.anim = {
    type: 'flip', t: 0, dur, p0, p1, q0: d.q.clone(),
    axis: rollAxis(DIRS[dir]), angle: rolls * Math.PI / 2, arc,
  };
  d.owner = c.id;
  c.x = tx; c.z = tz;
  // 生き物はサイコロに乗ったまま一緒に動く
  c.anim = { type: 'ride', die: d };
  view.fx.dust(new THREE.Vector3(p0.x, p0.y - 0.5, p0.z), 6);
}

// 押されたサイコロが dist マス滑る
function startSlide(c, d, dir, dist = 1) {
  const [dx, dz] = DIRS[dir];
  const fx0 = d.x, fz0 = d.z;
  liftDie(d);
  placeDie(d, fx0 + dx * dist, fz0 + dz * dist);
  d.anim = { type: 'slide', t: 0, dur: SLIDE_TIME * 0.6 + dist * 0.07 / ACT_SPEED, fx: fx0, fz: fz0, dist };
  d.owner = c.id;
}
