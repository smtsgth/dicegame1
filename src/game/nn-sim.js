// ニューラルネットCPUの先読み用シミュレーター。ゲームのルール（Act.purs の decide）を、積んだ列・持つ・投げる・置くまで含めて写したもの。
// 盤面は「列（サイコロの番号の配列）」のマス目。手を打つたびに新しい盤面を返し、元は書き換えない。
// 沈む動きは puzzle-sim と同じ決まり：そろって沈んだサイコロは、次にサイコロを動かす手のあいだだけ残り、その手が終わると消える
import { settings } from './settings.js';

const DX = [0, 1, 0, -1], DZ = [-1, 0, 1, 0];
const UNIT = 1.05; // 一度に登れる高さの単位（Act.purs の climbUnit）

// 24通りの向き（上の目 t・奥の目 n のほか b・s・e・w）。転がした後の向きの表
function rollFaces(f, d) {
  return d === 0 ? { t: f.s, n: f.t, b: f.n, s: f.b, e: f.e, w: f.w } : d === 2 ? { t: f.n, s: f.t, b: f.s, n: f.b, e: f.e, w: f.w }
    : d === 1 ? { t: f.w, e: f.t, b: f.e, w: f.b, n: f.n, s: f.s } : { t: f.e, w: f.t, b: f.w, e: f.b, n: f.n, s: f.s };
}
const keyOf = (f) => f.t * 10 + f.n;
export const ORIENT = [{ t: 1, b: 6, s: 2, n: 5, e: 3, w: 4 }];
const IDX = new Map([[keyOf(ORIENT[0]), 0]]);
for (let i = 0; i < ORIENT.length; i++) for (let d = 0; d < 4; d++) { const g = rollFaces(ORIENT[i], d); if (!IDX.has(keyOf(g))) { IDX.set(keyOf(g), ORIENT.length); ORIENT.push(g); } }
const ROLL = new Int8Array(ORIENT.length * 4);
ORIENT.forEach((f, i) => { for (let d = 0; d < 4; d++) ROLL[i * 4 + d] = IDX.get(keyOf(rollFaces(f, d))); });
export const TOPO = []; ORIENT.forEach((f, i) => { if (!TOPO[f.t]) TOPO[f.t] = i; });
export const orientId = (t, n) => IDX.get(t * 10 + n);
const rollN = (o, d, k) => { for (let i = 0; i < k; i++) o = ROLL[o * 4 + d]; return o; };

// 盤面を作る：N・生き物の位置・列（[[サイコロ番号…] …] マスごと）・サイコロごとの向き・沈み・連鎖・ほかの生き物のいるマス・持っているサイコロの番号（無ければ -1）
export function makeSim(N, cx, cz, cols, o, s, ch, occ, held) {
  const cfg = { climbH: settings.climb * UNIT, jump1H: Math.max(settings.jump1H * UNIT, settings.climb * UNIT), pushMax: settings.pushMax, maxStack: settings.maxStack, throwMax: settings.throwMax };
  const live = []; for (let k = 0; k < cols.length; k++) if (cols[k].length) live.push(k); // 空でなくなったことのある列（盤面の評価で、全マスを見ずに済ませる）
  return { N, cx, cz, cols, live, o, s, ch, occ, held, sunk: 0, maxChain: 0, moved: false, cfg };
}

const h = (S, x, z) => S.cols[z * S.N + x].length;
const inB = (S, x, z) => x >= 0 && z >= 0 && x < S.N && z < S.N;
const free = (S, x, z) => inB(S, x, z) && !S.occ[z * S.N + x];
const topId = (S, x, z) => { const c = S.cols[z * S.N + x]; return c.length ? c[c.length - 1] : -1; };
const topV = (S, i) => ORIENT[S.o[i]].t;
const still = (S, i) => S.s[i] === 0;
const copy = (S) => ({ ...S, cols: S.cols.slice(), o: S.o.slice(), s: S.s.slice(), ch: S.ch.slice() });
const mark = (S, k) => { if (!S.live.includes(k)) S.live = [...S.live, k]; };
const setCol = (S, x, z, arr) => { S.cols[z * S.N + x] = arr; };

