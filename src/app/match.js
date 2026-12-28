// そろった目を沈める：判定（PureScript）の結果どおりに沈め始め、得点を足し、演出と音を出す
import * as THREE from '../../vendor/three.module.min.js';
import { CHAIN_FLASH, CHAIN_RING, CHAIN_TEXT, CLEAR_FX, FIREWORK_COLORS, GROUND_FX, HEARING, WHITE_SPARKS } from '../data/effects.js';
import { CHEER } from '../data/motion.js';
import { PIP_COLORS } from '../game/constants.js';
import { rand } from '../game/rng.js';
import { settings } from '../game/settings.js';
import { creatures, worldX, worldZ } from '../game/board.js';
import { chainMul, findMatch } from '../game/rules.js';
import { G } from './state.js';
import { view } from './view.js';

// 判定は PureScript（src/game/rules.js）。ここでは返ってきた順に沈め始め、得点を足し、演出する
// 積んだサイコロ（2段目以上）は消えない。消えるのは床に置いた1段目だけ
// サイコロ d が止まった・顔を出した時に呼ぶ。rechain の連鎖数をそろえてから、sinks を順に沈め始める
export function checkMatch(d) {
  if (!d) return;
  // 消えるかどうかの判定は PureScript（purs/src/Rules.purs）
  const m = findMatch(d);
  for (const s of m.rechain) s.chain = m.chain;
  for (const s of m.sinks) startSinking(s);
}
// 倍率を表示用の文字に（0.1 刻みなどの誤差を丸める）
export const fmtMul = (m) => String(Math.round(m * 100000) / 100000);

// 1まとまりを沈め始める：状態を sinking にして連鎖・持ち主を付け、チュートリアル・お題・得点の記録、演出（celebrate）を行う
function startSinking({ dice: list, chain, isOne, owner: ownerId, v, pts }) {
  // 連鎖の得点は、最後に動かした生き物のもの
  const owner = ownerId != null ? creatures[ownerId] : null;
  for (const d of list) { d.state = 'sinking'; d.chain = chain; d.owner = ownerId; }
  if (G.tut && ownerId != null) view.tutEvent(creatures[ownerId], { type: 'clear', chain, isOne, n: list.length });
  if (G.pz) {
    G.pz.check = true; G.pz.cleared += list.length; G.pz.maxChain = Math.max(G.pz.maxChain, chain);
    if (chain === 1 && !isOne) G.pz.runs++; // 新しい連鎖の始まり
    for (const d of list) d.sinkAt = G.pz.dm;
  }
  if (owner) {
    owner.score += pts;
    owner.maxChain = Math.max(owner.maxChain, chain);
    owner.cleared += list.length;
  }
  celebrate(list, v, chain, pts, isOne, owner);
}

// ---- 演出 ----
// CPU の空中技の難しさ：強さの設定 ＋ 連鎖 ＋ 消した数 ＋ 少しのばらつき
function cpuTrickLevel(c, chain, count) {
  return (c.ai?.trickLv ?? 3) + Math.min(3, chain - 1) + (count >= 6 ? 1 : 0) + Math.floor(rand() * 3) - 1;
}
// 消えた組の演出に使う値（中心・色・音量・控えめかどうか・広がり）
function celebrateContext(list, v, chain, owner) {
  // 消えた並びの真ん中と、いちばん高い所
  let cx = 0, cz = 0, topY = 0;
  for (const d of list) { cx += d.x; cz += d.z; topY = Math.max(topY, d.lv); }
  cx /= list.length; cz /= list.length;
  const baseY = topY + 1.05;
  const center = new THREE.Vector3(worldX(cx), baseY, worldZ(cz));
  const vol = volAt(center, owner);
  const calm = settings.fxLevel === 'calm'; // 控えめ：光の粒と輪だけ、揺れ・フラッシュ・花火なし
  let spread = 0;
  for (const d of list) spread = Math.max(spread, Math.hypot(d.x - cx, d.z - cz));
  return { list, v, chain, owner, topY, baseY, center, col: new THREE.Color(PIP_COLORS[v]), vol, near: vol > HEARING.near || owner === G.human, calm, spread };
}

