// 外から来る値（復元ファイル・同期・共有リプレイのリンク・端末の保存値）を、決まった形と範囲にそろえる。
// 保存値は画面の HTML に入り、起動の時にも使うので、形の違う値を通すと、ページの中でプログラムが動いたり、起動できなくなったりする。
// 決まりはここ 1 か所に置く。正しい値は変えない（共有リプレイの展開も変わらない）。項目を増やしたら、ここにも足す
import * as PS from '../ps.js';
import { SPECIES } from '../data/species.js';
import { SONGS, PARTS } from '../data/songs.js';
import { MAP_MODES } from '../data/display.js';
import { PZ_KEY } from '../data/puzzle-levels.js';
import { KEYS } from '../data/storage-keys.js';
import { MAX_CUSTOM, MAX_FOES } from '../data/limits.js';

// ---- 値 1 つの決まり。どれも、合わなければ undefined（取り除く） ----
const isObject = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
const list = (v) => (Array.isArray(v) ? v : []);
const finite = (v) => (typeof v === 'number' && Number.isFinite(v) ? v : undefined);
const num = (lo, hi) => (v) => (finite(v) === undefined ? undefined : Math.min(hi, Math.max(lo, v))); // 数は範囲に収める
const int = (lo, hi) => (v) => (Number.isInteger(v) ? num(lo, hi)(v) : undefined);
const bool = (v) => (typeof v === 'boolean' ? v : undefined);
const str = (v) => (typeof v === 'string' ? v : undefined);
const oneOf = (...a) => (v) => (a.includes(v) ? v : undefined);
const ID = /^[\w-]{1,40}$/; // 保存した重み・成績の番号
const id = (v) => (typeof v === 'string' && ID.test(v) ? v : undefined);
const emptyOrId = (v) => (v === '' ? '' : id(v));
// 見本 rules にある項目だけを、決まりを通して写す（ほかの項目は捨てる）
const pick = (v, rules) => {
  const out = {};
  if (!isObject(v)) return out;
  for (const k of Object.keys(v)) {
    if (!Object.prototype.hasOwnProperty.call(rules, k)) continue;
    const x = rules[k](v[k]);
    if (x !== undefined) out[k] = x;
  }
  return out;
};
// 今ある項目はそのままに、rules の項目だけを直す（合わないものは消す）
const fix = (v, rules) => {
  const out = { ...v };
  for (const [k, rule] of Object.entries(rules)) {
    if (!(k in out)) continue;
    const x = rule(out[k]);
    if (x === undefined) delete out[k]; else out[k] = x;
  }
  return out;
};

// ---- 設定 ----
const LEVELS = PS.levelsJs.map((l) => l.key);
const PARAM_KEYS = PS.paramDefsJs.map((d) => d.key);
const keyList = (v) => (Array.isArray(v) ? v.filter((k) => PARAM_KEYS.includes(k)) : undefined);
// CPU の席 1 つ
const SLOT_RULES = {
  preset: oneOf(...LEVELS, 'custom'),
  ...Object.fromEntries(PS.paramDefsJs.map((d) => [d.key, d.isBool ? bool : num(d.min, d.max)])),
  auto: keyList, off: keyList,
  species: int(-1, SPECIES.length - 1), color: int(-1, 4),
  nn: bool, nnw: emptyOrId, nnDepth: int(0, 10), nnMix: bool, nnv: oneOf(0, 1, true, false),
};
export const cleanSlot = (v) => pick(v, SLOT_RULES);
const SETTING_RULES = {
  size: num(4, 100), dens: num(0, 100), players: int(1, 32), control: oneOf('human', 'watch'), ai: oneOf(...LEVELS), time: num(0, 10800),
  bgm: (v) => (v === 'auto' || v === 'shuffle' || (/^\d{1,4}$/.test(v) && typeof v === 'string' && +v < SONGS.length) ? v : undefined),
  bgmVol: num(0, 100), seVol: num(0, 100), partVol: (v) => pick(v, Object.fromEntries(PARTS.map((k) => [k, num(0, 200)]))),
  species: int(0, SPECIES.length - 1), color: int(0, 4),
  aiSlots: (v) => (Array.isArray(v) ? v.slice(0, 32).map(cleanSlot) : undefined),
  quality: oneOf('auto', 'high', 'medium', 'low'), shadows: oneOf('on', 'off'), fxLevel: oneOf('full', 'calm'), dieShape: oneOf('square', 'round'), titleDemo: oneOf('on', 'off'),
  jump1H: num(1, 10), throwMax: num(1, 20), maxStack: num(1, 10), climb: num(1, 10), pushMax: num(1, 10), countdown: int(0, 10),
  chainRate: num(0, 50), oneRange: oneOf('link', 'all'), spawn: num(0, 5000), riseTime: num(0, 60), sinkTime: num(0.125, 60),
  camFix: bool, camLimit: bool, map: oneOf(...Object.keys(MAP_MODES)), endFill: num(1, 100),
  // 前の版の項目と、移行が済んだ印
  riseSpeed: num(0, 1e6), sinkSpeed: num(0, 1e6), defV2: bool, aiAutoOff: bool, aiOffV1: bool,
};
export const cleanSettings = (v) => pick(v, SETTING_RULES);