// 同じ目でつながった塊（それぞれの列のいちばん上。沈んでいるものも含む）
function group(S, v, x0, z0) {
  const N = S.N, seen = new Set([z0 * N + x0]), q = [[x0, z0]], out = [];
  while (q.length) {
    const [x, z] = q.pop(); out.push(topId(S, x, z));
    for (let d = 0; d < 4; d++) {
      const nx = x + DX[d], nz = z + DZ[d]; if (!inB(S, nx, nz) || seen.has(nz * N + nx)) continue;
      const t = topId(S, nx, nz); if (t < 0 || topV(S, t) !== v) continue;
      seen.add(nz * N + nx); q.push([nx, nz]);
    }
  }
  return out;
}
function sink(S, list, chain, isOne, area) {
  if (!list.length) return;
  for (const i of list) { S.s[i] = 1; S.ch[i] = chain; }
  S.sunk += list.length; if (chain > S.maxChain) S.maxChain = chain;
  if (isOne) return;
  // 隣の1の目（とそれに繋がる1の目）も一緒に沈む
  S.pos = new Map(); for (let k = 0; k < S.cols.length; k++) { const c = S.cols[k]; for (const id of c) S.pos.set(id, [k % S.N, (k / S.N) | 0]); } // 位置の表は、1の目を探す時だけ作る
  const found = [], seen = new Set(), q = [];
  const add = (x, z) => { const t = inB(S, x, z) ? topId(S, x, z) : -1; if (t >= 0 && S.s[t] === 0 && topV(S, t) === 1 && !seen.has(t)) { seen.add(t); found.push(t); q.push(t); } };
  const posOf = (i) => { const c = S.pos.get(i); return c; };
  for (const i of area) { const [x, z] = posOf(i); for (let d = 0; d < 4; d++) add(x + DX[d], z + DZ[d]); }
  while (q.length) { const [x, z] = posOf(q.pop()); for (let d = 0; d < 4; d++) add(x + DX[d], z + DZ[d]); }
  if (found.length) sink(S, found, chain, true, found);
}
// サイコロ i（列のいちばん上）が x,z に来た：そろったか確かめる
function checkMatch(S, i, x, z) {
  if (S.s[i] !== 0) return;
  const v = topV(S, i);
  const nbs = []; for (let d = 0; d < 4; d++) { const nx = x + DX[d], nz = z + DZ[d]; if (inB(S, nx, nz)) { const t = topId(S, nx, nz); if (t >= 0) nbs.push(t); } }
  if (v === 1) { const sk = nbs.find((k) => S.s[k] === 1); if (sk !== undefined) sink(S, [i], Math.max(1, S.ch[sk]), true, [i]); return; }
  if (!nbs.some((k) => topV(S, k) === v)) return;
  const g = group(S, v, x, z), sinking = g.filter((k) => S.s[k] === 1), normals = g.filter((k) => S.s[k] === 0);
  if (sinking.length) { const chain = Math.max(...sinking.map((k) => S.ch[k])) + 1; for (const k of sinking) S.ch[k] = chain; sink(S, normals, chain, false, g); }
  else if (normals.length >= v) sink(S, normals, 1, false, g);
}
// 前から沈んでいたサイコロ（s0 で 1）は、サイコロが動いた手が終わると消える（列から抜く）
function finish(S, s0) {
  if (!S.moved) return S;
  for (let i = 0; i < s0.length; i++) if (s0[i] === 1) {
    S.s[i] = 2;
    for (let k = 0; k < S.cols.length; k++) { const c = S.cols[k]; const j = c.indexOf(i); if (j >= 0) { S.cols[k] = c.filter((v) => v !== i); break; } }
  }
  return S;
}