// サイコロごとに：光の粒・光の柱・十字のきらめき（少しずつ時間をずらす）
function celebrateDice({ list, chain, col, near, calm }) {
  // 粒の数は、全体で多くなりすぎないように1個ぶんを決める
  const { beam, star } = CLEAR_FX, S = calm ? CLEAR_FX.calmSparks : CLEAR_FX.sparks;
  const per = Math.max(S.min, Math.min(S.max, Math.floor(S.total / list.length)));
  list.forEach((d, i) => {
    const p = new THREE.Vector3(worldX(d.x), d.lv + 1.0, worldZ(d.z));
    view.fx.burst(p, col, per, S.speed + chain * S.chain, S.size);
    if (calm) return;
    view.fx.burst(p, 0xffffff, Math.ceil(per / WHITE_SPARKS.share), WHITE_SPARKS.speed, WHITE_SPARKS.size);
    if (!near) return;
    view.fx.beam(new THREE.Vector3(p.x, d.lv + 0.02, p.z), col, beam.height + chain * beam.chainHeight, beam.life + chain * beam.chainLife, beam.radius);
    setTimeout(() => { if (G.state === 'play') view.fx.star(p, i % 2 ? 0xffffff : col, star.size + chain * star.chain, star.life); }, i * star.delay);
  });
}

// 足元に広がる光と衝撃波（二重）、得点の光、消した生き物の喜び、CPU の空中技
function celebrateGround({ list, chain, owner, topY, center, col, near, calm, spread }) {
  const { glow, homing } = GROUND_FX;
  const ground = (dy) => new THREE.Vector3(center.x, topY + dy, center.z); // 消えた並びの真ん中の、上の面から dy だけ上の点
  // 表の1行 r のとおりに、色 color の輪を広げる
  const ring = (r, color) => view.fx.ring(ground(r.y), color, spread * r.wide + r.add + chain * r.chain, r.life, r.alpha);
  if (calm) { ring(GROUND_FX.calm, col); return; }
  view.fx.glow(ground(glow.y), col, (spread + glow.add) * glow.scale, glow.life);
  for (const r of GROUND_FX.rings) ring(r, r.white ? 0xffffff : col);
  if (chain >= 2) ring(GROUND_FX.chain, CHAIN_RING);
  if (!owner) return;
  if (near) view.fx.homing(center, col, owner.mesh, Math.min(homing.max, homing.base + list.length + chain * homing.chain)); // 得点の光が消した生き物へ飛んでいく
  owner.cheer = CHEER.secs;
  if (wantsTrick(owner)) owner.trickPending = Math.max(owner.trickPending || 0, cpuTrickLevel(owner, chain, list.length)); // 技は動きが止まってから決める
}
// CPU が消した後に空中技をするか（CPU の設定の頻度で決まる）
const wantsTrick = (c) => c.isAI && !c.scripted && !G.pz && !G.tut && c.ai?.trick !== false && rand() < (c.ai?.trickRate ?? 0.5);