// ---- お題 ----
const STEP = new RegExp(`^[urdl](${Object.keys(PZ_KEY).filter(Boolean).join('|')})?\\*?$`);
// お題 1 問の形が正しいか（自作のお題は、復元ファイルや同期からも来る）
export function validPuzzle(P) {
  const count = (v) => v === undefined || (Number.isInteger(v) && v >= 0 && v <= 1000);
  if (!isObject(P) || !Number.isInteger(P.N) || P.N < 2 || P.N > 10 || !Number.isInteger(P.m) || !count(P.m) || !count(P.c) || !count(P.k)) return false;
  const cell = (x) => Number.isInteger(x) && x >= 0 && x < P.N;
  return typeof P.g === 'string' && /^(all|chain\d{1,3}|clear\d{1,3})$/.test(P.g)
    && Array.isArray(P.s) && P.s.length === 2 && P.s.every(cell)
    && typeof P.d === 'string' && P.d.split(' ').every((t) => /^\d\d[1-6][1-6]$/.test(t) && cell(+t[0]) && cell(+t[1]))
    && typeof P.a === 'string' && P.a.split(' ').filter(Boolean).every((t) => STEP.test(t))
    && Object.keys(P).every((k) => ['N', 's', 'd', 'g', 'm', 'a', 'c', 'k'].includes(k));
}

// ---- ニューラルネットの重み ----
const numbers = (v) => list(v).filter((x) => finite(x) !== undefined);
const WEIGHT_RULES = {
  id, name: (v) => (typeof v === 'string' ? v.slice(0, 40) : '無題'), st: str, net: (v) => (isObject(v) ? v : undefined),
  games: finite, updates: finite, score: finite, phase: oneOf('self', 'imitate'), hist: numbers,
  evals: (v) => list(v).filter((e) => isObject(e) && ['u', 'nn', 'cpu'].every((k) => finite(e[k]) !== undefined)),
};
const weight = (v) => (isObject(v) ? fix(v, WEIGHT_RULES) : undefined);
// 保存した重みの一覧。番号が使えない形の枠は、番号を付け直して残す（重みは消さない）
const weightList = (v) => list(v).map(weight).filter(Boolean).map((o, i) => (o.id ? o : { ...o, id: `wfix${i}` }));

