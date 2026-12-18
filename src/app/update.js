// 1フレームぶんゲームを進める：時計・湧き上がり・サイコロと生き物の動き・CPU の思考・終わる判定
import * as THREE from '../../vendor/three.module.min.js';
import { PIP_COLORS } from '../game/constants.js';
import { rand } from '../game/rng.js';
import { settings } from '../game/settings.js';
import { snapQuat, topValue } from '../game/orient.js';
import { createDie, creatures, dice, surfaceY, worldX, worldZ } from '../game/board.js';
import { startTricks, tickTricks } from '../game/tricks.js';
import { cpuThink } from '../game/cpu.js';
import { brain, nnThink } from '../game/nn.js';
import { boardFill, countdown, endReason, riseStep, sinkStep, spawnSpot, thinkTick, tickClock } from '../game/progress.js';
import { PZ_VANISH } from '../game/puzzle-data.js';
import { G } from './state.js';
import { COUNT_STEP, audio, fx } from './core.js';
import { removeDie } from './build.js';
import { checkMatch, volAt } from './match.js';
import { act } from './actions.js';
import { held, humanAct, mouseAct, ptr } from './input.js';
import { bigText } from './hud.js';
import { endGame } from './flow.js';
import { tutUpdate } from './tutorial-mode.js';
import { diceBusy, pzUpdate, pzVanish } from './puzzle-mode.js';

export const ease = (t) => t * t * (3 - 2 * t);

// サイコロの動き・沈み・湧き上がりを 1 コマ進める
function updateDice(dt) {
  for (const d of [...dice]) {
    if (d.anim) {
      d.anim.t += dt / d.anim.dur;
      if (d.anim.t >= 1 && d.anim.type === 'held') d.anim.t = 1; // 持っている間はそのまま
      else if (d.anim.t >= 1) {
        const A = d.anim;
        if (A.type === 'roll' || A.type === 'flip') {
          const qr = new THREE.Quaternion().setFromAxisAngle(A.axis, A.type === 'flip' ? A.angle : Math.PI / 2);
          if (A.twist) qr.multiply(new THREE.Quaternion().setFromAxisAngle(A.twAxis, A.twist));
          d.q.copy(qr.multiply(A.q0));
          snapQuat(d.q);
          d.top = topValue(d.q);
        }
        if (A.type === 'roll' && A.fromLv <= d.lv) {
          // 次の面に倒れた「コトン」
          const p = new THREE.Vector3(worldX(d.x), d.lv, worldZ(d.z));
          audio.sfx('rollend', volAt(p, creatures[d.owner]) * 0.8);
        }
        if (A.type === 'roll' && A.fromLv > d.lv) {
          // 積んだ上から転がり落ちた：下まで落とす
          d.anim = { type: 'fall', t: 0, dur: 0.1 + 0.09 * (A.fromLv - d.lv), y0: A.fromLv + 0.5 };
          continue;
        }
        if (A.type === 'flip' || A.type === 'fall') {
          const p = new THREE.Vector3(worldX(d.x), d.lv, worldZ(d.z));
          fx.dust(p, A.soft ? 3 : A.type === 'flip' ? 10 : 6);
          const v = volAt(p, creatures[d.owner]) * (A.soft ? 0.5 : 1);
          audio.sfx('land', v);
          if (!A.soft) G.shake = Math.max(G.shake, 0.1 * v);
        }
        if (d.anim.type === 'slide' && d.anim.dist > 1 && d.lv === 0) {
          const p = new THREE.Vector3(worldX(d.x), 0.1, worldZ(d.z));
          fx.dust(p, 8); G.shake = Math.max(G.shake, 0.06 * volAt(p));
          audio.sfx('land', volAt(p));
        }
        d.anim = null;
        checkMatch(d);
        // お題：サイコロの動きが全部止まったら、その手より前から沈んでいたサイコロはすぐ盤面から外す（見た目は沈みながら消える）
        if (G.pz && !diceBusy()) pzVanish(false);
      }
    } else if (d.state === 'sinking') {
      // お題では、次にサイコロを動かす手が終わるまで沈みかけで残り（チェインを繋げられる）、その後は最後まで沈んで消える
      const sk = sinkStep(d, dt, !!G.pz, PZ_VANISH);
      d.h = sk.h;
      if (sk.gone) {
        // 消える瞬間：かけらと小さなきらめき
        const p = new THREE.Vector3(worldX(d.x), d.lv + 0.1, worldZ(d.z));
        if (volAt(p) > 0.05 && settings.fxLevel !== 'calm') { fx.shards(p, PIP_COLORS[d.top], 5); fx.star(p, PIP_COLORS[d.top], 1.2, 0.35); }
        if (d.vanish) dice.delete(d); else removeDie(d); // お題で外したサイコロは盤面にもういない
      }
    } else if (d.state === 'rising') {
      const rs = riseStep(d, dt);
      d.h = rs.h;
      if (rs.done) { d.state = 'normal'; checkMatch(d); }
    }
  }
}