// 花火を打ち上げる（連鎖が増えるほど多く）
function launchFireworks({ chain, baseY, center, col, vol, spread }) {
  // 連鎖が増えるほど、輪と色を増やす（6つまで）
  const F = CLEAR_FX.fireworks, n = Math.min(F.max, chain - 1), cols = [col.getHex(), ...FIREWORK_COLORS];
  for (let k = 0; k < n; k++) {
    setTimeout(() => {
      if (G.state !== 'play') return;
      const a = Math.random() * Math.PI * 2, r = 1 + Math.random() * (spread + 2);
      view.fx.firework(new THREE.Vector3(center.x + Math.cos(a) * r, baseY, center.z + Math.sin(a) * r), cols[k % cols.length], F.height + chain * F.chain);
      view.audio.sfx('jump', vol * 0.5);
    }, k * F.gap);
  }
}
// 連鎖した時の表示と音
function celebrateChain(ctx, pts, who) {
  // mine：自分の手柄なら大きく、ほかの生き物なら控えめに
  const { v, chain, owner, center, vol, calm } = ctx, mul = fmtMul(chainMul(chain)), mine = owner === G.human;
  // 名前・連鎖数・倍率と点の3行。CPU の名前は 1P〜 に割り当てた色
  view.popup(center, `${chain} CHAIN!\n×${mul} +${pts}`, `chain${calm ? ' calm' : ''}${owner?.isAI ? ' cpu' : ''}`, owner?.slotColor, who.trim());
  view.audio.sfx('match', vol, v, chain);
  view.audio.sfx('chain', Math.max(vol, mine ? 1 : CHAIN_TEXT.otherVol), chain);
  // 自分か近くの連鎖は、画面の中央にも出す。少し小さめ（控えめの時はさらに小さく短く）
  if (mine || vol > CHAIN_TEXT.near) view.bigText(`${chain} CHAIN!!`, calm ? 1 : chain, `×${mul}`, calm ? CHAIN_TEXT.calm : CHAIN_TEXT.big, calm);
  if (!calm) chainShow(ctx, mine);
}
// 連鎖の派手な演出：画面のひかり、3連鎖からは紙吹雪と花火
function chainShow(ctx, mine) {
  const { chain, center, vol, near } = ctx, C = CLEAR_FX.confetti;
  if (mine || vol > CHAIN_TEXT.near) view.flash(chain >= 4 ? CHAIN_FLASH.big : CHAIN_FLASH.small);
  if (chain < C.from) return;
  view.fx.confetti(center, C.count + chain * C.chain, 1 + chain * C.spread);
  if (near) launchFireworks(ctx);
}
// 連鎖でない時の表示と音
function celebrateSingle({ list, v, owner, center, vol, calm }, pts, isOne, who) {
  view.popup(center, isOne ? `${who}⚀ Bonus +${pts}` : `${who}+${pts}`, isOne ? 'one' : '', owner?.slotColor);
  view.audio.sfx(isOne ? 'one' : 'match', vol, v, 1);
  const { big } = CLEAR_FX;
  if (list.length >= big.dice && !calm) { view.fx.confetti(center, big.confetti); G.shake = Math.max(G.shake, big.shake * vol); }
}
// 得点・連鎖の表示と音、紙吹雪・花火
function celebrateScore(ctx, pts, isOne) {
  const who = ctx.owner && creatures.length > 1 ? `${ctx.owner.name} ` : '';
  if (ctx.chain > 1) celebrateChain(ctx, pts, who); else celebrateSingle(ctx, pts, isOne, who);
}

// 消えた組の演出の入口：サイコロごと → 足元 → 得点・音 の順
function celebrate(list, v, chain, pts, isOne, owner) {
  const ctx = celebrateContext(list, v, chain, owner);
  celebrateDice(ctx);
  celebrateGround(ctx);
  celebrateScore(ctx, pts, isOne);
}

// 音と演出の大きさ（0〜1）：操作中の生き物のものは最大、ほかはカメラの注目点から離れるほど小さくする（遠くの CPU の音で騒がしくならない）
export function volAt(pos, owner) {
  if (owner && owner === G.human) return 1;
  const d = Math.hypot(pos.x - view.cam.target.x, pos.z - view.cam.target.z);
  return THREE.MathUtils.clamp(HEARING.full - d / HEARING.range, 0, 1);
}
// 生き物 c のいる所の音の大きさ（遠いほど小さい）
export const hearVol = (c) => volAt({ x: worldX(c.x), z: worldZ(c.z) }, c);
