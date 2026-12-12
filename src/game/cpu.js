// CPU の思考：PureScript で書いた思考ルーチン（src/ps.js。もとは purs/src/AI.purs）で考える
import * as AIPS from '../ps.js';
import { aiStats } from '../ai.js';
import { rand } from './rng.js';
import { faces } from './orient.js';
import { N, at, inBounds, heightAt, surfaceY, colAt, creatureAt } from './board.js';
import { settings, maxStack } from './settings.js';
import { grabbable, throwTarget, placeTarget, climbH, jumpH } from './rules.js';

// 思考ルーチンに渡す盤面（読むだけ）。サイコロは1回の思考の間だけ写しを使い回す（向きの目は使う時に計算）
let psGen = 0; // 考えるたびに1つ増やす。サイコロごとの変換結果（d._ps）がこの思考のものか見分ける
function psWorld(c) {
  const gen = ++psGen;
  // 同じサイコロは1回の思考の中で1度だけ変換する。向き（faces）は使うときに1度だけ求める
  const cv = (d) => {
    if (!d) return null;
    if (d._psGen === gen) return d._ps;
    const o = { id: d.id, x: d.x, z: d.z, lv: d.lv, state: d.state, anim: !!d.anim, top: d.top, h: d.h, chain: d.chain || 0, _f: null, get faces() { return this._f || (this._f = faces(d)); } };
    d._psGen = gen; d._ps = o;
    return o;
  };
  return {
    size: N, at: (x) => (z) => cv(at(x, z)), inBounds: (x) => (z) => inBounds(x, z), height: (x) => (z) => heightAt(x, z), surface: (x) => (z) => surfaceY(x, z),
    colAt: (x) => (z) => colAt(x, z).map(cv), creatureAt: (x) => (z) => !!creatureAt(x, z, c),
    grabbable: (dir) => cv(grabbable(c, dir)), throwTarget: (dir) => throwTarget(c, dir), placeTarget: (dir) => placeTarget(c, dir),
    climbH: climbH(), jumpH: jumpH(), pushMax: settings.pushMax, maxStack: maxStack(),
  };
}
export const psStats = { think: 0, ms: 0, errors: 0 }; // CPU が考えた回数と時間・エラーの数（テスト用）
export function cpuThink(c) {
  try {
    const t0 = performance.now();
    // CPU ごとに覚えておくこと・乱数の種（xorshift32。0 以外）
    if (!c.psCtx) c.psCtx = { seed: (1 + Math.floor(rand() * 0x7ffffffe)) | 0, mind: AIPS.emptyMind, stats: AIPS.emptyStats };
    const res = AIPS.thinkJs(psWorld(c))({ x: c.x, z: c.z, held: c.held ? { id: c.held.id, x: c.held.x, z: c.held.z, lv: c.held.lv, state: c.held.state, anim: !!c.held.anim, top: c.held.top, h: c.held.h, chain: c.held.chain || 0, faces: faces(c.held) } : null })(c.ai)(c.psCtx);
    // 計測は aiStats へ足す
    const st = res.ctx.stats;
    aiStats.think += st.think; aiStats.explore += st.explore;
    for (const { key, n } of AIPS.modesJs(res.ctx)) aiStats.modes[key] = (aiStats.modes[key] || 0) + n;
    c.psCtx = { ...res.ctx, stats: AIPS.emptyStats };
    psStats.think++; psStats.ms += performance.now() - t0;
    return res.move;
  } catch (e) {
    // 万一の時はこの回は動かない（覚えていることは消して、次はやり直す）
    if (psStats.errors++ < 3) console.warn('CPU の思考ルーチンでエラー', e);
    c.psCtx = null;
    return null;
  }
}