// ---- 成績など ----
// 成績 1 件。画面で計算や一覧の作成に使う項目の型を見る（名前や見出しは、画面に出す時に esc する）
const maybe = (v, type) => v === undefined || (type === 'number' ? finite(v) !== undefined : typeof v === type);
const record = (r) => {
  if (!isObject(r) || !id(r.id) || !maybe(r.t, 'number') || !maybe(r.data, 'string') || !maybe(r.size, 'number') || !maybe(r.time, 'number')) return undefined;
  if (r.rows === undefined) return maybe(r.title, 'string') ? r : undefined; // 成績を付ける前の版の件
  const row = (x) => isObject(x) && finite(x.score) !== undefined && maybe(x.name, 'string') && maybe(x.maxChain, 'number') && maybe(x.cleared, 'number');
  const ok = Array.isArray(r.rows) && r.rows.length && r.rows.every(row) && Number.isInteger(r.me) && r.me >= -1 && r.me < r.rows.length;
  return ok ? r : undefined;
};
const stats = (v) => {
  if (!isObject(v)) return undefined;
  const count = (x) => finite(x) ?? 0;
  const out = fix(v, { games: count, wins: count, total: count, best: count, bestChain: count });
  if ('ids' in out) out.ids = list(out.ids).filter(id);
  return out;
};
const ghost = (g) => isObject(g) && finite(g.score) !== undefined && finite(g.t) !== undefined
  && Array.isArray(g.track) && g.track.every((p) => Array.isArray(p) && p.every((x) => finite(x) !== undefined));
const entries = (v, ok) => (isObject(v) ? Object.fromEntries(Object.entries(v).filter(([k, x]) => k !== '__proto__' && ok(x))) : undefined);
const level = (v) => (v === '' || v === 'custom' || LEVELS.includes(v) ? v : undefined);
const seat = (v) => pick(v, { level, slot: int(0, 7), w: emptyOrId });

// 保存場所 → 中身（JSON を読んだ値）の決まり。undefined を返したら、その記録は使わない
const VALUE_RULES = {
  [KEYS.settings]: (v) => (isObject(v) ? cleanSettings(v) : undefined),
  [KEYS.aiSaves]: (v) => (Array.isArray(v)
    ? v.map((o) => (isObject(o) && isObject(o.slot) ? { t: finite(o.t) ?? 0, name: String(str(o.name) ?? '').slice(0, 16), slot: cleanSlot(o.slot) } : null)) : undefined),
  [KEYS.nnOpp]: (v) => (isObject(v) ? pick(v, { level, slot: int(0, 7), count: int(1, MAX_FOES), seats: (a) => list(a).slice(0, MAX_FOES).map(seat) }) : undefined),
  [KEYS.nnEval]: (v) => (isObject(v) ? pick(v, { every: num(1, 100), vary: bool }) : undefined),
  [KEYS.deleted]: (v) => list(v).filter(id),
  [KEYS.replays]: (v) => list(v).map(record).filter(Boolean),
  [KEYS.recordStats]: stats,
  [KEYS.ghosts]: (v) => entries(v, ghost),
  [KEYS.puzzles]: (v) => (isObject(v)
    ? Object.fromEntries(Object.entries(v).filter(([k, a]) => /^[a-z]{1,4}\d{0,3}$/.test(k) && Array.isArray(a)).map(([k, a]) => [k, a.filter((i) => Number.isInteger(i) && i >= 0)])) : undefined),
  [KEYS.customPuzzles]: (v) => list(v).filter(validPuzzle).slice(0, MAX_CUSTOM),
  [KEYS.nn]: weight, [KEYS.nnBest]: weight, [KEYS.nnSaves]: weightList,
};

// 保存場所 key の文字列をそろえる。戻り値：そのまま使えるなら text、直したら新しい文字列、使えなければ null
export function cleanText(key, text) {
  if (!Object.prototype.hasOwnProperty.call(VALUE_RULES, key)) return text;
  try {
    const v = JSON.parse(text), clean = VALUE_RULES[key](v);
    if (clean === undefined) return null;
    const out = JSON.stringify(clean);
    return out; // 元の値は文字にし直さない（深い入れ子で落ちるため）
  } catch (e) { return null; } // 読めない（壊れている）ものは使わない
}
// 端末に残っている記録をそろえる（起動の時に 1 回）。直す所があるものだけを書き直す
export function cleanStore(store) {
  for (const key of Object.keys(VALUE_RULES)) {
    try {
      const text = store.getItem(key); if (text === null) continue;
      const out = cleanText(key, text);
      if (out === null) store.removeItem(key); else if (out !== text) store.setItem(key, out);
    } catch (e) { /* 保存場所が使えない */ }
  }
}