// 手を打つ：dir 0〜3、j 0〜7（歩く/転がす・降りる/押す・1マス跳ぶ・2マス跳ぶ・サイコロごと1マス・2マス・持つ・置く）。できなければ null
export const MV = [['normal', 2], ['special', 2], ['jump', 1], ['jump', 2], ['flip', 1], ['flip', 2], ['grab', 1], ['place', 1]]; // nn.js の行動の並びと同じ
export function act(S0, dir, j, top = 0) {
  const [mode, dist] = MV[j], S = copy(S0), { cx, cz, cfg } = S0, dx = DX[dir], dz = DZ[dir];
  const nx = cx + dx, nz = cz + dz, held = S0.held >= 0;
  if (held && mode === 'special' && topId(S0, cx, cz) < 0) return null; // 持っている間は、床の上で押し飛ばせない
  const own = topId(S0, cx, cz), sc = h(S0, cx, cz);
  const move = (x, z) => { S.cx = x; S.cz = z; S.moved = false; return true; };
  const put = (id, x, z, o) => { // サイコロ id を (x,z) の列の上に置いて、そろったか確かめる
    S.o[id] = o; const c = S.cols[z * S.N + x]; S.cols[z * S.N + x] = [...c, id]; mark(S, z * S.N + x); S.moved = true; checkMatch(S, id, x, z);
  };
  const lift = (x, z) => { const c = S.cols[z * S.N + x], id = c[c.length - 1]; S.cols[z * S.N + x] = c.slice(0, -1); return id; };
  let ok = false;
  if (mode === 'grab') {
    if (held) { // 投げる：着いたサイコロの上の面はランダム。top（1〜6）で出た目を指定する（0なら向きそのまま）
      let best = null;
      for (let k = 1; k <= cfg.throwMax; k++) { const x = cx + dx * k, z = cz + dz * k; if (!inB(S, x, z)) break; const t = topId(S, x, z); if (free(S, x, z) && h(S, x, z) < cfg.maxStack && (t < 0 || still(S, t))) best = [x, z]; }
      if (!best) return null; put(S.held, best[0], best[1], top ? TOPO[top] : S.o[S.held]); S.held = -1; ok = true;
    } else {
      if (!inB(S, nx, nz) || !free(S, nx, nz)) return null; const t = topId(S, nx, nz);
      if (t < 0 || !still(S, t) || Math.abs(h(S, nx, nz) - sc) > 1.01) return null;
      S.held = lift(nx, nz); S.moved = true; ok = true;
    }
  } else if (mode === 'place') {
    if (!held || !free(S, nx, nz)) return null; const t = topId(S, nx, nz);
    if (h(S, nx, nz) >= cfg.maxStack || (t >= 0 && !still(S, t)) || Math.abs(h(S, nx, nz) - sc) > 1.01) return null;
    put(S.held, nx, nz, S.o[S.held]); S.held = -1; ok = true;
  } else if (mode === 'flip') {
    if (held || own < 0) {
      if (held) return null;
      if (!free(S, nx, nz)) return null;
      return topId(S0, nx, nz) < 0 ? step(S, S0, dir, 'normal') : push(S, S0, dir, true); // 床の上：隣が空なら歩くだけ、サイコロがあれば1マスだけ押す
    }
    if (!still(S, own)) return null;
    const tx = cx + dx * dist, tz = cz + dz * dist; if (!free(S, tx, tz)) return null;
    const th = h(S, tx, tz);
    if (th > 0) { const t = topId(S, tx, tz); if (!(th < cfg.maxStack && th <= sc && still(S, t))) return null; lift(cx, cz); put(own, tx, tz, rollN(S.o[own], dir, 1)); }
    else { lift(cx, cz); put(own, tx, tz, rollN(S.o[own], dir, dist)); }
    S.cx = tx; S.cz = tz; ok = true;
  } else if (mode === 'jump') {
    if (dist === 1) { if (!free(S, nx, nz) || h(S, nx, nz) - sc > cfg.jump1H) return null; ok = move(nx, nz); }
    else if (own < 0) return step(S, S0, dir, 'normal');
    else { const jx = cx + dx * 2, jz = cz + dz * 2; if (!free(S, jx, jz) || h(S, jx, jz) - sc > cfg.climbH) return null; ok = move(jx, jz); }
  } else return step(S, S0, dir, mode);
  return ok ? finish(S, S0.s) : null;
}
function step(S, S0, dir, mode) {
  const { cx, cz, cfg } = S0, dx = DX[dir], dz = DZ[dir], nx = cx + dx, nz = cz + dz;
  if (!inB(S, nx, nz) || !free(S, nx, nz)) return null;
  const own = topId(S, cx, cz), sc = h(S, cx, cz), there = topId(S, nx, nz), hn = h(S, nx, nz);
  const walk = () => { S.cx = nx; S.cz = nz; S.moved = false; return finish(S, S0.s); };
  if (own >= 0) {
    if (mode === 'special') return there >= 0 && hn - sc > cfg.climbH ? null : walk();
    if (hn >= sc) return hn - sc > cfg.climbH ? null : walk(); // 隣が同じ高さ以上：乗り移る
    if (!still(S, own) || (there >= 0 && !still(S, there)) || hn >= cfg.maxStack) return there >= 0 ? walk() : null;
    // 転がす
    const id = own; S.cols[cz * S.N + cx] = S.cols[cz * S.N + cx].slice(0, -1);
    S.o[id] = ROLL[S.o[id] * 4 + dir]; S.cols[nz * S.N + nx] = [...S.cols[nz * S.N + nx], id]; mark(S, nz * S.N + nx); S.cx = nx; S.cz = nz; S.moved = true; checkMatch(S, id, nx, nz);
    return finish(S, S0.s);
  }
  if (there < 0) return walk();
  if (mode === 'special') return push(S, S0, dir, false);
  return hn > cfg.climbH ? null : walk();
}
// 床の上から隣の列を押す：列をまるごと、何かに当たるまで（one なら1マス）滑らせる
function push(S, S0, dir, one) {
  const { cx, cz, cfg } = S0, dx = DX[dir], dz = DZ[dir], nx = cx + dx, nz = cz + dz;
  if (S0.held >= 0 || !inB(S, nx, nz) || !free(S, nx, nz)) return null;
  const col = S.cols[nz * S.N + nx]; if (!col.length || col.length > cfg.pushMax || col.some((i) => !still(S, i))) return null;
  let far = 0; while (inB(S, nx + dx * (far + 1), nz + dz * (far + 1)) && free(S, nx + dx * (far + 1), nz + dz * (far + 1)) && !S.cols[(nz + dz * (far + 1)) * S.N + nx + dx * (far + 1)].length) far++;
  if (!far) return null;
  const k = one ? 1 : far, tx = nx + dx * k, tz = nz + dz * k;
  S.cols[nz * S.N + nx] = []; S.cols[tz * S.N + tx] = col; mark(S, tz * S.N + tx); S.cx = nx; S.cz = nz; S.moved = true;
  checkMatch(S, col[col.length - 1], tx, tz);
  return finish(S, S0.s);
}

