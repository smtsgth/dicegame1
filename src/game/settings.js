// 設定（タイトル画面・一時停止の設定。localStorage に保存）と、前の版の保存値からの移行
import { AUTO_DEFAULT, OFF_DEFAULT, AI_LEVELS, AI_PARAM_DEFS } from '../ai.js';
import { MAX_PLAYERS, RISE_TIME, SINK_TIME } from './constants.js';

export const settings = {
  size: 24, dens: 25, players: 4, control: 'human', ai: 'normal', time: 180,
  bgm: 'auto', bgmVol: 50, seVol: 80, partVol: { melody: 100, piano: 100, chords: 100, bass: 100, drums: 100 }, species: 0, color: 0, aiSlots: null, quality: 'auto', fxLevel: 'full', jump1H: 2, throwMax: 3, maxStack: 3, climb: 1, pushMax: 1, countdown: 3, chainRate: 1, oneRange: 'link', spawn: 2000, riseTime: 0.875, sinkTime: 1, camFix: false, map: 'small', endFill: 80,
};
try { Object.assign(settings, JSON.parse(localStorage.getItem('korokoro-settings') || '{}')); } catch (e) { /* なし */ }
// 旧％設定からの移行
// CPUの思考ルーチンの選択（JavaScript 版／PureScript 版）はなくなった
delete settings.aiEngine; delete settings.aiEnginePicked;
if (settings.riseSpeed) { settings.riseTime = Math.min(86400, Math.round(2.0 * 1000 / settings.riseSpeed) / 10); delete settings.riseSpeed; }
if (settings.sinkSpeed) { settings.sinkTime = Math.max(0.1, Math.min(86400, Math.round(5.0 * 1000 / settings.sinkSpeed) / 10)); delete settings.sinkSpeed; }
// 湧き上がる・消える速さは 60 秒まで 1/8 秒きざみ、連鎖倍率は 1/32 きざみ（前の保存値もそろえる）
export const snap = (v, unit, lo, hi) => Math.max(lo, Math.min(hi, Math.round(Number(v) / unit) * unit));
settings.partVol = { melody: 100, piano: 100, chords: 100, bass: 100, drums: 100, ...(settings.partVol || {}) };
// 初期値の見直し（積める段数3・人数4・湧く速さ2000%・湧き上がり0.875秒・消える速さ1秒）を、前の保存値にも一度だけ当てる
if (!settings.defV2) { Object.assign(settings, { maxStack: 3, players: 4, spawn: 2000, riseTime: RISE_TIME, sinkTime: SINK_TIME }); settings.defV2 = true; }
// 積める・歩いて登れる・押し飛ばせる・1マスジャンプの段数は 10 段まで
settings.maxStack = Math.max(1, Math.min(10, Math.round(settings.maxStack ?? 3)));
settings.climb = Math.max(1, Math.min(10, Math.round(settings.climb ?? 1)));
settings.pushMax = Math.max(1, Math.min(10, Math.round(settings.pushMax ?? 1)));
settings.jump1H = Math.max(1, Math.min(10, Math.round(settings.jump1H ?? 2)));
settings.throwMax = Math.max(1, Math.min(20, Math.round(settings.throwMax ?? 3))); // 投げて届くマス数
settings.riseTime = snap(settings.riseTime ?? RISE_TIME, 0.125, 0, 60);
settings.sinkTime = snap(settings.sinkTime ?? SINK_TIME, 0.125, 0.125, 60);
settings.chainRate = snap(settings.chainRate ?? 1, 1 / 32, 0, 50);
{
  const def = () => ({ preset: settings.ai in AI_LEVELS ? settings.ai : 'normal', ...AI_LEVELS[settings.ai in AI_LEVELS ? settings.ai : 'normal'], auto: [...AUTO_DEFAULT], off: [...OFF_DEFAULT] });
  if (!Array.isArray(settings.aiSlots)) settings.aiSlots = [];
  while (settings.aiSlots.length < MAX_PLAYERS) settings.aiSlots.push(settings.aiSlots.length ? { ...settings.aiSlots[settings.aiSlots.length - 1] } : def());
  settings.players = Math.min(MAX_PLAYERS, settings.players);
  // 新しく増えたCPU設定の項目は、プリセットの値で補う
  for (const sl of settings.aiSlots) for (const d of AI_PARAM_DEFS) if (sl[d.key] === undefined) sl[d.key] = (AI_LEVELS[sl.preset] || AI_LEVELS.normal)[d.key];
  // 頻度・割合の項目の「自動」は無効に（前の版で自動にした保存値も一度だけ外す）
  if (!settings.aiAutoOff) { for (const sl of settings.aiSlots) sl.auto = [...AUTO_DEFAULT]; settings.aiAutoOff = true; }
  for (const sl of settings.aiSlots) if (!Array.isArray(sl.auto)) sl.auto = [...AUTO_DEFAULT];
  // 初期値の「無効」（準備上手・チェイン好き・長連鎖狙い・大きい目の連鎖好き 以外）を、前の保存値にも一度だけ当てる
  if (!settings.aiOffV1) { for (const sl of settings.aiSlots) sl.off = [...OFF_DEFAULT]; settings.aiOffV1 = true; }
  for (const sl of settings.aiSlots) if (!Array.isArray(sl.off)) sl.off = [...OFF_DEFAULT];
}


// 保存する。チュートリアル・お題の間は、遊ぶ前の設定（saved）の方を保存する
export function saveSettingsWith(saved) {
  try { localStorage.setItem('korokoro-settings', JSON.stringify(saved ? { ...settings, ...saved } : settings)); } catch (e) { /* なし */ }
}
export const endFill = () => settings.endFill / 100; // 盤面がこれだけ埋まると終了
export const maxStack = () => settings.maxStack; // サイコロを積める段数（設定）
