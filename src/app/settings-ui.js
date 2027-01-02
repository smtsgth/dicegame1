// 設定の窓：つまみ・選択の表示と書き込み、タイトルに出す「いまの設定」（CPU の細かい設定は ai-panel.js、生き物選びは picker.js）
import { PARTS, PART_NAMES } from '../data/songs.js';
import { SPAWN_WORDS } from '../data/texts.js';
import { AI_LEVELS, nnFields } from '../ai.js';
import { RISE_TIME, SINK_TIME } from '../game/constants.js';
import { snap } from '../game/settings.js';
import { chainMul } from '../game/rules.js';
import { G } from './state.js';
import { COUNT_STEP } from '../game/constants.js';
import { $, applyQuality, audio, maxPR, camera, dynRes, renderer, setDiceRound } from './core.js';
import { fmtMul } from './match.js';
import { fmtTime } from './hud.js';
import { setCamFix, setCamLimit } from './camera.js';
import { aiLevel } from './ai-summary.js';
import { presetSlot } from './ai-slot.js';
import { change, opt, refreshOptions } from './options.js';
import { bindParts, partPic, partReset, partSlider } from './part-volume.js';
import './set-song.js';
import { effect } from './signal.js';
import { setupTitleScene } from './title-stage.js';
import { SETTING_RANGES } from '../data/limits.js';

// 表示は effect（signal.js）で書く。中で読んだ設定（opt）が変わると、その表示だけが自動で描き直される。
// 設定を変える側は change を呼ぶだけでよく、描き直しや保存を呼ぶ必要はない

// ---- つまみ・選択 ----
const fmtSec = (t) => `${+t.toFixed(3)}秒`; // 1/8 秒きざみ（例 2.125秒）
const pct = (v) => `${v}%`; // 割合（値がそのまま % のもの）
// 設定の項目 → 値の書き方（設定の窓・まとめ・一時停止の窓で共通）
const FORMAT = {
  size: (v) => `${v} × ${v}`, dens: pct, endFill: pct, players: (v) => `${v}人`,
  time: (v) => (v > 0 ? fmtTime(v) : 'なし'),
  countdown: (v) => (v ? `${v}カウント（${+(v * COUNT_STEP).toFixed(1)}秒）` : 'なし'),
  maxStack: (v) => (v === 1 ? '積めない' : `${v}段`), pushMax: (v) => `${v}段`, climb: (v) => `${v}段`, jump1H: (v) => `${v}段`, throwMax: (v) => `${v}マス`,
  chainRate: (v) => (v === 0 ? 'なし' : `+${fmtMul(v)}ずつ`), spawn: pct, riseTime: fmtSec, sinkTime: fmtSec, bgmVol: pct, seVol: pct,
};
const valueText = (key) => FORMAT[key](opt(key)); // 項目 key の今の値を文字に（effect の中で呼べば、変わった時に描き直される）
// 変えた時に、ほかの項目も合わせるもの：初期量は終わる量より少なくしておく
const FOLLOW = {
  dens: (v) => ({ endFill: opt('endFill') < v + 5 ? Math.min(95, v + 5) : opt('endFill') }),
  endFill: (v) => ({ dens: opt('dens') > v - 5 ? Math.max(10, v - 5) : opt('dens') }),
};
// 部品 id の文字を、text() の結果に追従させる
export const bindText = (id, text) => effect(() => { $(id).textContent = text(); });
// つまみ id を設定の項目 key につなぐ。out：値を書く所の id（無ければ書かない）
export function bindSlider(id, key, out) {
  if (SETTING_RANGES[key]) [$(id).min, $(id).max] = SETTING_RANGES[key]; // 範囲はデータ（値より先に入れる）
  effect(() => { $(id).value = opt(key); });
  if (out) bindText(out, () => valueText(key));
  $(id).addEventListener('input', (e) => {
    const v = Number(e.target.value);
    change({ [key]: v, ...FOLLOW[key]?.(v) });
    if (key === 'seVol') audio.sfx('ui'); // 効果音の大きさは、鳴らして確かめる
  });
}
// 選ぶ欄 id を設定の項目 key につなぐ
export function bindSelect(id, key) {
  effect(() => { $(id).value = opt(key); });
  $(id).addEventListener('change', (e) => change({ [key]: e.target.value }));
}
// −／＋：つまみ id の範囲を超えないように、項目 key を d だけ動かす
export function stepOption(id, key, d) {
  const el = $(id);
  change({ [key]: snap(opt(key) + d, Math.abs(d), Number(el.min), Number(el.max)) });
  audio.sfx('ui');
}
// 設定の窓のつまみ：[つまみの id, 設定の項目, 値を書く所の id]
for (const row of [
  ['size', 'size', 'sizeval'], ['dens', 'dens', 'densval'], ['endfill', 'endFill', 'endfillval'], ['players', 'players', 'playersval'],
  ['timelimit', 'time', 'timeval'], ['countdown', 'countdown', 'countdownval'],
  ['maxstack', 'maxStack', 'maxstackval'], ['pushmax', 'pushMax', 'pushmaxval'], ['climb', 'climb', 'climbval'], ['jump1h', 'jump1H', 'jump1hval'], ['throwmax', 'throwMax', 'throwmaxval'],
  ['chainrate', 'chainRate', 'chainval'], ['spawn', 'spawn', 'spawnval'], ['riseTime', 'riseTime', 'riseval'], ['sinkTime', 'sinkTime', 'sinkval'],
  ['bgmvol', 'bgmVol'], ['sevol', 'seVol'],
]) bindSlider(...row);
// −／＋ の釦：[id の頭, つまみの id, 設定の項目, 1 回で動く量]
for (const [pre, id, key, d] of [
  ['rise', 'riseTime', 'riseTime', 0.125], ['sink', 'sinkTime', 'sinkTime', 0.125],
  ['chain', 'chainrate', 'chainRate', 0.25], ['time', 'timelimit', 'time', 15],
]) {
  $(pre + 'minus').addEventListener('click', () => stepOption(id, key, -d));
  $(pre + 'plus').addEventListener('click', () => stepOption(id, key, d));
}
for (const [id, key] of [['fxlevel', 'fxLevel'], ['onerange', 'oneRange'], ['control', 'control'], ['quality', 'quality'], ['shadows', 'shadows'], ['dieshape', 'dieShape'], ['titledemo', 'titleDemo']]) bindSelect(id, key);
effect(() => { setDiceRound(opt('dieShape') === 'round'); });

