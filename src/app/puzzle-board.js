// お題解きの盤面：問題のサイコロを並べる・1手前へ戻すための写し・お手本と自分の入れ替え・沈んだサイコロを消すこと
import { JUMP_TIME, ROLL_TIME, WALK_TIME } from '../game/constants.js';
import { ALL_QUATS, faceToward, topValue } from '../game/orient.js';
import { createDie, creatures, dice, liftDie, resetBoard } from '../game/board.js';
import { parseDice } from '../game/puzzle-data.js';
import { dropLabel, makeLabel } from '../gfx/label.js';
import { SPECIES, buildCreature } from '../creatures.js';
import { G } from './state.js';
import { scene } from './core.js';

// 盤面のサイコロが全部沈んだか
export const allSinking = () => { for (const d of dice) if (d.state !== 'sinking') return false; return true; };
// 問題 P のサイコロを並べる
export function placePuzzle(P) {
  for (const { x, z, top, far } of parseDice(P.d)) {
    const d = createDie(x, z);
    d.q.copy(ALL_QUATS.find((q) => topValue(q) === top && faceToward(q, 0, -1) === far));
    d.top = topValue(d.q);
  }
}
// 1手前に戻せるように、盤面（生き物・サイコロ・得点）の状態を丸ごと写し取る
export function pzSnapshot() {
  const c = creatures[0];
  return { cx: c.x, cz: c.z, facing: c.facing, score: c.score, maxChain: c.maxChain, cleared: c.cleared, moves: G.pz.moves, dm: G.pz.dm, pc: G.pz.cleared, pm: G.pz.maxChain, pr: G.pz.runs,
    dice: [...dice].filter((d) => !d.vanish).map((d) => ({ x: d.x, z: d.z, lv: d.lv, q: d.q.clone(), state: d.state, chain: d.chain, h: d.h, owner: d.owner, sinkAt: d.sinkAt })) };
}
// 写し取った状態に盤面を戻す（元に戻す・やり直し）
export function pzRestore(sn) {
  resetBoard();
  for (const s of [...sn.dice].sort((a, b) => a.lv - b.lv)) {
    const d = createDie(s.x, s.z, s.h, s.state);
    d.q.copy(s.q); d.top = topValue(d.q); d.chain = s.chain; d.owner = s.owner; d.sinkAt = s.sinkAt;
  }
  const c = creatures[0];
  c.x = sn.cx; c.z = sn.cz; c.facing = sn.facing; c.anim = null; c.score = sn.score; c.maxChain = sn.maxChain; c.cleared = sn.cleared;
  G.pz.moves = sn.moves; G.pz.dm = sn.dm; G.pz.cleared = sn.pc; G.pz.maxChain = sn.pm; G.pz.runs = sn.pr; G.pz.check = true; G.pz.solved = false;
}
// お手本と自分を入れ替える（盤面は作り直さず、見た目と名前だけ替える）
export function pzSetCreature(c, who) {
  if (c.name !== who.name || c.species !== who.species || c.color !== who.color) {
    scene.remove(c.mesh); dropLabel(c.label);
    c.mesh = buildCreature(who.species, who.color); scene.add(c.mesh);
    c.label = makeLabel(who.name, c.slotColor); scene.add(c.label);
    const sp = SPECIES[who.species];
    Object.assign(c, { name: who.name, isAI: who.isAI, species: who.species, color: who.color,
      rollT: ROLL_TIME * sp.roll, walkT: WALK_TIME * sp.walk, jumpT: JUMP_TIME * sp.jump });
  }
  c.isAI = who.isAI;
}
// どれかのサイコロが動いている最中か（動き終わるまで次の手を受け付けない）
export const diceBusy = () => { for (const d of dice) if (d.anim) return true; return false; };
// サイコロの動きが止まったら：その手より前から沈んでいたサイコロ（クリア後・お手本の終わりは全部）を盤面から外し、最後まで沈めて消す
export function pzVanish(all) {
  for (const d of dice) if (d.state === 'sinking' && !d.vanish && (all || d.sinkAt < G.pz.dm)) { d.vanish = true; liftDie(d); }
}
// 消えかけのサイコロの見た目の高さ（生き物が上に乗っていたら一緒に沈む）
export function ghostY(x, z) {
  if (G.pz) for (const d of dice) if (d.vanish && d.x === x && d.z === z) return Math.max(0, d.h);
  return 0;
}
