// 設定（タイトル画面・一時停止の設定。localStorage に保存）の窓口
// 初期値と、前の版の保存値からの移行・範囲のそろえ方は PureScript（purs/src/Settings.purs → src/ps.js）。ここでは読み書きとオブジェクトの書き換えだけ
import * as PS from '../ps.js';
import { MAX_PLAYERS, RISE_TIME, SINK_TIME } from './constants.js';
import { KEYS } from '../data/storage-keys.js';
import { loadJSON, saveJSON } from './storage.js';
import { scrubLike } from './sanitize.js';

// PureScript の Maybe に渡すため、undefined も null にそろえる
const num = (v) => (v == null ? null : v); // undefined も null として渡す
const AI_DELAY_MAX = 2; // CPU の「考える時間」の上限（秒）
// CPU の枠：人数の上限まで（足りない分は最後の枠の写し、1つも無ければ設定の強さのプリセット）
function fixSlots(s) {
  // PureScript の返す席の形を、ゲームの使う形に開く
  const slotOf = (o) => ({ preset: o.preset, ...o.level, auto: [...o.auto], off: [...o.off] });
  const slots = Array.isArray(s.aiSlots) ? s.aiSlots.map((sl) => ({ ...sl })) : [];
  while (slots.length < MAX_PLAYERS) slots.push(slots.length ? { ...slots[slots.length - 1] } : slotOf(PS.defaultSlot(String(s.ai))));
  for (const sl of slots) fixSlot(sl, !s.aiAutoOff, !s.aiOffV1);
  return slots;
}
// 前の版で保存した枠を、今の項目に合わせる。頻度・割合の項目の「自動」は無効に、初期値の「無効」を、
// 前の保存値にも一度だけ当てる（resetAuto・resetOff）。配列でなければ初期値に
function fixSlot(sl, resetAuto, resetOff) {
  delete sl.chainOne; // なくした項目「連鎖に1つずつ繋ぐ」
  if (typeof sl.delay === 'number' && sl.delay > AI_DELAY_MAX) sl.delay = AI_DELAY_MAX; // 考える時間の上限（前は 20 秒まで）
  // 新しく増えたCPU設定の項目は、プリセットの値で補う
  const add = PS.slotMissing(typeof sl.preset === 'string' ? sl.preset : null)(Object.keys(sl).filter((k) => sl[k] !== undefined));
  for (const { key, v } of [...add.nums, ...add.bools]) sl[key] = v;
  if (resetAuto || !Array.isArray(sl.auto)) sl.auto = [...PS.autoDefault];
  if (resetOff || !Array.isArray(sl.off)) sl.off = [...PS.offDefault];
}
// CPU の枠 1 つから、危ない値を取り除く（見本は「ふつう」の枠）
export const scrubSlot = (slot) => scrubLike(slot, PS.defaultSlot('normal').level);
// 設定全体から、危ない値を取り除く。足りない項目は足さず、移行もしない（共有リプレイの設定にも使う）
export function scrubSettings(saved) {
  const s = scrubLike(saved, PS.defaultSettings);
  if (Array.isArray(s.aiSlots)) s.aiSlots = s.aiSlots.map(scrubSlot);
  return s;
}
// 保存値（saved）を初期値に重ね、移行して、ゲームが使う設定のオブジェクトを返す（saved は書き換えない）
export function normalizeSettings(saved) {
  const def = PS.defaultSettings;
  const s = { ...def, partVol: { ...def.partVol }, ...scrubSettings(saved) };
  // CPUの思考ルーチンの選択（JavaScript 版／PureScript 版）はなくなった
  delete s.aiEngine; delete s.aiEnginePicked;
  // 古い版の値を今の形に直す（決まりは purs/src/Settings.purs）
  const m = PS.migrate({
    riseSpeed: num(s.riseSpeed), sinkSpeed: num(s.sinkSpeed), riseTime: num(s.riseTime), sinkTime: num(s.sinkTime), chainRate: num(s.chainRate),
    maxStack: num(s.maxStack), climb: num(s.climb), pushMax: num(s.pushMax), jump1H: num(s.jump1H), throwMax: num(s.throwMax),
    players: s.players, spawn: s.spawn, defV2: !!s.defV2, riseDefault: RISE_TIME, sinkDefault: SINK_TIME, maxPlayers: MAX_PLAYERS,
  });
  if (s.riseSpeed) delete s.riseSpeed;
  if (s.sinkSpeed) delete s.sinkSpeed;
  // 声部の音量：保存に無い声部は初期値で補う
  s.partVol = { ...def.partVol, ...(s.partVol || {}) };
  s.defV2 = true;
  Object.assign(s, m);
  s.aiSlots = fixSlots(s);
  // 移行が済んだ印（次に読む時、同じ直しをくり返さない）
  s.aiAutoOff = true; s.aiOffV1 = true;
  return s;
}

// 起動時に端末の保存値を読み、初期値に重ねて settings を作る（壊れていれば初期値）
export const settings = normalizeSettings(loadJSON(KEYS.settings, {}));

// unit きざみにそろえて lo〜hi に収める（設定画面の値）
export const snap = (v, unit, lo, hi) => PS.snap(Number(v))(unit)(lo)(hi);

// 保存する。チュートリアル・お題の間は、遊ぶ前の設定（saved）の方を保存する
export function saveSettingsWith(saved) {
  saveJSON(KEYS.settings, saved ? { ...settings, ...saved } : settings);
}
// 終わる条件の埋まり具合（0〜1）。設定は % で持つ
export const endFill = () => settings.endFill / 100; // 盤面がこれだけ埋まると終了
export const maxStack = () => settings.maxStack; // サイコロを積める段数（設定）
