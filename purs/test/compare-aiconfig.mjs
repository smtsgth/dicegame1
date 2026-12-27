// CPU の設定データのテスト：ゲームが使う形（src/ai.js。中身は purs/src/AIConfig.purs）が、もとの JavaScript で記録した答え
// （purs/test/aiconfig-golden.json。src/ai.js がデータを持っていたコミット bf6e032 で記録）と同じか、PureScript の関数とも同じかを確かめる
//   node purs/test/compare-aiconfig.mjs           確かめる
//   node purs/test/compare-aiconfig.mjs --record  答えを記録し直す
import { readFileSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import * as J from '../../src/ai.js';
import * as C from '../output/AIConfig/index.js';

let fails = 0, checks = 0; // 違った数・比べた数
// 項目の並び順は比べない（値だけ）
const canon = (v) => (v && typeof v === 'object' && !Array.isArray(v) ? Object.fromEntries(Object.keys(v).sort().map((k) => [k, canon(v[k])])) : Array.isArray(v) ? v.map(canon) : v);
// ゲームが使う形の値（記録・比べる）。記録は比べた物の種類ごと（表示・吹き出しは項目ごと）に、値をつないだハッシュ
const groups = new Map();
// 結果を記録（golden）として残す・比べる
const snap = (a, msg) => {
  const g = /^(表示|吹き出し) /.test(msg) ? msg.split(' ').slice(0, 2).join(' ') : /^resolveAuto /.test(msg) ? 'resolveAuto' : msg;
  if (!groups.has(g)) groups.set(g, createHash('sha1'));
  groups.get(g).update((JSON.stringify(canon(a)) ?? 'undefined') + '\n');
};
// 2つの値が同じ（並びを正規化して）か確かめる
const eq = (a, b, msg) => { snap(a, msg); checks++; if (JSON.stringify(canon(a)) !== JSON.stringify(canon(b))) { if (fails++ < 10) console.log('NG', msg, 'JS=', JSON.stringify(a), 'PS=', JSON.stringify(b)); } };
// PureScript の Maybe（Just）の中身を取り出す
const just = (m) => (m && 'value0' in m ? m.value0 : null);

// 項目の定義と表示の書式
eq(J.AI_PARAM_DEFS.length, C.aiParamDefs.length, '項目の数');
J.AI_PARAM_DEFS.forEach((d, i) => {
  const c = C.aiParamDefs[i];
  snap(Object.fromEntries(Object.entries(d).filter(([k]) => k !== 'fmt').concat([['fmt', typeof d.fmt]])), `項目の形 ${d.key}`);
  eq([d.key, d.label, d.type === 'bool', d.min ?? 0, d.max ?? 0, d.step ?? 0, d.tip ?? null, !!d.off],
    [c.key, c.label, c.kind instanceof C.BoolItem, c.min, c.max, c.step, just(c.tip), c.off], `項目 ${d.key}`);
  if (!d.fmt) return;
  // 範囲の端・刻みどおりの値・半端な値で表示を比べる
  const vals = [d.min, d.max, 0, 0.5, 1, 1.005, 2.345, 0.125, 0.155, 99.995];
  for (let v = d.min; v <= d.max + 1e-9; v += Math.max(d.step, (d.max - d.min) / 200)) vals.push(+v.toFixed(6), v);
  for (const v of vals) eq(d.fmt(v), C.formatDef(c)(v), `表示 ${d.key} ${v}`);
});
// プリセット・名前・初期値で無効にする項目
for (const [k, L] of Object.entries(J.AI_LEVELS)) eq(L, just(C.lookupLevel(k)), `プリセット ${k}`);
eq(Object.keys(J.AI_LEVELS), C.aiLevels.map((t) => t.value0), 'プリセットの並び');
for (const [k, n] of Object.entries(J.AI_LEVEL_NAMES)) eq(n, just(C.levelName(k)), `名前 ${k}`);
eq(J.OFF_DEFAULT, C.offDefault, '無効の初期値');
eq(J.AUTO_DEFAULT, C.autoDefault, '自動の初期値');
eq(J.AUTO_ENABLED, C.autoEnabled, '自動を使うか');
// resolveAuto：プリセットに「無効」の項目を付けて
let s = 42;
// 種つきの乱数
const rnd = () => { s = (s * 16807) % 2147483647; return s / 2147483647; };
const offable = J.AI_PARAM_DEFS.filter((d) => d.off).map((d) => d.key); // 無効にできる項目
for (let r = 0; r < 500; r++) {
  const names = Object.keys(J.AI_LEVELS), k = names[Math.floor(rnd() * names.length)];
  const L = { ...J.AI_LEVELS[k] };
  for (const d of J.AI_PARAM_DEFS) if (d.type !== 'bool' && rnd() < 0.3) L[d.key] = +(d.min + rnd() * (d.max - d.min)).toFixed(3);
  const off = offable.filter(() => rnd() < 0.3);
  const S = { dens: 10 + rnd() * 90, spawn: 50 + rnd() * 3000, size: 8 + rnd() * 60, jump1H: 1 + Math.floor(rnd() * 10), maxStack: 1 + Math.floor(rnd() * 10), pushMax: 1 + Math.floor(rnd() * 10) };
  const a = J.resolveAuto({ ...L, off, auto: [] }, S);
  const b = C.resolveAuto(L)(off)([])(S);
  eq(Object.fromEntries(Object.keys(L).map((x) => [x, a[x]])), b, `resolveAuto ${r}`);
}
// 吹き出しの文
for (const d of J.AI_PARAM_DEFS.filter((x) => x.tip)) {
  const c = C.aiParamDefs.find((x) => x.key === d.key);
  for (const v of [0, -0.1, 0.004, 0.5, 0.999, 1, 1.05, 1.25, 2, 4.95, 4.999, 5, 7.25, d.max, rnd() * d.max, rnd() * 2]) eq(J.aiTipText(d, v), C.aiTipText(c)(v), `吹き出し ${d.key} ${v}`);
}
snap(J.AI_LEVELS, 'プリセット全部');
snap(J.AI_LEVEL_NAMES, '名前全部');
snap(J.aiStats, '計測');
const rec = [...groups].map(([g, h]) => [g, h.digest('hex').slice(0, 16)]); // かたまりごとの答えを、短い印にしたもの
const GOLDEN = new URL('./aiconfig-golden.json', import.meta.url); // 記録した正解
if (process.argv.includes('--record')) writeFileSync(GOLDEN, '[\n' + rec.map((r) => JSON.stringify(r)).join(',\n') + '\n]\n');
else {
  const want = JSON.parse(readFileSync(GOLDEN, 'utf8'));
  checks++;
  if (want.length !== rec.length) { fails++; console.log('NG 記録の数', want.length, rec.length); }
  for (let i = 0; i < Math.min(want.length, rec.length); i++) {
    checks++;
    if (JSON.stringify(want[i]) !== JSON.stringify(rec[i]) && fails++ < 10) console.log('NG 記録', want[i][0], rec[i][0]);
  }
}
console.log(JSON.stringify({ checks, fails }));
process.exit(fails ? 1 : 0);
