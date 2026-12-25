// ニューラルネットCPUの先読み（ビームサーチ）。
//
// 何をするか：いまの盤面を模擬（シミュレーター）に写し、自分の動きを数手先まで試して、サイコロが消える・つながる手を探す。
//   - 手の候補：4方向 × 8通りのやり方 ＝ 32 手（nn.js の行動の番号と同じ並び。方向×8＋やり方）。
//   - 毎手、盤面の良さ（value）が高い上位 width 個だけを残して先へ進める（ビームサーチ。全部を読むと数が爆発するため）。
//     違う手順で同じ盤面になったものは 1 つにまとめるので、残す width 個はすべて違う盤面になる。
//   - 結果は「最初の一手 → その先で見つけた一番よい盤面の良さ」の表。nn.js の nnThink が、よい手の中から重みの好みで選ぶ。
//   - 相手の手を読む：ほかの生き物が次の 1 手で取れる分を、最初の一手の良さから引く（searchCfg.rival）。
//   - 開始時より 0.3 以上よくなる手が無ければ null を返す（そのときは先読みせず、重みの方策どおりに動く）。
//
// 2つの実装がある：
//   - 新（engine:'new'、標準）：nn-sim.js を使う。積んだ列・持つ・投げる・置くまで読める。
//   - 旧（engine:'old'）：お題用の puzzle-sim.js を使う。1段のマスだけ。新旧の比較のために残してある。
import * as board from './board.js';
import { faces } from './orient.js';
import { ORIENT, act as simAct, makeState, orientOf } from './puzzle-sim.js';
import { DEEP_DEPTH, DEEP_W, DEFAULT_W, act, hashOf, makeSim, moveTimes, orientId, rivalGain, value as simValue } from './nn-sim.js';
import { features, valueState } from './nn-value.js';

// 旧実装の手の並び（[やり方, 距離]）。新実装と並びが違うので、結果を返す時に planOld の末尾で行動の番号に直している
const MOVES = [['normal', 2], ['special', 2], ['jump', 2], ['jump', 1], ['flip', 2], ['flip', 1]];
// 方向 0〜3 ＝ 上（奥）・右・下（手前）・左 の、x と z の増分
const DX = [0, 1, 0, -1], DZ = [-1, 0, 1, 0];

// 盤面をシミュレーターの形に：1段だけのマスのサイコロだけ写す（積んだ列・沈んでいる最中のものは無いものとして扱う）
function stateOf(c) {
  const { N, grid } = board, dice = [];
  for (let i = 0; i < N * N; i++) {
    const col = grid[i]; if (col.length !== 1) continue;
    const d = col[0]; if (d.state !== 'normal' || d.anim) continue;
    const f = faces(d), o = orientOf(f.t, f.n); if (o === undefined) continue;
    dice.push([i % N, (i / N) | 0, o]);
  }
  return makeState(N, [c.x, c.z], dice);
}

// 旧実装の盤面の評価で使う作業用の置き場（毎回作ると遅いので使い回す）。seen：調べ済みのマス、stk：同じ目をたどる時の積み木
const seen = new Uint8Array(4096), stk = new Int16Array(4096);
// 【旧】盤面の良さ：消えた数・連鎖・つながりかけの進み具合・サイコロへの近さ
// 同じ目で隣り合ったサイコロの塊ごとに、塊の大きさ÷必要な個数（その目の数）を足す（phi：そろいかけの進み具合）。
function valueOld(S) {
  const N = S.size, n = N * N; if (seen.length < n) return 10 * S.sunk;
  seen.fill(0, 0, n);
  let phi = 0, near = 99;
  const top = (i) => { const k = S.cell[i] - 1; return k >= 0 && S.s[k] === 0 ? ORIENT[S.o[k]].t : 0; };
  for (let i = 0; i < n; i++) {
    const t = top(i); if (!t) continue;
    const dd = Math.abs(i % N - S.cx) + Math.abs(((i / N) | 0) - S.cz); if (dd && dd < near) near = dd;
    if (seen[i]) continue;
    let sp = 0, size = 0; seen[i] = 1; stk[sp++] = i;
    while (sp) {
      const j = stk[--sp]; size++;
      const jx = j % N, jz = (j - jx) / N;
      for (let d = 0; d < 4; d++) {
        const nx = jx + DX[d], nz = jz + DZ[d]; if (nx < 0 || nz < 0 || nx >= N || nz >= N) continue;
        const q = nz * N + nx; if (seen[q] || top(q) !== t) continue;
        seen[q] = 1; stk[sp++] = q;
      }
    }
    phi += Math.min(size, t) / t;
  }
  return 10 * S.sunk + 3 * S.maxChain + phi - (near === 99 ? 0 : 0.05 * near);
}

