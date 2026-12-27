// 空中技（purs/src/Tricks.purs）と設定の移行（purs/src/Settings.purs）のテスト：
// もとの JavaScript（src/game/tricks.js・src/game/settings.js。コミット eff2481 まで。下に写してある）と同じ結果になるか比べる
import * as T from '../output/Tricks/index.js';
import { normalizeSettings } from '../../src/game/settings.js';
import { AUTO_DEFAULT, OFF_DEFAULT, AI_LEVELS, AI_PARAM_DEFS } from '../../src/ai.js';
import { MAX_PLAYERS, RISE_TIME, SINK_TIME } from '../../src/game/constants.js';
import { ri, resetTestRandom } from './world.mjs';

let checks = 0, fails = 0; // 比べた数・違った数
// キーの並びによらず比べる
const canon = (v) => (Array.isArray(v) ? v.map(canon) : v && typeof v === 'object' ? Object.fromEntries(Object.keys(v).sort().map((k) => [k, canon(v[k])])) : v);
// 見本と PureScript の結果が同じか確かめる
const same = (name, want, got) => {
  checks++;
  const a = JSON.stringify(canon(want)), b = JSON.stringify(canon(got));
  if (a !== b && fails++ < 8) console.log('NG', name, '\n  もと', a, '\n  今  ', b);
};
resetTestRandom();
// 0〜1 の乱数
const rnd = () => ri(1 << 30) / (1 << 30);

// ---- 空中技：もとの JavaScript ----
let rs = 1;
// 見本と同じ xorshift32 の乱数
const rand = () => { let s = rs; s ^= s << 13; s ^= s >>> 17; s ^= s << 5; rs = s; return (s >>> 0) / 4294967296; };
// もとの JavaScript の書き方のまま（この下も）。PureScript の答えと比べる見本
const TAU = Math.PI * 2;
const TRICK_STYLE = {
  mofu: { axes: ['front', 'side', 'spin'], tw: 0.5 }, pyon: { axes: ['back', 'front', 'spin'], tw: 0.6 }, nyamo: { axes: ['back', 'front', 'side'], tw: 0.9 },
  penta: { axes: ['spin', 'side', 'cart'], tw: 0.3 }, piyo: { axes: ['front', 'side', 'spin'], tw: 0.3 }, kero: { axes: ['back', 'front'], tw: 0.4 },
  kuma: { axes: ['back', 'spin', 'cart'], tw: 0.2 }, mochi: { axes: ['spin', 'front', 'barrel'], tw: 0.5 }, tanu: { axes: ['side', 'back', 'barrel'], tw: 0.6 },
  dora: { axes: ['back', 'barrel', 'side'], tw: 1.0 }, hari: { axes: ['front', 'cart'], tw: 0.2 },
};
// 配列から1つ選ぶ
const pick = (a) => a[Math.floor(rand() * a.length)];
// 回数の文字（2回…）
const times = (n) => (n > 1 ? `${n}回` : '');
// 見本：技を1つ作る（もとの JavaScript）
function makeTrick(style, L) {
  let axis = pick(style.axes);
  if (axis === 'cart' && L > 3) axis = pick(style.axes.filter((x) => x !== 'cart')) || 'front';
  const R = 0.8 + (L - 1) * 0.45 + rand() * 0.8;
  let flips = 0, tw = 0, name, low = false;
  if (axis === 'cart') { flips = 1; name = '側転'; low = true; }
  else if (axis === 'spin') { tw = Math.max(1, Math.min(5, Math.round(R))); name = `${tw}回転ジャンプ`; }
  else if (axis === 'barrel') { flips = Math.max(1, Math.min(3, Math.round(R / 2))); tw = flips; name = `${times(flips)}きりもみ`; }
  else {
    const share = L >= 3 ? style.tw * (0.2 + rand() * 0.5) : 0;
    flips = Math.max(1, Math.min(4, Math.round(R * (1 - share))));
    tw = Math.max(0, Math.min(3, Math.round(R - flips)));
    if (L <= 2) tw = 0;
    const dir = axis === 'front' ? '前方' : axis === 'back' ? '後方' : '側方';
    if (flips === 1 && tw === 0) name = axis === 'front' ? '前宙' : axis === 'back' ? 'バク宙' : '側宙';
    else if (flips === 1 && tw === 1) name = axis === 'back' ? 'コークスクリュー' : axis === 'front' ? 'ひねり前宙' : 'ひねり側宙';
    else name = `${dir}${times(flips)}宙返り${tw ? `${times(tw)}ひねり` : ''}`;
  }
  const sx = axis === 'back' ? -1 : 1;
  const tr = { name, rx: 0, ry: 0, rz: 0 };
  if (axis === 'front' || axis === 'back') tr.rx = sx * flips * TAU;
  if (axis === 'side' || axis === 'cart' || axis === 'barrel') tr.rz = (rand() < 0.5 ? -1 : 1) * flips * TAU;
  tr.ry = (rand() < 0.5 ? -1 : 1) * tw * TAU;
  tr.dur = low ? 0.7 : 0.55 + 0.17 * flips + 0.12 * tw;
  tr.h = low ? 0.6 : Math.min(3.2, 0.9 + 0.42 * flips + 0.12 * tw);
  return tr;
}
// 見本：技を続けて決める（もとの JavaScript）
function oldStart(id, L, n) {
  const style = TRICK_STYLE[id] || { axes: ['front', 'back', 'side'], tw: 0.5 };
  L = Math.max(1, Math.min(10, L));
  if (n === undefined) n = L <= 3 ? (rand() < L / 4 ? 2 : 1) : L <= 7 ? 2 : (rand() < 0.5 ? 3 : 2);
  const seq = [];
  for (let i = 0; i < n; i++) {
    let t, k = 0;
    do { t = makeTrick(style, L); } while (seq.length && t.name === seq[seq.length - 1].name && k++ < 5);
    seq.push(t);
  }
  return { seq, total: seq.reduce((a, t) => a + t.dur + 0.12, 0.15) };
}
const IDS = [...Object.keys(TRICK_STYLE), 'unknown', '']; // 種族の id
const names = new Set(); // 出てきた技の名前（種類が十分かを見る）
for (let g = 0; g < 200000; g++) {
  const id = IDS[ri(IDS.length)];
  const L = ri(4) ? ri(14) - 1 : rnd() * 12 - 1; // 範囲の外・小数も
  const n = ri(3) ? undefined : ri(4);
  const seed = 1 + ri(0x7ffffffe);
  rs = seed;
  const want = oldStart(id, L, n);
  const got = T.startTricks({ species: id, lv: L, n: n === undefined ? null : n })(seed);
  same(`技 ${id} L=${L} n=${n}`, { seq: want.seq, total: want.total, seed: rs }, { seq: got.tricks, total: got.total, seed: got.seed });
  for (const t of want.seq) names.add(t.name);
  // 時間の進み：決め終える時が同じか
  let t0 = -0.15;
  for (let k = 0; k < 40; k++) {
    const dt = rnd() * 0.2;
    const r = T.trickTick(got.tricks)(t0)(dt);
    t0 += dt;
    const done = t0 >= want.seq.reduce((a, t) => a + t.dur + 0.12, 0);
    same('技の時間', { t: t0, done }, r);
    if (done) break;
  }
}

