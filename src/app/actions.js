// 生き物の行動：判定（PureScript）で決まった行動どおりに、生き物とサイコロを動かし、音を出す
import { ACT_VOL, LEAP, WALK_UP } from '../data/moves.js';
import { DIRS, HOP_TIME, WALK_TIME } from '../game/constants.js';
import { at, colAt } from '../game/board.js';
import { decideAct } from '../game/rules.js';
import { grabDie, placeHeld, throwDie } from './carry.js';
import { jumpArcMin, startFlip, startRoll, startSlide } from './die-moves.js';
import { G, live } from './state.js';
import { hearVol } from './match.js';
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
  if (!ok) return false;
  if (rep.rec && c === G.human) recAct('a', dir, mode, dist);
  if (G.tut) view.tutRecord(c);
  return true;
}
// 音を鳴らす
const sfx = (name, vol) => view.audio.sfx(name, vol);
// 生き物だけが動く行動。kind 動きの種類、se 音、vol 音の大きさ、dur 所要時間（決めなければ歩く速さ）
const stepTo = (kind, se = '', vol = 1, dur = null) => (c, a, { vol: v }) => { startMove(c, a.x, a.z, kind, dur?.(c)); if (se) sfx(se, v * vol); return true; };
// 決まった行動（decideAct の kind）ごとの動かし方と音。a は決まった行動、o は { here 足元のサイコロ, dir 向き, vol 音の大きさ }。動けたら true
const DO = {
  none: () => false,
  bump: (c, a, { vol }) => { sfx('bump', vol * ACT_VOL.bump); return false; },
  walk: stepTo('walk'),
  step: stepTo('walk', 'step', ACT_VOL.step),
  hop: stepTo('hop', 'hop', 1, (c) => HOP_TIME / (c.jumpSpd || 1)),
  climb: stepTo('climb', 'climb', 1, (c) => (c.walkT ?? WALK_TIME) * WALK_UP.climb),
  jump1: stepTo('jump1', 'jump', 1, (c) => c.jumpT * WALK_UP.jump1),
  jump(c, a, { vol }) { // 2マス跳ぶ：高い所を越えるときは、弧を高くして時間も延ばす
    const arcMin = jumpArcMin(c, c.x, c.z, a.x, a.z);
    startMove(c, a.x, a.z, 'jump', c.jumpT * (arcMin > LEAP.arc ? Math.min(LEAP.slowest, Math.sqrt(arcMin / LEAP.arc)) : 1));
    c.anim.arcMin = arcMin;
    sfx('jump', vol);
    return true;
  },
  flip(c, a, { here, dir, vol }) { // サイコロごと跳ぶ。跳び先にサイコロがあればその上に積み、無ければ rolls 回転がって着地
    startFlip(c, here, dir, a.x, a.z, a.rolls);
    sfx('jump', vol); sfx('roll', vol * ACT_VOL.flipRoll);
    return true;
  },
  // 転がす：足元のサイコロ here を dir へ1マス
  roll(c, a, { here, dir, vol }) { startRoll(c, here, dir); sfx('roll', vol); return true; },
  push(c, a, { dir, vol }) { // 押し飛ばし：列をまるごと dist マス滑らせる（下から順に動かすと同じ段に積まれる）
    for (const d of [...colAt(a.x, a.z)]) startSlide(c, d, dir, a.dist);
    startMove(c, a.x, a.z, 'walk', c.walkT); sfx('push', vol);
    return true;
  },
  grab: (c, a, { dir }) => grabDie(c, dir),
  throw: (c, a, { dir }) => throwDie(c, dir),
  place: (c, a, { dir }) => placeHeld(c, dir), // Shift+K：持っていればそっと置く
};
// 行動 a で、生き物かサイコロがメニューの場所（G.keepOut）へ入るか
function entersMenu(a, dir) {
  if (!G.keepOut || a.x === undefined) return false;
  const [dx, dz] = DIRS[dir], far = a.kind === 'push' ? a.dist : 0;
  return G.keepOut(a.x, a.z) || G.keepOut(a.x + dx * far, a.z + dz * far);
}
// 実際に動かす部分。何が起きるかは decideAct（src/game/rules.js の窓口から PureScript）が決め、ここは上の表のとおりに動きと音を始める
export function actRaw(c, dir, mode = 'normal', dist = 2) {
  if (!live() || c.anim || c.tricks || c.faint) return false; // 技を決めている間・倒れている間は動かない
  c.facing = dir;
  const o = { here: at(c.x, c.z), dir, vol: hearVol(c) }, a = decideAct(c, dir, mode, dist);
  if (G.state === 'title' && entersMenu(a, dir)) return false; // タイトルでは、メニューの場所へ入らない
  return DO[a.kind](c, a, o);
}

// 生き物が (nx,nz) へ動く動きを始める（位置は先に書き換え、見た目の動きは anim が追う）。kind：walk・climb・hop・jump・jump1
export function startMove(c, nx, nz, kind, dur = c.walkT ?? WALK_TIME) {
  c.anim = { type: 'move', kind, fx: c.x, fz: c.z, tx: nx, tz: nz, t: 0, dur };
  c.x = nx; c.z = nz;
}
