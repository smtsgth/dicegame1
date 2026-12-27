// ニューラルネットCPUの先読み（ビームサーチ）。
//
// 何をするか：いまの盤面を模擬（シミュレーター）に写し、自分の動きを数手先まで試して、サイコロが消える・つながる手を探す。
//   - 手の候補：4方向 × 8通りのやり方 ＝ 32 手（nn.js の行動の番号と同じ並び。方向×8＋やり方）。
//   - 毎手、盤面の良さ（value）が高い上位 width 個だけを残して先へ進める（ビームサーチ。全部を読むと数が爆発するため）。
//     違う手順で同じ盤面になったものは 1 つにまとめるので、残す width 個はすべて違う盤面になる。
//   - 結果は「最初の一手 → その先で見つけた一番よい盤面の良さ」の表。nn.js の nnThink が、よい手の中から重みの好みで選ぶ。
//   - 相手の手を読む：ほかの生き物が次の 1 手で取れる分を、最初の一手の良さから引く（searchCfg.rival）。
//   - 開始時より 0.3 以上よくなる手が無ければ null を返す（そのときは先読みせず、重みの方策どおりに動く）。
import * as board from './board.js';
import { faces } from './orient.js';
import { DEEP_DEPTH, DEEP_W, DEFAULT_W, act, hashOf, makeSim, moveTimes, orientId, rivalGain, value as simValue } from './nn-sim.js';
import { features, valueState } from './nn-value.js';

