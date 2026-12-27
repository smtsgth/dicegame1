// ゲームの進行（時計・湧き上がり・沈み/湧きの進み・埋まり具合・終わる条件・カウントダウン・CPU の考える間隔）の窓口
// 中身は PureScript（purs/src/Progress.purs → src/ps.js）。乱数の種は rng.js が持ち、引いた分だけ進める
import * as PS from '../ps.js';
import { settings, endFill } from './settings.js';
import { randomState, setRandomState } from './rng.js';
import { N, grid, at, creatures } from './board.js';
import { SINK_TIME, RISE_TIME } from './constants.js';

// 時計を dt 秒進める：{ clock: { elapsed, level, spawnTimer }, spawns }
// 時計の窓口
export const tickClock = (clock, dt) => PS.tick({ size: N, players: creatures.length, spawn: settings.spawn })(dt)(clock);

// 湧き上がる場所 { x, z }（見つからなければ null）
// マスが埋まっているか（湧き上がる場所を探す時の条件）
const occupied = (x) => (z) => !!at(x, z);
// 湧き上がる場所を選ぶ。計算は PureScript で、乱数の続きを受け渡す
export function spawnSpot() {
  const walkers = creatures.map((c) => {
    const m = c.anim && c.anim.type === 'move';
    return { x: c.x, z: c.z, moving: !!m, fx: m ? c.anim.fx : 0, fz: m ? c.anim.fz : 0 };
  });
  const r = PS.spawnSpot({ size: N, occupied, walkers })(randomState());
  setRandomState(r.seed);
  return r.spot;
}

// 沈むサイコロ・湧き上がるサイコロの高さを進める
export const sinkStep = (d, dt, puzzle, puzzleVanish) =>
  PS.sinkStep({ puzzle, vanish: !!d.vanish, sinkTime: settings.sinkTime ?? SINK_TIME, puzzleVanish })(dt)(d.h);
export const riseStep = (d, dt) => PS.riseStep(settings.riseTime ?? RISE_TIME)(dt)(d.h); // 湧き上がりを dt 進めた高さ

// 盤面の埋まり具合（0〜1）と、終わる理由（'fill' | 'time' | ''）
export const boardFill = () => PS.boardFill(grid);
export const endReason = (fill, elapsed) => PS.endReason({ fill, endFill: endFill(), time: settings.time, elapsed }); // 試合を終える理由（時間切れ・盤面がいっぱい）。まだなら空

// カウントダウン：{ readyT, go, show }
export const countdown = (step, dt, readyT) => PS.countdown(step)(dt)(readyT);

// CPU の考える間隔を進める。戻り値が true の時だけ、その CPU が今回考える。間隔は c.ai.delay を基準にばらつかせる（乱数は rng.js）
export function thinkTick(c, dt) {
  const r = PS.thinkTimer(c.ai.delay)(dt)(c.thinkT)(randomState());
  c.thinkT = r.t;
  if (r.think) setRandomState(r.seed);
  return r.think;
}
