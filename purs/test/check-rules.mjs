// そろった目を沈めるルール（purs/src/Rules.purs）のテスト：乱数の盤面で、もとの JavaScript（src/main.js の checkMatch・
// startSinking。コミット a9dcb7d まで）と同じ順に・同じサイコロを・同じ連鎖数と得点で沈めるか、盤面のすべてのサイコロで比べる
import * as Rules from '../output/Rules/index.js';
import { makeWorld, resetTestRandom, ri } from './world.mjs';

const DIRS = [[0, -1], [1, 0], [0, 1], [-1, 0]]; // 奥・右・手前・左

// もとの JavaScript の判定。盤面のサイコロを書き換える代わりに写し（st）を書き換え、沈めた順に記録する
function reference(W, all, start, S) {
  const st = new Map(); // id → { state, chain, owner }
  // もとの JavaScript の書き方のまま。PureScript の答えと比べる見本
  const get = (d) => st.get(d.id) || d;
  const out = { rechain: [], chain: 0, sinks: [] };
  const at = (x, z) => W.G.at(x, z);
  const isTop = (d) => at(d.x, d.z) === d; // いちばん上か
  const neighborsOf = (d) => { const o = []; for (const [dx, dz] of DIRS) { const n = at(d.x + dx, d.z + dz); if (n) o.push(n); } return o; }; // 四方のサイコロ
  const matchable = (d) => d && !d.anim && d.lv === 0 && (get(d).state === 'normal' || get(d).state === 'sinking') && isTop(d); // そろいの対象になるか
  const floodSameTop = (s, v) => { // 同じ目でつながった組
    const seen = new Set([s]), stack = [s];
    while (stack.length) { const d = stack.pop(); for (const n of neighborsOf(d)) if (!seen.has(n) && matchable(n) && n.top === v) { seen.add(n); stack.push(n); } }
    return [...seen];
  };
  const chainMul = (chain) => 1 + (chain - 1) * S.chainRate; // 連鎖の倍率
  function startSinking(list, chain, isOne, area, ownerId) { // 組を沈め始める
    if (!list.length) return;
    for (const d of list) st.set(d.id, { state: 'sinking', chain, owner: ownerId });
    const v = list[0].top;
    const pts = Math.round(v * list.length * 10 * chainMul(chain) * (isOne ? 2 : 1));
    out.sinks.push({ dice: list.map((d) => d.id), chain, isOne, owner: ownerId ?? null, v, pts });
    // 1の目以外が沈む時は、となりにある1の目（oneRange が all なら盤の全部）も一緒に沈める
    if (!isOne) {
      const ones = new Set(), stack = [];
      const add = (n) => { if (get(n).state === 'normal' && !n.anim && n.lv === 0 && n.top === 1 && !ones.has(n)) { ones.add(n); stack.push(n); } };
      if (S.oneRange === 'all') { for (const d of all) if (isTop(d)) add(d); }
      else { for (const d of area) for (const n of neighborsOf(d)) add(n); while (stack.length) for (const n of neighborsOf(stack.pop())) add(n); }
      if (ones.size) startSinking([...ones], chain, true, [...ones], ownerId);
    }
  }
  // ここから判定：止まっていて、いちばん上にある1段目のサイコロだけが対象
  const d = start;
  if (!d || d.state !== 'normal' || d.anim || d.lv !== 0 || !isTop(d)) return out;
  const v = d.top;
  // 1の目：沈んでいるサイコロのとなりなら、一緒に沈む
  if (v === 1) {
    const sink = neighborsOf(d).find((n) => n.state === 'sinking' && !n.anim);
    if (sink) { out.chain = Math.max(1, sink.chain); startSinking([d], Math.max(1, sink.chain), true, [d], d.owner ?? sink.owner); }
    return out;
  }
  // 2〜6の目：つながった組に沈んでいるものがあれば連鎖、無ければ目の数だけ集まった時に沈む
  const group = floodSameTop(d, v);
  const sinking = group.filter((g) => g.state === 'sinking');
  const normals = group.filter((g) => g.state === 'normal');
  if (sinking.length) {
    // 連鎖の数は、つながった中でいちばん大きい数の次。沈んでいる途中のサイコロも、その数にそろえる
    const chain = Math.max(...sinking.map((s) => s.chain)) + 1;
    out.rechain = sinking.map((s) => s.id); out.chain = chain;
    startSinking(normals, chain, false, group, d.owner);
  // 連鎖でなければ、目の数だけそろった時に1連鎖目として沈む
  } else if (normals.length >= v) {
    out.chain = 1;
    startSinking(normals, 1, false, group, d.owner);
  }
  return out;
}

const BOARDS = Number(process.argv[2] || 3000); // 試す盤面の数
resetTestRandom();
let checks = 0, fails = 0, sinks = 0, ones = 0, chains = 0; // 比べた数・違った数・沈んだ回数・1の目の回数・連鎖の回数
const t0 = performance.now();
for (let b = 0; b < BOARDS; b++) {
  const W = makeWorld();
  const all = [];
  for (let z = 0; z < W.G.N; z++) for (let x = 0; x < W.G.N; x++) for (const d of W.G.colAt(x, z)) all.push(d);
  // ゲームのサイコロと同じく chain は数・owner は生き物の番号か null
  for (const d of all) { d.chain = d.chain || 0; d.owner = ri(3) === 0 ? null : ri(4); }
  // 1の目と同じ目のまとまりを多めに
  if (ri(2)) for (const d of all) if (ri(3) === 0) d.top = 1 + ri(3);
  const S = { oneRange: ri(2) ? 'all' : 'link', chainRate: [0, 0.5, 1, 1 / 32, 2.75][ri(5)] };
  const view = { at: (x) => (z) => W.G.at(x, z), busy: (d) => !!d.anim, allDice: () => all, oneRangeAll: S.oneRange === 'all', chainRate: S.chainRate };
  for (const d of all) {
    const want = reference(W, all, d, S);
    const m = Rules.checkMatch(view)(d);
    const got = { rechain: m.rechain.map((x) => x.id), chain: m.chain, sinks: m.sinks.map((s) => ({ dice: s.dice.map((x) => x.id), chain: s.chain, isOne: s.isOne, owner: s.owner ?? null, v: s.v, pts: s.pts })) };
    // 何も沈まないときの chain は使わない
    if (!want.sinks.length && !want.rechain.length) want.chain = got.chain = 0;
    checks++; sinks += want.sinks.length; ones += want.sinks.filter((s) => s.isOne).length; if (want.chain > 1) chains++;
    const a = JSON.stringify(want), g = JSON.stringify(got);
    if (a !== g && fails++ < 5) console.log('NG', b, d.id, a, g);
  }
}
console.log(JSON.stringify({ test: 'rules', boards: BOARDS, checks, sinks, ones, chains, sec: +((performance.now() - t0) / 1000).toFixed(2), fails }));
process.exit(fails ? 1 : 0);