// 【旧】先読みの結果：{ best: Map（最初の一手の番号 dir*6+j → その先で一番よかった盤面の良さ）, v0 }。開始より良くなる手が無ければ null
function planOld(c, depth, width = 8) {
  const S0 = stateOf(c), v0 = valueOld(S0), best = new Map();
  let beam = [{ S: S0, first: -1, v: v0 }];
  for (let d = 1; d <= depth; d++) {
    const next = [];
    for (const nd of beam) for (let dir = 0; dir < 4; dir++) for (let m = 0; m < MOVES.length; m++) {
      const S = simAct(nd.S, dir, MOVES[m][0], MOVES[m][1]); if (!S) continue;
      const first = nd.first < 0 ? dir * MOVES.length + m : nd.first, v = valueOld(S);
      if (!(best.get(first) >= v)) best.set(first, v);
      next.push({ S, first, v });
    }
    next.sort((a, b) => b.v - a.v);
    beam = next.slice(0, width);
    if (!beam.length) break;
  }
  let vmax = -Infinity; for (const v of best.values()) if (v > vmax) vmax = v;
  if (!(vmax - v0 >= 0.3)) return null;
  // 最初の一手の番号を、行動の番号（方向×8＋やり方）にそろえる
  const out = new Map(); for (const [first, v] of best) { const dir = (first / MOVES.length) | 0, m = MOVES[first % MOVES.length]; out.set(dir * 8 + (m[0] === 'normal' ? 0 : m[0] === 'special' ? 1 : m[0] === 'jump' ? (m[1] === 1 ? 2 : 3) : m[1] === 1 ? 4 : 5), v); }
  return { best: out, vmax };
}

