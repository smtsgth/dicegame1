// CPU の思考：PureScript で書いた思考ルーチン（src/ps.js。もとは purs/src/AI.purs）で考える
import * as AIPS from '../ps.js';
import { aiStats } from '../ai.js';
import { rand } from './rng.js';
import { faces } from './orient.js';
import { N, grid, inBounds, colAt, creatures } from './board.js';
import { settings, maxStack } from './settings.js';
import { ROLL_TIME } from './constants.js';
import { grabbable, throwTarget, placeTarget, climbH, jumpH } from './rules.js';

// 思考ルーチンに渡すサイコロ（読むだけ）。サイコロごとに1つ作って使い回し、考えるたびに中身を写し直す
// （考え終わった後に思考ルーチンが持ち続けることはない）。向き（faces）は使うときに1度だけ求める
class PsDie {
  // サイコロ1個を、PureScript が読む形に写したもの。gen は「この思考の回で写したか」の印
  constructor(d) { this.d = d; this.gen = -1; this.id = d.id; this.x = 0; this.z = 0; this.lv = 0; this.state = ''; this.anim = false; this.top = 0; this.h = 0; this.chain = 0; this._f = null; }
  get faces() { return this._f || (this._f = faces(this.d)); } // 6面の目。いる時だけ計算して覚える
}
let buf = { n: -1, cells: null, heights: null, occupied: null }; // psWorld が渡すマスごとの配列（使い回す）
let psGen = 0; // 考えるたびに1つ増やす。サイコロごとの写し（d._ps）がこの思考で写し直したものか見分ける
// 思考ルーチンに渡す盤面の写し。マスごとの一番上のサイコロ・段数・ほかの生き物がいるか、と、行動の判定の窓口を持つ
function psWorld(c) {
  // 1回考えるたびに番号を進め、前の回の写しを使わないようにする
  const gen = ++psGen;
  // サイコロ d を PureScript 用の形に直す（この回にもう直していれば、それを使う）
  const cv = (d) => {
    if (!d) return null;
    const o = d._ps || (d._ps = new PsDie(d));
    if (o.gen !== gen) {
      o.gen = gen; o.x = d.x; o.z = d.z; o.lv = d.lv; o.state = d.state; o.anim = !!d.anim; o.top = d.top; o.h = d.h; o.chain = d.chain || 0; o._f = null;
    }
    return o;
  };
  // マスごとの一番上のサイコロ・段数・ほかの生き物がいるか（自分は数えない）
  // 配列は考えるたびに作らず、盤面の大きさが変わった時だけ作り直して中身を書き直す（思考ルーチンは考え終わった後に持ち続けない）
  const n = N * N;
  if (buf.n !== n) buf = { n, cells: new Array(n).fill(null), heights: new Array(n).fill(0), occupied: new Array(n).fill(false) };
  const { cells, heights, occupied } = buf;
  occupied.fill(false);
  for (let i = 0; i < n; i++) { const col = grid[i], k = col.length; heights[i] = k; cells[i] = k ? cv(col[k - 1]) : null; }
  for (const o of creatures) if (o !== c && inBounds(o.x, o.z)) occupied[o.z * N + o.x] = true;
  return {
    size: N, cells, heights, occupied, colAt: (x, z) => colAt(x, z).map(cv),
    grabbable: (dir) => cv(grabbable(c, dir)), throwTarget: (dir) => throwTarget(c, dir), placeTarget: (dir) => placeTarget(c, dir),
    climbH: climbH(), jumpH: jumpH(), pushMax: settings.pushMax, maxStack: maxStack(),
    // 1手（考える間＋転がす時間）のあいだに沈んでいるサイコロが沈む分。着く前に沈みきる連鎖は追いかけない
    sinkPerMove: ((c.ai?.delay ?? 0.3) + (c.rollT ?? ROLL_TIME)) / Math.max(0.01, settings.sinkTime),
  };
}
// 持っているサイコロを、思考に渡す形に写す
const heldInfo = (d) => ({ id: d.id, x: d.x, z: d.z, lv: d.lv, state: d.state, anim: !!d.anim, top: d.top, h: d.h, chain: d.chain || 0, faces: faces(d) });
// psStats：CPU が考えた回数・かかった時間（ミリ秒）・エラーの数。テストと速さの計測が読む
export const psStats = { think: 0, ms: 0, errors: 0 };
// CPU c の次の手 { dir, mode, dist }（動かない時は null）を返す。
// 盤面を psWorld で写して PureScript の思考（thinkJs）に渡す。c.psCtx に、その CPU の覚えていること・乱数の種・計測を持たせる
export function cpuThink(c) {
  try {
    const t0 = performance.now();
    // CPU ごとに覚えておくこと・乱数の種（xorshift32。0 以外）
    if (!c.psCtx) c.psCtx = { seed: (1 + Math.floor(rand() * 0x7ffffffe)) | 0, mind: AIPS.emptyMind, stats: AIPS.emptyStats };
    const res = AIPS.thinkJs(psWorld(c))({ x: c.x, z: c.z, held: c.held ? heldInfo(c.held) : null })(c.ai)(c.psCtx);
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