// 生き物の動きを進め、手が空いたら CPU は考え、人は操作を受け付ける
function updateCreatures(dt) {
  for (const c of creatures) {
    const a = c.anim;
    if (a) {
      if (a.type === 'move') {
        a.t += dt / a.dur;
        if (a.t >= 1) {
          c.anim = null;
          if (a.kind === 'jump' || a.kind === 'hop') {
            const p = new THREE.Vector3(worldX(c.x), surfaceY(c.x, c.z), worldZ(c.z));
            fx.dust(p, a.kind === 'jump' ? 8 : 5);
            audio.sfx('land', volAt(p, c));
          }
        }
      } else if (a.type === 'ride' && !a.die.anim) c.anim = null;
    }
    if (c.anim) continue;
    if (c.scripted) continue;
    tickTricks(c, dt);
    if (c.isAI && c.trickPending && !c.tricks && !c.held) {
      // 消した後の空中技（大きな連鎖では2つ続ける）。決め終わるまで考えない
      const L = c.trickPending; c.trickPending = 0;
      startTricks(c, L, L >= 7 && rand() < 0.5 ? 2 : 1);
      continue;
    }
    if (c.isAI && c.tricks) continue;
    if (c.isAI) {
      if (thinkTick(c, dt)) {
        const mv = c.ai.nn ? nnThink(c) : cpuThink(c);
        if (brain.watch && mv && !c.ai.nn) brain.watch(c, mv);
        if (mv) act(c, mv.dir, mv.mode, mv.dist ?? 2);
      }
    } else if (c === G.human && ptr.id !== null && !ptr.dragging && (ptr.moving || performance.now() - ptr.t0 > 260)) {
      ptr.moving = true;
      mouseAct();
    } else if (c === G.human && held.size) {
      let best = -1, bt = -1;
      for (const [d, t] of held) if (t > bt) { bt = t; best = d; }
      humanAct(best);
    }
  }
}

export function update(dt) {
  if (G.state === 'ready') {
    // 3, 2, 1 とカウントダウンしてから GO!
    const cd = countdown(COUNT_STEP, dt, G.readyT);
    G.readyT = cd.readyT;
    if (cd.go) {
      // GO! と同時に全員動ける（CPU もすぐ考え始める）
      G.state = 'play'; for (const c of creatures) if (c.isAI) c.thinkT = rand() * 0.05;
      bigText('GO!', 3); audio.sfx('ui', 1); audio.sfx('match', 0.8, 6, 1); }
    else if (cd.show) { bigText(String(cd.show), 2); audio.sfx('ui', 0.9); }
    return;
  }
  if (G.state !== 'play') return;
  if (G.tut) tutUpdate(dt);
  if (G.pz) pzUpdate(dt);
  // 時計・レベル・湧き上がり（PureScript：src/game/progress.js）
  const tk = tickClock({ elapsed: G.elapsed, level: G.level, spawnTimer: G.spawnTimer }, dt);
  ({ elapsed: G.elapsed, level: G.level, spawnTimer: G.spawnTimer } = tk.clock);
  for (let i = 0; i < tk.spawns; i++) spawnDie();

  updateDice(dt);
  updateCreatures(dt);

  G.fill = boardFill();
  if (G.tut || G.pz) return;
  const end = endReason(G.fill, G.elapsed);
  if (end) endGame(end);
}

function spawnDie() {
  // 場所は PureScript が決める（空いたマス。生き物がいるマスと移動中に離れたばかりのマスは避ける）
  const spot = spawnSpot();
  if (spot) {
    const { x, z } = spot;
    createDie(x, z, 0, 'rising');
    const p = new THREE.Vector3(worldX(x), 0.05, worldZ(z));
    fx.spread(p, 0xffffff, 1.3, 0.3); // 中心から広がる小さな光の円（短く）
    fx.beam(p, 0xcfe8ff, 2.2, 0.45, 0.6);
    audio.sfx('spawn', volAt(p) * 0.6);
  }
}
