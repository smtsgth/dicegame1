// 1フレームぶんゲームを進める：時計・湧き上がり・サイコロと生き物の動き・CPU の思考・終わる判定
import * as THREE from '../../vendor/three.module.min.js';
import { HEARING, SPAWN_BEAM, SPAWN_FX, VANISH_FX } from '../data/effects.js';
import { FALL, LANDING, LAND_DUST, START } from '../data/moves.js';
import { COUNT_STEP, PIP_COLORS } from '../game/constants.js';
import { rand } from '../game/rng.js';
import { settings } from '../game/settings.js';
import { snapQuat, topValue } from '../game/orient.js';
import { createDie, creatures, dice, surfaceY, worldX, worldZ } from '../game/board.js';
import { startTricks, tickTricks } from '../game/tricks.js';
import { cpuThink } from '../game/cpu.js';
import { brain, nnThink } from '../game/nn.js';
import { gameClock } from '../game/nn-value.js';
import { boardFill, countdown, endReason, riseStep, sinkStep, spawnSpot, thinkTick, tickClock } from '../game/progress.js';
import { PZ_VANISH } from '../data/puzzle-levels.js';
import { G } from './state.js';
import { removeDie } from './setup.js';
import { checkMatch, volAt } from './match.js';
import { act } from './actions.js';
import { view } from './view.js';
import { recTick } from './replay.js';

export { ease } from '../game/constants.js';

// 転がし・サイコロごとジャンプの終わり：回した分だけ向きを変え、上の目を決める
function settleTurn(d, A) {
  // 回した分を元の向き q0 に足す。小さな誤差は snapQuat で 90 度きざみにそろえる
  const qr = new THREE.Quaternion().setFromAxisAngle(A.axis, A.type === 'flip' ? A.angle : Math.PI / 2);
  if (A.twist) qr.multiply(new THREE.Quaternion().setFromAxisAngle(A.twAxis, A.twist));
  d.q.copy(qr.multiply(A.q0));
  snapQuat(d.q);
  d.top = topValue(d.q);
}
// 着地した所の音・土ぼこり・画面の揺れ。A.soft：そっと置いた時は控えめ
function landEffects(d, A) {
  const p = new THREE.Vector3(worldX(d.x), d.lv, worldZ(d.z));
  if (A.type === 'roll') view.audio.sfx('rollend', volAt(p, creatures[d.owner]) * LANDING.roll); // 次の面に倒れた「コトン」
  else if (A.type === 'flip' || A.type === 'fall') {
    view.fx.dust(p, LAND_DUST[A.soft ? 'soft' : A.type]);
    const v = volAt(p, creatures[d.owner]) * (A.soft ? LANDING.soft : 1);
    view.audio.sfx('land', v);
    if (!A.soft) G.shake = Math.max(G.shake, LANDING.shake * v);
  } else if (A.type === 'slide' && A.dist > 1 && d.lv === 0) {
    p.y = LANDING.slideY;
    view.fx.dust(p, LAND_DUST.slide); G.shake = Math.max(G.shake, LANDING.slideShake * volAt(p));
    view.audio.sfx('land', volAt(p));
  }
}
// 動きが終わったサイコロの後始末（向きを決める・着地の音と土ぼこり・そろい判定）
// A.type：roll 転がし／flip サイコロごとジャンプ／fall 落下／slide 滑り／held 持たれている。着いたらそろい判定（checkMatch）へ
function finishAnim(d) {
  const A = d.anim;
  if (A.type === 'roll' || A.type === 'flip') settleTurn(d, A);
  if (A.type === 'roll' && A.fromLv > d.lv) {
    // 積んだ上から転がり落ちた：下まで落とす
    d.anim = { type: 'fall', t: 0, dur: FALL.secs + FALL.perLv * (A.fromLv - d.lv), y0: A.fromLv + 0.5 };
    return;
  }
  landEffects(d, A);
  d.anim = null;
  checkMatch(d);
  // お題：サイコロの動きが全部止まったら、その手より前から沈んでいたサイコロはすぐ盤面から外す（見た目は沈みながら消える）
  if (G.pz && !view.diceBusy()) view.pzVanish(false);
}
// 動いている最中のサイコロを進める。終わったら後始末へ
function stepMoving(d, dt) {
  const A = d.anim;
  A.t += dt / A.dur;
  if (A.t < 1) return;
  if (A.type === 'held') A.t = 1; else finishAnim(d); // 持っている間はそのまま
}
// 沈み中のサイコロを進める。h が 0 になったら消す
function stepSinking(d, dt) {
  // お題では、次にサイコロを動かす手が終わるまで沈みかけで残り（チェインを繋げられる）、その後は最後まで沈んで消える
  const sk = sinkStep(d, dt, !!G.pz, PZ_VANISH);
  d.h = sk.h;
  if (!sk.gone) return;
  // 消える瞬間：かけらと小さなきらめき
  const p = new THREE.Vector3(worldX(d.x), d.lv + VANISH_FX.y, worldZ(d.z));
  if (volAt(p) > HEARING.near && settings.fxLevel !== 'calm') { view.fx.shards(p, PIP_COLORS[d.top], VANISH_FX.shards); view.fx.star(p, PIP_COLORS[d.top], ...VANISH_FX.star); }
  if (d.vanish) dice.delete(d); else removeDie(d); // お題で外したサイコロは盤面にもういない
}
// 湧き上がり中のサイコロを進める。h が 1 になったら普通のサイコロになる
function stepRising(d, dt) {
  const rs = riseStep(d, dt);
  d.h = rs.h;
  if (rs.done) { d.state = 'normal'; checkMatch(d); }
}
// 全部のサイコロを 1 コマ進める（途中で消える物があるので、写しの上で回す）
function updateDice(dt) {
  for (const d of [...dice]) {
    if (d.anim) stepMoving(d, dt);
    else if (d.state === 'sinking') stepSinking(d, dt);
    else if (d.state === 'rising') stepRising(d, dt);
  }
}

