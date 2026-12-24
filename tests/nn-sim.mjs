// ニューラルCPUの先読み用シミュレーター（src/game/nn-sim.js）の決まりを、小さな盤面で確かめる（Node だけで動く）。
// 本体との突き合わせは scripts/sim-diff.mjs（ブラウザが要る）。
import { DEFAULT_W, TOPO, act, makeSim, rivalGain } from '../src/game/nn-sim.js';

let ok = 0, ng = 0;
const check = (name, cond, info = '') => { if (cond) ok++; else ng++; console.log(`${cond ? 'OK' : 'NG'}  ${name}${info ? `  (${info})` : ''}`); };

// 盤面を作る：piles は { 'x,z': [下の目, …, 上の目] }、held は持っているサイコロの目（0 なら持たない）
const N = 5, PLACE_N = [0, 7], GRAB_N = [0, 6]; // 手の番号：[方向, やり方]（方向 0＝奥、やり方 7＝置く・6＝持つ）
// sinking は沈み中のサイコロがあるマスと、消えるまでの残り時間（秒）の { 'x,z': 秒 }
function sim(piles, me, held = 0, rivals = [], sinking = {}) {
  const cols = Array.from({ length: N * N }, () => []), o = [];
  const add = (top) => { o.push(TOPO[top]); return o.length - 1; };
  for (const [key, tops] of Object.entries(piles)) { const [x, z] = key.split(',').map(Number); cols[z * N + x] = tops.map(add); }
  const mine = held ? add(held) : -1, rs = rivals.map((r) => ({ x: r.x, z: r.z, held: r.held ? add(r.held) : -1 }));
  const occ = new Uint8Array(N * N); for (const r of rs) occ[r.z * N + r.x] = 1;
  const s = new Int8Array(o.length), ch = new Int8Array(o.length), rem = [];
  for (const [key, t] of Object.entries(sinking)) { const [x, z] = key.split(',').map(Number), id = cols[z * N + x][0]; s[id] = 1; ch[id] = 1; rem[id] = t; }
  const S = makeSim(N, me[0], me[1], cols, Int8Array.from(o), s, ch, occ, mine, { rem });
  S.rivals = rs;
  return S;
}

// 床の 2 の目の隣に 2 の目を置くと、2 個そろって沈む
let X = act(sim({ '2,1': [2] }, [2, 3], 2), ...PLACE_N);
check('床の段で同じ目がそろうと沈む', X.sunk === 2 && X.pts === 4, `沈めた数 ${X.sunk} 得点 ${X.pts}`);
// 積んだサイコロは沈まない（置く側が 2 段目／隣が 2 段目）
X = act(sim({ '2,1': [2], '2,2': [6] }, [2, 3], 2), ...PLACE_N);
check('2 段目に置いたサイコロは沈まない', X && X.sunk === 0, `沈めた数 ${X?.sunk}`);
X = act(sim({ '2,1': [5, 2] }, [2, 3], 2), ...PLACE_N);
check('隣が 2 段目のサイコロなら、そろわない', X && X.sunk === 0, `沈めた数 ${X?.sunk}`);
// 持ち上げて下の目が顔を出し、そろえば沈む（得点はそのサイコロを最後に動かした生き物のものなので、数えない）
X = act(sim({ '2,1': [2], '2,2': [2, 6], '2,3': [3] }, [2, 3]), ...GRAB_N);
check('持ち上げて顔を出した下の段がそろうと沈み、自分の得点にはしない', X && X.s[0] === 1 && X.s[1] === 1 && X.sunk === 0 && X.pts === 0, X ? `沈み ${X.s[0]},${X.s[1]} 沈めた数 ${X.sunk}` : '持てない');
// ほかの生き物が 1 手で取れる分
const rival = [{ x: 2, z: 3, held: 2 }];
check('相手が 1 手でそろえられる塊があれば、その分を返す', rivalGain(sim({ '2,1': [2] }, [0, 0], 0, rival), DEFAULT_W) > 0);
check('相手がそろえられなければ 0', rivalGain(sim({ '2,1': [3] }, [0, 0], 0, rival), DEFAULT_W) === 0);
// 沈みは時間で進む。右の 2 の目を持ち上げて、上の 2 の目の沈み中サイコロの隣へ置く（2 手）。手順は [方向, やり方]（方向 1＝右）
const two = (rem) => { const S = sim({ '2,0': [2], '3,2': [2] }, [2, 2], 0, [], { '2,0': rem }); const Y = act(S, 1, 6); return Y && act(Y, ...PLACE_N); };
X = two(1.0);
check('沈んでいる間に 2 手かけて、連鎖を繋げられる', X && X.maxChain === 2 && X.sunk === 1, X ? `連鎖 ${X.maxChain} 沈めた数 ${X.sunk}` : '打てない');
X = two(0.2);
check('置いたサイコロが着くまでに沈み切るなら、繋がらない', X && X.sunk === 0, X ? `沈めた数 ${X.sunk}` : '打てない');
X = act(sim({ '2,0': [2] }, [2, 2], 0, [], { '2,0': 0.05 }), 1, 0); // 1 マス歩く間に沈み切る
check('沈み切ったサイコロは盤面から消える', X && X.s[0] === 2 && !X.cols[0 * N + 2].length, X ? `沈み ${X.s[0]}` : '歩けない');
console.log(`${ok}/${ok + ng} 件 OK`);
process.exit(ng ? 1 : 0);