// ---- 読み方の設定 ----
// 設定：w＝盤面の評価の重み、width＝ビームの幅（各手で残す盤面の数）、beta＝価値関数の混ぜ具合、budget＝時間上限（ミリ秒、0＝なし）
//   band＝一番よい手と「ほぼ同じ価値」とみなす幅（nn.js が、この幅に入る手の中から重みの好みで選ぶ）／minGain＝開始時よりこれだけ良くなる手が無ければ、先読みの答えを出さない
//   gamma＝深い手ほど価値の伸びを割り引く率（1＝割り引かない。1 未満だと、早く得られる手を好む）
// width 24・band 0 は、300〜400 試合ずつ比べて決めた（幅 8→24 で大きく強くなり、24 より広げても伸びは小さい）。gamma<1 は弱くなったので使わない
// w は浅い先読み、deepW は DEEP_DEPTH 手以上の先読みで使う評価の係数（nn-sim.js）
// rival：最初の一手ごとに、ほかの生き物が次の 1 手で取れる分の rival 倍を引く（取られそうな塊を残さず、相手が取れる塊は先に取る。0＝読まない）。
// 0.25 は、偏りのない 800 試合ずつで比べて決めた：おに相手の 1 位が 39.6%→44.4%、ふつう・つよい相手でも悪くならない。大きくすると弱くなる
// beta：学習した価値関数をどれだけ足すか（0＝使わない。測ったところ効果が見えなかったので、いまは使わない）
export const searchCfg = { w: { ...DEFAULT_W }, deepW: { ...DEEP_W }, width: 24, beta: 0, budget: 0, band: 0, minGain: 0.3, gamma: 1, rival: 0.25 };
const vbuf = new Float32Array(34); // 価値関数に渡す特徴量の置き場（使い回し）
// 盤面の良さ＝手で決めた評価（nn-sim.js の value）＋ beta × 学習した価値関数。beta が 0 の間は前者だけ
const value = (S, w) => simValue(S, w) + (valueState.net && searchCfg.beta ? searchCfg.beta * valueState.net.predict(features(S, vbuf)) : 0);
// 実際の盤面（board.js）と生き物 c の状態を、nn-sim.js の模擬の盤面に写す。
//   cols：マスごとの、下から順のサイコロ番号の並び／o：サイコロごとの向き番号／s：沈み具合（0 普通・1 沈み中）／
//   ch：連鎖の数／occ：ほかの生き物がいるマス（通れない）／held：持っているサイコロ（無ければ -1）／
//   手ごとの時間は c の動きの速さと考える時間から作り、沈み中のサイコロには残り時間を付ける
export function simOf(c) {
  // 今の盤面を、先読み用の軽い形に写す：マスごとのサイコロの番号と、番号ごとの向き・状態・連鎖・残り時間
  const { N, grid, creatures } = board, cols = new Array(N * N), o = [], s = [], ch = [], rem = [];
  const tm = moveTimes({ walkT: c.walkT, rollT: c.rollT, jumpT: c.jumpT, delay: c.ai?.delay ?? 0.3 });
  // サイコロを1個写して、その番号を返す
  const add = (d) => {
    const f = faces(d), sinking = d.state === 'sinking';
    o.push(orientId(f.t, f.n)); s.push(sinking ? 1 : 0); ch.push(d.chain || 0); rem.push(sinking ? d.h * tm.sink : 0);
    return o.length - 1;
  };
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
// 盤面 S で方向 dir にやり方 j の手を打った結果。打てなければ null。
//   j は手のやり方：0 歩く・1 押す/降りる・2〜3 跳ぶ・4〜5 サイコロごと動く・6 持つ（持っていれば投げる）・7 置く
//   戻り値：S 打った後の盤面／v 良さ（投げる手だけ。ほかは null で、呼んだ側が必要になった時に測る）／key 盤面の指紋
function child(S, dir, j, w) {
  if (j !== 6 || S.held < 0) { const X = act(S, dir, j); return X && { S: X, v: null, key: hashOf(X) }; }
  // 投げる：出た目（1〜6）ごとの平均を価値にして、平均に近い目の盤面で先を読む
  const r = []; let sum = 0;
  for (let t = 1; t <= 6; t++) { const X = act(S, dir, j, t); if (!X) break; const xv = value(X, w); r.push([X, xv]); sum += xv; }
  if (!r.length) return null;
  // 平均に最も近い結果を、代表の盤面として残す
  const v = sum / r.length, X = r.reduce((a, b) => (Math.abs(b[1] - v) < Math.abs(a[1] - v) ? b : a))[0];
  return { S: X, v, key: -1 - hashOf(X) }; // 良さが平均なので、投げずに同じ盤面になった場合とは分ける（負の数にする）
}

// 相手の手を読む：最初の一手ごとに、相手が次の 1 手で取れる分の rival 倍を引く。best を書き換えて、引いた後の一番よい価値を返す
function subtractRivals(best, roots, w) {
  const { rival, band } = searchCfg; let top = -Infinity;
  for (const [a, v] of [...best].sort((p, q) => q[1] - p[1])) {
    if (v < top - band) break; // 引く値は 0 以上なので、これより下の手は選ばれない
    const adj = v - rival * rivalGain(roots[a], w);
    best.set(a, adj); if (adj > top) top = adj;
  }
  return top;
}

// ビームに残す盤面の1件：S 盤面／v 良さ／u 割り引いた後の良さ／t ここまでの時間／fm この盤面へ行ける最初の一手の集まり（32 通りをビットで持つ）
// fm の手すべてに、良さ u を届ける
function credit(gain, fm, u) { for (let m = fm; m; m &= m - 1) { const a = 31 - Math.clz32(m & -m); if (u > gain[a]) gain[a] = u; } }
// ビームの1件 nd から打てる手を全部試し、この手数の盤面（layer.at 指紋 → 1件、layer.next 出てきた順）に加える。roots：1手目の時だけ、打った直後の盤面を入れる
function expand(nd, layer, roots) {
  for (let a = 0; a < 32; a++) { // a：行動の番号（方向 × 8 ＋ やり方）。2手目以降は、最初の一手を引き継ぐ
    const ch = child(nd.S, a >> 3, a & 7, layer.w); if (!ch || layer.seen.has(ch.key)) continue;
    if (roots) roots[a] = ch.S;
    merge(layer, ch, nd.t + ch.S.took, nd.fm || 1 << a);
  }
}
// 手を打った後の盤面 ch（時間 t、最初の一手 fm）を加える。同じ盤面がもうあれば、1 件にまとめる
function merge({ at, next, gain, w, v0, gd }, { S, v: known, key }, t, fm) {
  const old = at.get(key);
  if (!old) {
    const v = known ?? value(S, w), e = { S, v, u: gd === 1 ? v : v0 + (v - v0) * gd, t, fm }; // u：深い手ほど、開始時からの伸びを割り引く
    at.set(key, e); next.push(e);
  } else if (Math.abs(t - old.t) < 1e-6) old.fm |= fm; // 同じ盤面に同じ時間で着く：最初の一手を足す
  else if (t < old.t) { credit(gain, old.fm, old.u); old.S = S; old.t = t; old.fm = fm; } // もっと速い手順：入れ替える（遅い方の最初の一手には、ここまでの良さだけ届ける）
  else credit(gain, fm, old.u); // 遅い手順：良さだけ届けて、先は読まない
}

// 先読みの入口。c：考える生き物、depth：何手先まで、width：ビームの幅。
// depth 手先まで、各手で上位 width 個の盤面だけを残して進める（ビームサーチ）。
// 違う手順でも同じ盤面になることがとても多い（右→上と上→右、歩くのと跳ぶのなど。まとめないと、4 手目に残した 24 個のうち、
// 違う盤面は 4 個ほどしかなかった）。そこで、盤面の指紋（hashOf）が同じものは 1 つにまとめて、残す width 個を全部違う盤面にする。
// 前の手数までに出てきた盤面へ戻る手も捨てる。まとめた分、速くなり、同じ幅でもずっと広く読める。
// 戻り値は { best：最初の一手（行動の番号）→ その手から始まる道筋で見つかった一番よい盤面の良さ, vmax }。よくなる手が無ければ null
export function plan(c, depth, width = searchCfg.width) {
  const { gamma, minGain, rival, budget } = searchCfg, w = depth >= DEEP_DEPTH ? searchCfg.deepW : searchCfg.w;
  const S0 = simOf(c), v0 = value(S0, w);
  // 思考ごとの時間上限（ミリ秒、0＝なし）。超えたらそこまでの読みで決める
  const until = budget ? performance.now() + budget : Infinity, inTime = () => until === Infinity || performance.now() < until;
  const gain = new Float64Array(32).fill(-Infinity), roots = new Array(32); // 最初の一手ごとの：見つかった一番よい良さ／打った直後の盤面
  const seen = new Set([hashOf(S0)]); // これまでの手数で出てきた盤面の指紋
  let beam = [{ S: S0, t: 0, fm: 0 }];
  for (let d = 1, gd = 1; d <= depth; d++, gd *= gamma) { // gd：d 手目の割引（gamma の d−1 乗）
    const layer = { at: new Map(), next: [], seen, gain, w, v0, gd };
    for (const nd of beam) if (inTime()) expand(nd, layer, d === 1 ? roots : null);
    const { at, next } = layer;
    for (const e of next) credit(gain, e.fm, e.u);
    if (d === depth || !next.length || !inTime()) break;
    for (const k of at.keys()) seen.add(k);
    next.sort((a, b) => b.v - a.v); beam = next.slice(0, width); // 良い順に並べて、上位だけを次の手へ
  }
  const best = new Map(); let vmax = -Infinity; // vmax：一番よい手の価値
  gain.forEach((u, a) => { if (u === -Infinity) return; best.set(a, u); if (u > vmax) vmax = u; });
  if (!(vmax - v0 >= minGain)) return null; // 開始時とほぼ変わらない（消える・つながる見込みが無い）なら、先読みの答えは出さない
  if (rival && S0.rivals.length) vmax = subtractRivals(best, roots, w);
  return { best, vmax };
}