// 盤面の良さ：消えた数・連鎖・つながりかけの進み具合・サイコロへの近さ
let SEEN = new Int32Array(1024), QUE = new Int32Array(1024), STAMP = 0; // 盤が大きければ作り直す
export function value(S, w) {
  const N = S.N; if (N * N > SEEN.length) { SEEN = new Int32Array(N * N); QUE = new Int32Array(N * N); STAMP = 0; }
  const seen = SEEN; STAMP++;
  let phi = 0, near = 99, pairs = 0;
  for (let li = 0; li < S.live.length; li++) {
    const i = S.live[li]; const t = S.cols[i].length ? S.cols[i][S.cols[i].length - 1] : -1; if (t < 0 || S.s[t] !== 0) continue;
    const dd = Math.abs(i % N - S.cx) + Math.abs(((i / N) | 0) - S.cz); if (dd && dd < near) near = dd;
    if (seen[i] === STAMP) continue;
    const v = topV(S, t); let size = 0, qn = 0; const q = QUE; q[qn++] = i; seen[i] = STAMP;
    while (qn) {
      const j = q[--qn]; size++; const jx = j % N, jz = (j - jx) / N;
      for (let d = 0; d < 4; d++) { const nx = jx + DX[d], nz = jz + DZ[d]; if (!inB(S, nx, nz)) continue; const k = nz * N + nx; if (seen[k] === STAMP) continue; const u = topId(S, nx, nz); if (u < 0 || S.s[u] !== 0 || topV(S, u) !== v) continue; seen[k] = STAMP; q[qn++] = k; pairs++; }
    }
    phi += Math.min(size, v) / v;
  }
  return w.sunk * S.sunk + w.chain * S.maxChain + w.phi * phi + w.pairs * pairs - w.near * (near === 99 ? 0 : near) + (S.held >= 0 ? w.held : 0);
}
// 盤面の良さの重み（実際に遊ばせて、ふつうのCPUとの対戦の得点が高くなるように調整したもの）
export const DEFAULT_W = { sunk: 10, chain: 6, phi: 0.25, pairs: 1.84, near: 0.025, held: 0.25 };