// ---- 説明の文と「初期値」釦 ----
// 湧き上がる・消える速さの初期値（「初期値」釦）
export const RST_DEFAULT = { riseTime: RISE_TIME, sinkTime: SINK_TIME };
// 連鎖の倍率の例（一時停止の窓でも使う）
export const chainHint = () => { opt('chainRate'); return `2連鎖 ×${fmtMul(chainMul(2))}・3連鎖 ×${fmtMul(chainMul(3))}・5連鎖 ×${fmtMul(chainMul(5))}`; }; // chainMul は settings を直接読むので、先に opt で覚えさせる
bindText('chainhint', chainHint);
bindText('risehint', () => (opt('riseTime') === 0 ? '一瞬で湧き上がる' : `${valueText('riseTime')}かけて湧き上がる（初期0.875秒）`));
bindText('sinkhint', () => `${valueText('sinkTime')}かけて沈みきる・その間は上に乗って連鎖できる（初期1秒）`);
bindText('spawnhint', () => (opt('spawn') === 0 ? '新しいサイコロは出てきません' : SPAWN_WORDS.find(([lim]) => opt('spawn') < lim)[1]));
// 「初期値」釦（設定の窓と一時停止の窓の両方）：初期値のときは押せない
for (const b of document.querySelectorAll('[data-rst]')) effect(() => { b.disabled = opt(b.dataset.rst) === RST_DEFAULT[b.dataset.rst]; });