// ---- 設定の移行：もとの JavaScript ----
const DEF = {
  size: 24, dens: 25, players: 4, control: 'human', ai: 'normal', time: 180,
  bgm: 'auto', bgmVol: 50, seVol: 80, partVol: { melody: 100, piano: 100, chords: 100, bass: 100, drums: 100 }, species: 0, color: 0, aiSlots: null, quality: 'auto', shadows: 'on', fxLevel: 'full', jump1H: 3, throwMax: 3, maxStack: 3, climb: 3, pushMax: 3, countdown: 3, chainRate: 1, oneRange: 'link', spawn: 2000, riseTime: 0.875, sinkTime: 1, camFix: false, map: 'small', endFill: 80,
};
// 見本：保存した設定を新しい形にそろえる（もとの JavaScript）
function oldNormalize(saved) {
  const settings = JSON.parse(JSON.stringify(DEF));
  Object.assign(settings, JSON.parse(JSON.stringify(saved)));
  delete settings.aiEngine; delete settings.aiEnginePicked;
  if (settings.riseSpeed) { settings.riseTime = Math.min(86400, Math.round(2.0 * 1000 / settings.riseSpeed) / 10); delete settings.riseSpeed; }
  if (settings.sinkSpeed) { settings.sinkTime = Math.max(0.1, Math.min(86400, Math.round(5.0 * 1000 / settings.sinkSpeed) / 10)); delete settings.sinkSpeed; }
  const snap = (v, unit, lo, hi) => Math.max(lo, Math.min(hi, Math.round(Number(v) / unit) * unit)); // 刻み unit にそろえて、範囲に収める
  settings.partVol = { melody: 100, piano: 100, chords: 100, bass: 100, drums: 100, ...(settings.partVol || {}) };
  if (!settings.defV2) { Object.assign(settings, { maxStack: 3, players: 4, spawn: 2000, riseTime: RISE_TIME, sinkTime: SINK_TIME }); settings.defV2 = true; }
  settings.maxStack = Math.max(1, Math.min(10, Math.round(settings.maxStack ?? 3)));
  settings.climb = Math.max(1, Math.min(10, Math.round(settings.climb ?? 3)));
  settings.pushMax = Math.max(1, Math.min(10, Math.round(settings.pushMax ?? 3)));
  settings.jump1H = Math.max(1, Math.min(10, Math.round(settings.jump1H ?? 3)));
  settings.throwMax = Math.max(1, Math.min(20, Math.round(settings.throwMax ?? 3)));
  settings.riseTime = snap(settings.riseTime ?? RISE_TIME, 0.125, 0, 60);
  settings.sinkTime = snap(settings.sinkTime ?? SINK_TIME, 0.125, 0.125, 60);
  settings.chainRate = snap(settings.chainRate ?? 1, 0.25, 0, 50);
  {
    const def = () => ({ preset: settings.ai in AI_LEVELS ? settings.ai : 'normal', ...AI_LEVELS[settings.ai in AI_LEVELS ? settings.ai : 'normal'], auto: [...AUTO_DEFAULT], off: [...OFF_DEFAULT] });
    if (!Array.isArray(settings.aiSlots)) settings.aiSlots = [];
    while (settings.aiSlots.length < MAX_PLAYERS) settings.aiSlots.push(settings.aiSlots.length ? { ...settings.aiSlots[settings.aiSlots.length - 1] } : def());
    settings.players = Math.min(MAX_PLAYERS, settings.players);
    for (const sl of settings.aiSlots) if (typeof sl.delay === 'number' && sl.delay > 2) sl.delay = 2;
    for (const sl of settings.aiSlots) for (const d of AI_PARAM_DEFS) if (sl[d.key] === undefined) sl[d.key] = (AI_LEVELS[sl.preset] || AI_LEVELS.normal)[d.key];
    if (!settings.aiAutoOff) { for (const sl of settings.aiSlots) sl.auto = [...AUTO_DEFAULT]; settings.aiAutoOff = true; }
    for (const sl of settings.aiSlots) if (!Array.isArray(sl.auto)) sl.auto = [...AUTO_DEFAULT];
    if (!settings.aiOffV1) { for (const sl of settings.aiSlots) sl.off = [...OFF_DEFAULT]; settings.aiOffV1 = true; }
    for (const sl of settings.aiSlots) if (!Array.isArray(sl.off)) sl.off = [...OFF_DEFAULT];
  }
  return settings;
}
// 配列から1つ選ぶ
const oneOf = (a) => a[ri(a.length)];
// 確率 p で f の結果、そうでなければ未定義
const maybe = (p, f) => (rnd() < p ? f() : undefined);
const PRESETS = ['easy', 'normal', 'hard', 'oni', 'zzz', 7, null]; // 強さの段階
// 乱数で CPU の枠を1つ作る
const randSlot = () => {
  const sl = {};
  if (rnd() < 0.9) sl.preset = oneOf(PRESETS);
  for (const d of AI_PARAM_DEFS) if (rnd() < 0.6) sl[d.key] = d.type === 'bool' ? rnd() < 0.5 : Math.round(rnd() * 300) / 100;
  if (rnd() < 0.7) sl.auto = rnd() < 0.8 ? ['depth', 'radius'].filter(() => rnd() < 0.5) : 'x';
  if (rnd() < 0.7) sl.off = rnd() < 0.8 ? ['jump1'].filter(() => rnd() < 0.5) : 3;
  if (rnd() < 0.1) sl.oldKey = 1;
  return sl;
};
// 範囲内の数。ときどき、わざと変な値（null・極端な値）を返して、移行処理を試す
const num = (lo, hi) => (rnd() < 0.1 ? oneOf([null, 0, -3, 1e9, 2.5, 0.0625, 7.3]) : lo + rnd() * (hi - lo));
for (let g = 0; g < 30000; g++) {
  const saved = {};
  const add = (k, f, p = 0.5) => { const v = maybe(p, f); if (v !== undefined) saved[k] = v; };
  add('riseSpeed', () => oneOf([0, 50, 100, 333, 1e-3]), 0.2);
  add('sinkSpeed', () => oneOf([0, 50, 100, 333, 1e-3]), 0.2);
  add('riseTime', () => num(0, 70)); add('sinkTime', () => num(0, 70)); add('chainRate', () => num(0, 60));
  for (const k of ['maxStack', 'climb', 'pushMax', 'jump1H', 'throwMax']) add(k, () => num(-2, 25));
  add('players', () => 1 + ri(40)); add('spawn', () => ri(5000));
  add('defV2', () => rnd() < 0.7, 0.8); add('aiAutoOff', () => rnd() < 0.7, 0.8); add('aiOffV1', () => rnd() < 0.7, 0.8);
  add('ai', () => oneOf(['easy', 'normal', 'hard', 'oni', 'xx']));
  add('aiEngine', () => 'js', 0.1);
  add('partVol', () => (rnd() < 0.1 ? null : { melody: ri(100), drums: ri(100) }), 0.3);
  add('aiSlots', () => (rnd() < 0.1 ? 'bad' : Array.from({ length: ri(40) }, randSlot)), 0.6);
  add('size', () => 4 + ri(90)); add('camFix', () => rnd() < 0.5);
  same('設定 ' + JSON.stringify(saved).slice(0, 200), oldNormalize(saved), normalizeSettings(JSON.parse(JSON.stringify(saved))));
}
// 空の保存値（初めて遊ぶ時）
same('設定 空', oldNormalize({}), normalizeSettings({}));

console.log(JSON.stringify({ test: 'tricks-settings', checks, trickNames: names.size, fails }));
process.exit(fails ? 1 : 0);