// 生き物の動き（歩く・跳ぶ・サイコロに乗って運ばれる）を進める。終わったら c.anim を空にする
function stepAnim(c, dt) {
  const a = c.anim;
  if (a.type === 'ride') { if (!a.die.anim) c.anim = null; return; }
  if (a.type !== 'move') return;
  a.t += dt / a.dur;
  if (a.t < 1) return;
  c.anim = null;
  if (a.kind !== 'jump' && a.kind !== 'hop') return;
  const p = new THREE.Vector3(worldX(c.x), surfaceY(c.x, c.z), worldZ(c.z)); // 着地
  view.fx.dust(p, LAND_DUST[a.kind]);
  view.audio.sfx('land', volAt(p, c));
}
// 消した後の空中技を決める（大きな連鎖では2つ続ける）
function showTrick(c) {
  const L = c.trickPending; c.trickPending = 0;
  startTricks(c, L, L >= 7 && rand() < 0.5 ? 2 : 1);
}
// 手の空いた CPU の番：待っている空中技があれば決め、無ければ考えて動く（nn なら nnThink、そうでなければ cpuThink）。空中技の最中は考えない
function cpuTurn(c, dt) {
  if (c.trickPending && !c.tricks && !c.held) { showTrick(c); return; }
  if (c.tricks || !thinkTick(c, dt)) return;
  const mv = c.ai.nn ? nnThink(c) : cpuThink(c); if (!mv) return;
  if (brain.watch && !c.ai.nn) brain.watch(c, mv);
  act(c, mv.dir, mv.mode, mv.dist ?? 2);
}
// 生き物の動きを進め、手が空いたら CPU は考え、人は操作を受け付ける
function updateCreatures(dt) {
  for (const c of creatures) {
    if (c.anim) stepAnim(c, dt);
    if (c.anim || c.scripted) continue;
    tickTricks(c, dt);
    if (c.isAI) cpuTurn(c, dt);
    else if (c === G.human) view.humanControl(c);
  }
}

// 始まる前：3, 2, 1 と数えてから GO!
function tickReady(dt) {
  const cd = countdown(COUNT_STEP, dt, G.readyT);
  G.readyT = cd.readyT;
  if (cd.go) {
    // GO! と同時に全員動ける（CPU もすぐ考え始める）
    G.state = 'play'; for (const c of creatures) if (c.isAI) c.thinkT = rand() * START.go;
    view.bigText('GO!', 3); view.audio.sfx('ui', 1); view.audio.sfx('match', 0.8, 6, 1);
  } else if (cd.show) { view.bigText(String(cd.show), 2); view.audio.sfx('ui', 0.9); }
}
// サイコロと生き物を 1 コマ進める（タイトル画面の後ろの対戦も、これを使う）
export function updateBoard(dt) { updateDice(dt); updateCreatures(dt); }

// 1コマ（dt 秒）進める。ready ならカウントダウン、play なら 時計 → サイコロ → 生き物 → 終了判定 の順。
// 画面の部品に触る所はすべて view 経由（学習・Node では何もしない）
export function update(dt) {
  if (G.state === 'ready' || G.state === 'play') recTick(dt);
  if (G.state === 'ready') { tickReady(dt); return; }
  if (G.state !== 'play') return;
  if (G.tut) view.tutUpdate(dt);
  if (G.pz) view.pzUpdate(dt);
  // 時計・レベル・湧き上がり（PureScript：src/game/progress.js）
  const tk = tickClock({ elapsed: G.elapsed, level: G.level, spawnTimer: G.spawnTimer }, dt);
  ({ elapsed: G.elapsed, level: G.level, spawnTimer: G.spawnTimer } = tk.clock);
  for (let i = 0; i < tk.spawns; i++) spawnDie();
  gameClock.left = settings.time > 0 ? Math.max(0, 1 - G.elapsed / settings.time) : 0.5; // CPU の価値の見積もりに渡す残り時間

  updateBoard(dt);

  G.fill = boardFill();
  if (G.tut || G.pz) return;
  const end = endReason(G.fill, G.elapsed);
  if (end) view.endGame(end);
}

// 湧き上がりを1つ起こす（小さい状態の rising で作り、大きくなったら普通のサイコロになる）
export function spawnDie() {
  // 場所は PureScript が決める（空いたマス。生き物がいるマスと移動中に離れたばかりのマスは避ける）
  const spot = spawnSpot();
  if (spot) {
    const { x, z } = spot;
    createDie(x, z, 0, 'rising');
    const p = new THREE.Vector3(worldX(x), SPAWN_FX.y, worldZ(z));
    view.fx.spread(p, 0xffffff, ...SPAWN_FX.spread); // 中心から広がる小さな光の円（短く）
    view.fx.beam(p, SPAWN_BEAM, ...SPAWN_FX.beam);
    view.audio.sfx('spawn', volAt(p) * SPAWN_FX.vol);
  }
}