// ---- 新しい先読み：積んだ列・持つ・投げる・置くまで読む（nn-sim.js）----
// 設定：w＝盤面の評価の重み、width＝ビームの幅（各手で残す盤面の数）、beta＝価値関数の混ぜ具合、budget＝時間上限（ミリ秒、0＝なし）
//   band＝一番よい手と「ほぼ同じ価値」とみなす幅（nn.js が、この幅に入る手の中から重みの好みで選ぶ）／minGain＝開始時よりこれだけ良くなる手が無ければ、先読みの答えを出さない
//   gamma＝深い手ほど価値の伸びを割り引く率（1＝割り引かない。1 未満だと、早く得られる手を好む）
// width 24・band 0 は、300〜400 試合ずつ比べて決めた（幅 8→24 で大きく強くなり、24 より広げても伸びは小さい）。gamma<1 は弱くなったので使わない
// w は浅い先読み、deepW は DEEP_DEPTH 手以上の先読みで使う評価の係数（nn-sim.js）
// rival：最初の一手ごとに、ほかの生き物が次の 1 手で取れる分の rival 倍を引く（取られそうな塊を残さず、相手が取れる塊は先に取る。0＝読まない）。
// 0.25 は、偏りのない 800 試合ずつで比べて決めた：おに相手の 1 位が 39.6%→44.4%、ふつう・つよい相手でも悪くならない。大きくすると弱くなる
export const searchCfg = { engine: 'new', w: { ...DEFAULT_W }, deepW: { ...DEEP_W }, width: 24, beta: 0, budget: 0, band: 0, minGain: 0.3, gamma: 1, rival: 0.25 }; // beta：学習した価値関数をどれだけ足すか（0＝使わない。測ったところ効果が見えなかったので、いまは使わない）
const vbuf = new Float32Array(34); // 価値関数に渡す特徴量の置き場（使い回し）
// 盤面の良さ＝手で決めた評価（nn-sim.js の value）＋ beta × 学習した価値関数。beta が 0 の間は前者だけ
const value = (S, w) => simValue(S, w) + (valueState.net && searchCfg.beta ? searchCfg.beta * valueState.net.predict(features(S, vbuf)) : 0);
// 実際の盤面（board.js）と生き物 c の状態を、nn-sim.js の模擬の盤面に写す。
//   cols：マスごとの、下から順のサイコロ番号の並び／o：サイコロごとの向き番号／s：沈み具合（0 普通・1 沈み中）／
//   ch：連鎖の数／occ：ほかの生き物がいるマス（通れない）／held：持っているサイコロ（無ければ -1）／
//   手ごとの時間は c の動きの速さと考える時間から作り、沈み中のサイコロには残り時間を付ける
export function simOf(c) {
  const { N, grid, creatures } = board, cols = new Array(N * N), o = [], s = [], ch = [], rem = [];
  const tm = moveTimes({ walkT: c.walkT, rollT: c.rollT, jumpT: c.jumpT, delay: c.ai?.delay ?? 0.3 });
  const add = (d) => { const f = faces(d); o.push(orientId(f.t, f.n)); s.push(d.state === 'sinking' ? 1 : 0); ch.push(d.chain || 0); rem.push(d.state === 'sinking' ? d.h * tm.sink : 0); return o.length - 1; };
  for (let i = 0; i < N * N; i++) cols[i] = grid[i].map(add);
  const occ = new Uint8Array(N * N), rivals = []; // rivals：手を打てるほかの生き物（相手の手を読むのに使う）
  for (const k of creatures) {
    if (k === c || k.x < 0) continue;
    occ[k.z * N + k.x] = 1;
    if (searchCfg.rival && !k.faint && !k.tricks) rivals.push({ x: k.x, z: k.z, held: k.held ? add(k.held) : -1 });
  }
  const held = c.held ? add(c.held) : -1;
  const S = makeSim(N, c.x, c.z, cols, Int8Array.from(o), Int8Array.from(s), Int8Array.from(ch), occ, held, { tm, rem });
  S.rivals = rivals;
  return S;
}
// 新しい先読み。depth 手先まで、各手で上位 width 個の盤面だけを残して進める（ビームサーチ）。
// 違う手順でも同じ盤面になることがとても多い（右→上と上→右、歩くのと跳ぶのなど。まとめないと、4 手目に残した 24 個のうち、
// 違う盤面は 4 個ほどしかなかった）。そこで、盤面の指紋（hashOf）が同じものは 1 つにまとめて、残す width 個を全部違う盤面にする。
// 前の手数までに出てきた盤面へ戻る手も捨てる。まとめた分、速くなり、同じ幅でもずっと広く読める。
// 戻り値の best は「最初の一手 → その手から始まる道筋で見つかった一番よい盤面の良さ」。
function planNew(c, depth, width) {
  const S0 = simOf(c), { gamma, minGain, rival, band } = searchCfg, w = depth >= DEEP_DEPTH ? searchCfg.deepW : searchCfg.w, v0 = value(S0, w);
  const t0 = performance.now(), lim = searchCfg.budget; // 思考ごとの時間上限（ミリ秒、0＝なし）。超えたらそこまでの読みで決める
  const gain = new Float64Array(32).fill(-Infinity), roots = new Array(32); // 最初の一手ごとの：見つかった一番よい良さ／打った直後の盤面
  // ビームに残す盤面の1件：S 盤面／v 良さ／u 割り引いた後の良さ／t ここまでの時間／fm この盤面へ行ける最初の一手の集まり（32 通りをビットで持つ）
  const credit = (fm, u) => { for (let m = fm; m; m &= m - 1) { const a = 31 - Math.clz32(m & -m); if (u > gain[a]) gain[a] = u; } }; // fm の手すべてに、良さ u を届ける
  const seen = new Set([hashOf(S0)]); // これまでの手数で出てきた盤面の指紋
  let beam = [{ S: S0, t: 0, fm: 0 }];
  for (let d = 1, gd = 1; d <= depth; d++, gd *= gamma) { // gd：d 手目の割引（gamma の d−1 乗）
    const at = new Map(), next = []; // at：この手数で出てきた盤面（指紋 → 1件）
    for (const nd of beam) if (!lim || performance.now() - t0 < lim) for (let dir = 0; dir < 4; dir++) for (let j = 0; j < 8; j++) {
      let S, v, key;
      // j は手のやり方：0 歩く・1 押す/降りる・2〜3 跳ぶ・4〜5 サイコロごと動く・6 持つ（持っていれば投げる）・7 置く
      if (j === 6 && nd.S.held >= 0) { // 投げる：出た目（1〜6）ごとの平均を価値にして、平均に近い目の盤面で先を読む
        const r = []; let sum = 0;
        for (let t = 1; t <= 6; t++) { const X = act(nd.S, dir, j, t); if (!X) break; const xv = value(X, w); r.push([X, xv]); sum += xv; }
        if (!r.length) continue;
        v = sum / r.length; S = r.reduce((a, b) => (Math.abs(b[1] - v) < Math.abs(a[1] - v) ? b : a))[0];
        key = -1 - hashOf(S); // 良さが平均なので、投げずに同じ盤面になった場合とは分ける（負の数にする）
      } else { S = act(nd.S, dir, j); if (!S) continue; key = hashOf(S); }
      if (seen.has(key)) continue;
      const a = dir * 8 + j, fm = nd.fm || 1 << a, t = nd.t + S.took, old = at.get(key); // a：行動の番号。2手目以降は、最初の一手を引き継ぐ
      if (d === 1) roots[a] = S;
      if (!old) { v ??= value(S, w); const e = { S, v, u: gd === 1 ? v : v0 + (v - v0) * gd, t, fm }; at.set(key, e); next.push(e); } // 深い手ほど、開始時からの伸びを割り引く
      else if (Math.abs(t - old.t) < 1e-6) old.fm |= fm; // 同じ盤面に同じ時間で着く：最初の一手を足す
      else if (t < old.t) { credit(old.fm, old.u); old.S = S; old.t = t; old.fm = fm; } // もっと速い手順：入れ替える（遅い方の最初の一手には、ここまでの良さだけ届ける）
      else credit(fm, old.u); // 遅い手順：良さだけ届けて、先は読まない
    }
    for (const e of next) credit(e.fm, e.u);
    if (d === depth || !next.length || (lim && performance.now() - t0 >= lim)) break;
    for (const k of at.keys()) seen.add(k);
    next.sort((a, b) => b.v - a.v); beam = next.slice(0, width); // 良い順に並べて、上位だけを次の手へ
  }
  const best = new Map(); let vmax = -Infinity; // vmax：一番よい手の価値
  gain.forEach((u, a) => { if (u === -Infinity) return; best.set(a, u); if (u > vmax) vmax = u; });
  if (!(vmax - v0 >= minGain)) return null; // 開始時とほぼ変わらない（消える・つながる見込みが無い）なら、先読みの答えは出さない
  if (rival && S0.rivals.length) { // 相手の手を読む：最初の一手ごとに、相手が次の 1 手で取れる分の rival 倍を引く
    let top = -Infinity;
    for (const [a, v] of [...best].sort((p, q) => q[1] - p[1])) {
      if (v < top - band) break; // 引く値は 0 以上なので、これより下の手は選ばれない
      const adj = v - rival * rivalGain(roots[a], w);
      best.set(a, adj); if (adj > top) top = adj;
    }
    vmax = top;
  }
  return { best, vmax };
}
// 先読みの入口。c：考える生き物、depth：何手先まで、width：ビームの幅。使う実装は searchCfg.engine で選ぶ
export function plan(c, depth, width = searchCfg.width) { return searchCfg.engine === 'old' ? planOld(c, depth, width) : planNew(c, depth, width); }
export { MOVES };
