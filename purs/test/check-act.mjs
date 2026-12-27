// 行動のルール（purs/src/Act.purs）のテスト：乱数の盤面で、もとの JavaScript（src/main.js の actRaw・grabbable・
// throwTarget・placeTarget。コミット 1b85e89 まで）と同じ行動を決めるか、すべての向き・やり方・跳ぶマス数・持っている/いないで比べる
import * as Act from '../output/Act/index.js';
import { makeWorld, resetTestRandom } from './world.mjs';

const DIRS = [[0, -1], [1, 0], [0, 1], [-1, 0]]; // 奥・右・手前・左
const CLIMB = 1.05, HOLD_Y = 1.25, CREATURE_H = 0.95; // 1段で登れる高さ・頭の上に持つ高さ・生き物の背の高さ

// もとの JavaScript の判定（動かす所を「決めた行動」を返す形にしたもの）
function reference(W, c, dir, mode, dist) {
  const { at, colAt, height: heightAt, surface: surfaceY, inBounds } = W.G;
  const S = W.settings;
  const creatureAt = (x, z) => W.G.creatureAt(x, z, c);
  // もとの JavaScript の書き方のまま（この下も）。PureScript の答えと比べる見本
  const walkClimb = () => S.climb * CLIMB;
  const A = (kind, x = 0, z = 0, rolls = 0, d = 0) => ({ kind, x, z, rolls, dist: d });
  // 跳ね返される（できない）時の答え
  const bump = () => A('bump');
  const [dx, dz] = DIRS[dir];
  // here 足元のサイコロ・Sc 足元の高さ
  const here = at(c.x, c.z);
  const Sc = surfaceY(c.x, c.z);
  // 持つ・投げる・置く。持っている間は、サイコロごと跳ぶ・床から押すはできない
  if (mode === 'grab') return A(c.held ? 'throw' : 'grab');
  if (mode === 'place') return A(c.held ? 'place' : 'grab');
  if (c.held && (mode === 'flip' || ((mode === 'special' || mode === 'push1') && !here))) return bump();
  // サイコロごとジャンプ：床にいれば1マス押すことになる。着く所にサイコロがあれば、その上に積む（回るのは1回）
  if (mode === 'flip') {
    if (!here) return reference(W, c, dir, 'push1', dist);
    if (here.state !== 'normal' || here.anim) return bump();
    const tx = c.x + dx * dist, tz = c.z + dz * dist;
    if (!inBounds(tx, tz) || creatureAt(tx, tz)) return bump();
    const th = heightAt(tx, tz), tt = at(tx, tz);
    let rolls = dist;
    if (th > 0) {
      if (th >= S.maxStack || th > here.lv + 1 || tt.state !== 'normal' || tt.anim) return bump();
      rolls = 1;
    }
    return A('flip', tx, tz, rolls);
  }
  // ジャンプ：1マス（高く跳べる）と、2マス（サイコロの上からだけ）
  if (mode === 'jump') {
    if (dist === 1) {
      const jx = c.x + dx, jz = c.z + dz;
      if (!inBounds(jx, jz) || creatureAt(jx, jz) || surfaceY(jx, jz) - Sc > Math.max(CLIMB * S.jump1H, walkClimb())) return bump();
      return A('jump1', jx, jz);
    }
    if (!here) return reference(W, c, dir, 'normal', dist);
    const jx = c.x + dx * 2, jz = c.z + dz * 2;
    if (!inBounds(jx, jz) || creatureAt(jx, jz) || surfaceY(jx, jz) - Sc > walkClimb()) return bump();
    return A('jump', jx, jz);
  }
  // となりのマスへの動き
  const nx = c.x + dx, nz = c.z + dz;
  if (!inBounds(nx, nz)) return A('none');
  if (creatureAt(nx, nz)) return bump();
  const there = at(nx, nz);
  const Sn = surfaceY(nx, nz);
  // サイコロの上にいる時：飛び降りる・登る・転がすの順に見る
  if (here) {
    const hn = heightAt(nx, nz);
    if (mode === 'special' || (!there && here.state === 'sinking' && here.h <= 0.5)) {
      if (there && Sn - Sc > walkClimb()) return bump();
      return A('hop', nx, nz);
    }
    if (hn > here.lv) {
      if (Sn - Sc > walkClimb()) return bump();
      return A('step', nx, nz);
    }
    const landOk = !there || (there.state === 'normal' && !there.anim);
    if (here.state === 'normal' && !here.anim && landOk) return A('roll', nx, nz);
    if (there) return A('step', nx, nz);
    return A('none');
  }
  // 床にいる時：歩く・押す・登る
  if (!there) return A('walk', nx, nz);
  if (mode === 'special' || mode === 'push1') {
    const col = [...colAt(nx, nz)];
    if (col.length > S.pushMax || col.some((d) => d.state !== 'normal' || d.anim)) return bump();
    // 何かに当たるまで、滑れるマスを数える
    let d = 0;
    while (true) {
      const bx = nx + dx * (d + 1), bz = nz + dz * (d + 1);
      if (!inBounds(bx, bz) || at(bx, bz) || creatureAt(bx, bz)) break;
      d++;
    }
    if (d === 0) return bump();
    if (mode === 'push1') d = 1;
    return A('push', nx, nz, 0, d);
  }
  if (Sn > walkClimb()) return bump();
  return A('climb', nx, nz);
}
// 見本（もとの JavaScript）：持てるサイコロの判定
function refGrab(W, c, dir) {
  const { at, surface: surfaceY } = W.G;
  const nx = c.x + DIRS[dir][0], nz = c.z + DIRS[dir][1];
  const d = at(nx, nz);
  if (!d || d.state !== 'normal' || d.anim || W.G.creatureAt(nx, nz, c)) return null;
  if (Math.abs(d.lv + 1 - surfaceY(c.x, c.z)) > 1.01) return null;
  return d.id;
}
// 見本：投げた先の判定
function refThrow(W, c, dir) {
  const { at, height: heightAt, surface: surfaceY, inBounds } = W.G;
  const creatureAt = (x, z) => W.G.creatureAt(x, z, c); // マスに生き物がいるか
  const obstacleTop = (x, z) => (inBounds(x, z) ? surfaceY(x, z) + (creatureAt(x, z) ? CREATURE_H : 0) : 0); // 跳び越えるときの、マスの高さ（生き物がいればその分も）
  const [dx, dz] = DIRS[dir];
  let res = null, top = surfaceY(c.x, c.z) + HOLD_Y;
  for (let k = 1; k <= W.settings.throwMax; k++) {
    const x = c.x + dx * k, z = c.z + dz * k;
    if (!inBounds(x, z)) break;
    top = Math.max(top, obstacleTop(x, z));
    if (creatureAt(x, z)) continue;
    const t = at(x, z);
    if (heightAt(x, z) >= W.settings.maxStack || (t && (t.state !== 'normal' || t.anim))) continue;
    res = { x, z, lv: heightAt(x, z), k, top };
  }
  if (res) res.top = top;
  return res;
}
// 見本：置ける所の判定
function refPlace(W, c, dir) {
  const { at, height: heightAt, surface: surfaceY, inBounds } = W.G;
  const tx = c.x + DIRS[dir][0], tz = c.z + DIRS[dir][1];
  if (!inBounds(tx, tz) || W.G.creatureAt(tx, tz, c)) return null;
  const t = at(tx, tz), h = heightAt(tx, tz);
  if (h >= W.settings.maxStack || (t && (t.state !== 'normal' || t.anim)) || Math.abs(h - surfaceY(c.x, c.z)) > 1.01) return null;
  return { x: tx, z: tz, lv: h };
}