// ---- 音・画質・視点・CPU の強さ ----
// 音量を音の部品へ
effect(() => {
  audio.bgmVol = opt('bgmVol') / 100; audio.seVol = opt('seVol') / 100;
  for (const k of PARTS) audio.partVol[k] = (opt('partVol')[k] ?? 100) / 100;
  audio.applyVolume();
});
// 画質と影を画面へ
effect(() => { opt('quality'); opt('shadows'); applyQuality(); });
$('quality').addEventListener('change', () => { if (G.state === 'title') setupTitleScene(); }); // 景色の量が変わるので、タイトルの背景も作り直す
// 後ろの対戦の有り無し：生き物を作り直す
$('titledemo').addEventListener('change', () => { if (G.state === 'title') setupTitleScene(); });
// 視点固定：距離も変わるので、切り替えは camera.js で行う
effect(() => { $('camfix').value = opt('camFix') ? 'fix' : 'follow'; });
$('camfix').addEventListener('change', (e) => setCamFix(e.target.value === 'fix', true));
// 近づきの制限（いちばん拡大しても盤面全体が見える）
effect(() => { $('camlimit').value = opt('camLimit') ? 'on' : 'off'; });
$('camlimit').addEventListener('change', (e) => setCamLimit(e.target.value === 'on'));
// まとめて段階を選ぶと全員が同じ段階に。見た目とニューラルの設定は残す
$('ailevel').addEventListener('change', (e) => {
  const p = e.target.value;
  if (p in AI_LEVELS) change({ aiSlots: opt('aiSlots').map((o) => ({ ...presetSlot(p, o), ...nnFields(o) })) });
});
// BGMの声部ごとの音量（0〜200%）
$('partvols').innerHTML = PARTS.map((k) => {
  const slider = partSlider('pv', k, ` aria-label="${PART_NAMES[k]}の音量" style="flex:1"`);
  return `<span class="row2 pv">${partPic(k)}<span class="pvn">${PART_NAMES[k]}</span>${slider}<b id="pvv_${k}">100%</b>${partReset(k)}</span>`;
}).join('');
bindParts('partvols', 'pv', 'partresetall');

// 画面の大きさが変わったら、カメラと描く大きさを合わせる
window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  if (dynRes.pr > maxPR()) { dynRes.pr = maxPR(); renderer.setPixelRatio(dynRes.pr); } // 広げたときに細かすぎないように
  renderer.setSize(window.innerWidth, window.innerHeight);
  dynRes.cool = 2;
});

// ---- 設定の窓（ゲームの設定はすべてこの窓にまとめる）とタイトルの「いまの設定」 ----
const optionText = (id, v) => [...$(id).options].find((o) => o.value === v)?.textContent ?? ''; // 選ぶ欄 id で、値 v の選択肢の文字
// まとめに出す項目：[見出し, 値の文字を返す関数]
const SUM_ROWS = [
  ['フィールド', () => valueText('size')], ['人数', () => valueText('players')], ['操作', () => optionText('control', opt('control'))], ['CPU', () => optionText('ailevel', aiLevel())],
  ['制限時間', () => valueText('time')], ['サイコロの湧く速さ', () => valueText('spawn')], ['連鎖倍率', () => valueText('chainRate')], ['BGM', () => optionText('bgmsel', opt('bgm'))],
];
effect(() => { $('setsumlist').innerHTML = SUM_ROWS.map(([k, text]) => `<div><dt>${k}</dt><dd>${text().replace(/[<>&]/g, '')}</dd></div>`).join(''); });
// 設定の窓が開いているか
export const setOpen = () => !$('setpanel').classList.contains('hidden');
// 設定の窓を閉じる（保存は、変えるたびに済んでいる）
export function closeSettings() { $('setpanel').classList.add('hidden'); }
$('setbtn').addEventListener('click', () => { audio.sfx('ui'); refreshOptions(); $('setpanel').classList.remove('hidden'); $('setpanel').scrollTop = 0; });
$('setclose').addEventListener('click', () => { audio.sfx('ui'); closeSettings(); });
// 窓の外側（暗いところ）を押しても閉じる
$('setpanel').addEventListener('click', (e) => { if (e.target === $('setpanel')) closeSettings(); });