// キーの順をそろえて文字にする
const key = (o) => JSON.stringify(o && typeof o === 'object' ? Object.fromEntries(Object.entries(o).sort()) : o);

// PureScript に渡す盤面の窓を作る
const view = (W, c) => ({
  at: (x) => (z) => W.G.at(x, z), colAt: (x) => (z) => W.G.colAt(x, z), height: (x) => (z) => W.G.height(x, z),
  surface: (x) => (z) => W.G.surface(x, z), inBounds: (x) => (z) => W.G.inBounds(x, z),
  creatureAt: (x) => (z) => !!W.G.creatureAt(x, z, c), busy: (d) => !!d.anim,
  climb: W.settings.climb, jump1H: W.settings.jump1H, pushMax: W.settings.pushMax, maxStack: W.settings.maxStack, throwMax: W.settings.throwMax,
});

const BOARDS = Number(process.argv[2] || 3000); // 試す盤面の数
const MODES = ['normal', 'special', 'jump', 'flip', 'push1', 'grab', 'place']; // 動きのやり方
resetTestRandom();
let checks = 0, fails = 0; // 比べた数・違った数
const kinds = {}; // 行動の種類ごとの数（どれも試せているかを見る）
const t0 = performance.now();
for (let b = 0; b < BOARDS; b++) {
  const W = makeWorld();
  // 盤面の生き物それぞれの立場で試す
  for (const c of W.creatures) {
    const v = view(W, c);
    // サイコロを持っていない時と持っている時の両方で、4方向 × 動きの種類 × 1マス・2マス を全部試す
    for (const held of [false, true]) {
      const actor = { x: c.x, z: c.z, held };
      const cc = { ...c, held: held ? {} : null };
      for (let dir = 0; dir < 4; dir++) {
        for (const mode of MODES) for (const dist of [1, 2]) {
          // want 見本の答え・got PureScript の答え。kinds は、どの動きが何回出たか（試す中身が偏っていないかを見る）
          const want = key(reference(W, cc, dir, mode, dist));
          const got = key(Act.decide(v)(actor)(dir)(mode)(dist));
          checks++; kinds[JSON.parse(want).kind] = (kinds[JSON.parse(want).kind] || 0) + 1;
          if (want !== got && fails++ < 5) console.log('NG', b, mode, dir, dist, held, want, got);
        }
        // 持ち上げる・投げる・置く も同じように比べる。[見本, PureScript] の組
        const g = [JSON.stringify(refGrab(W, c, dir)), JSON.stringify(Act.grabbable(v)(actor)(dir)?.id ?? null)];
        const t = [key(refThrow(W, c, dir)), key(Act.throwTarget(v)(actor)(dir))];
        const p = [key(refPlace(W, c, dir)), key(Act.placeTarget(v)(actor)(dir))];
        for (const [name, [w, gt]] of [['grab', g], ['throw', t], ['place', p]]) {
          checks++;
          if (w !== gt && fails++ < 5) console.log('NG', b, name, dir, w, gt);
        }
      }
    }
  }
}
console.log(JSON.stringify({ test: 'act', boards: BOARDS, checks, kinds, sec: +((performance.now() - t0) / 1000).toFixed(2), fails }));
process.exit(fails ? 1 : 0);
