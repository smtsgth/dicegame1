// 設定の窓：つまみ・選択の表示と書き込み、生き物選び、タイトルに出す「いまの設定」（CPU の細かい設定は ai-panel.js、3D プレビューは preview.js）
import { PARTS, PART_NAMES } from '../data/songs.js';
import { AI_LEVELS, nnFields } from '../ai.js';
import { RISE_TIME, SINK_TIME } from '../game/constants.js';
import { settings, snap } from '../game/settings.js';
import { chainMul } from '../game/rules.js';
import { SPECIES } from '../creatures.js';
import { G } from './state.js';
import { pickerPreviewSet, spIcon } from './preview.js';
import { $, COUNT_STEP, applyQuality, audio, maxPR, camera, dynRes, renderer, saveSettings } from './core.js';
import { fmtMul } from './match.js';
import { fmtTime } from './hud.js';
import { setCamFix } from './camera.js';
import { syncAiSummary } from './ai-summary.js';
import { presetSlot } from './ai-slot.js';
import { abilityHtml, btnHtml, swatchHtml } from './html.js';
import { bindParts, partPic, partReset, partSlider, syncParts } from './part-volume.js';
import { syncSetSong } from './set-song.js';
import { setupTitleScene } from './title-scene.js';

// ---- 設定の表示と、つまみ・選択 ----
const fmtSec = (t) => `${+t.toFixed(3)}秒`; // 1/8 秒きざみ（例 2.125秒）
// つまみの一覧：[つまみの id, 設定の項目, 数字を出す所の id, 数字の書き方]。表示も、動かした時の書き込みもこの表で行う
const SLIDERS = [
  ['size', 'size', 'sizeval', (v) => `${v} × ${v}`],
  ['dens', 'dens', 'densval', (v) => `${v}%`],
  ['endfill', 'endFill', 'endfillval', (v) => `${v}%`],
  ['players', 'players', 'playersval', (v) => `${v}人`],
  ['timelimit', 'time', 'timeval', (v) => (v > 0 ? fmtTime(v) : 'なし')],
  ['countdown', 'countdown', 'countdownval', (v) => (v ? `${v}カウント（${+(v * COUNT_STEP).toFixed(1)}秒）` : 'なし')],
  ['maxstack', 'maxStack', 'maxstackval', (v) => (v === 1 ? '積めない' : `${v}段`)],
  ['pushmax', 'pushMax', 'pushmaxval', (v) => `${v}段`],
  ['climb', 'climb', 'climbval', (v) => `${v}段`],
  ['jump1h', 'jump1H', 'jump1hval', (v) => `${v}段`],
  ['throwmax', 'throwMax', 'throwmaxval', (v) => `${v}マス`],
  ['chainrate', 'chainRate', 'chainval', (v) => (v === 0 ? 'なし' : `+${fmtMul(v)}ずつ`)],
  ['spawn', 'spawn', 'spawnval', (v) => `${v}%`],
  ['riseTime', 'riseTime', 'riseval', fmtSec],
  ['sinkTime', 'sinkTime', 'sinkval', fmtSec],
  ['bgmvol', 'bgmVol'], ['sevol', 'seVol'],
];
// 動かした時に、ほかの項目も合わせるつまみ：初期量は終わる量より少なくしておく
const FOLLOW = {
  dens: () => { if (settings.endFill < settings.dens + 5) settings.endFill = Math.min(95, settings.dens + 5); },
  endFill: () => { if (settings.dens > settings.endFill - 5) settings.dens = Math.max(10, settings.endFill - 5); },
};
// 湧き上がる・消える速さの初期値（「初期値」釦）
export const RST_DEFAULT = { riseTime: RISE_TIME, sinkTime: SINK_TIME };
// 湧く速さの感じ：[この % 未満, 言葉]
const SPAWN_WORDS = [
  [70, 'のんびり'], [131, 'ふつう'], [201, 'はやい'], [401, 'とてもはやい'], [701, 'すごくはやい'], [1501, 'あふれる！'], [Infinity, 'あっという間に埋まる！'],
];
// 設定のまとめに出す項目：[見出し, 値を読む部品の id]
const SUM_ROWS = [
  ['フィールド', 'sizeval'], ['人数', 'playersval'], ['操作', 'control'], ['CPU', 'ailevel'],
  ['制限時間', 'timeval'], ['サイコロの湧く速さ', 'spawnval'], ['連鎖倍率', 'chainval'], ['BGM', 'bgmsel'],
];
// 設定（settings）の値を、タイトル画面の部品（スライダー・選択・表示）に反映する。設定を変えた後はいつもこれを呼ぶ
export function syncTitleUI() {
  for (const [id, key, out, fmt] of SLIDERS) { $(id).value = settings[key]; if (out) $(out).textContent = fmt(settings[key]); }
  $('endtxt').textContent = `${settings.endFill}%`;
  $('camfix').value = settings.camFix ? 'fix' : 'follow';
  $('onerange').value = settings.oneRange === 'all' ? 'all' : 'link';
  for (const [id, key] of [['control', 'control'], ['quality', 'quality'], ['shadows', 'shadows'], ['fxlevel', 'fxLevel'], ['bgmsel', 'bgm']]) $(id).value = settings[key];
  syncAiSummary(); syncSetSong();
  syncTempoUI();
  syncSoundUI();
  renderPicker();
  if ($('setsumlist')) syncSetSummary();
}
// 連鎖・湧き・湧き上がる/消える速さの説明と「初期値」釦
function syncTempoUI() {
  const { spawn, riseTime, sinkTime } = settings;
  $('chainhint').textContent = `2連鎖 ×${fmtMul(chainMul(2))}・3連鎖 ×${fmtMul(chainMul(3))}・5連鎖 ×${fmtMul(chainMul(5))}`;
  $('risehint').textContent = riseTime === 0 ? '一瞬で湧き上がる' : `${fmtSec(riseTime)}かけて湧き上がる（初期0.875秒）`;
  $('sinkhint').textContent = `${fmtSec(sinkTime)}かけて沈みきる・その間は上に乗って連鎖できる（初期1秒）`;
  $('spawnhint').textContent = spawn === 0 ? '新しいサイコロは出てきません' : SPAWN_WORDS.find(([lim]) => spawn < lim)[1];
  // 湧き上がる・消える速さの「初期値」釦：初期値のときは押せない
  for (const b of document.querySelectorAll('[data-rst]')) b.disabled = settings[b.dataset.rst] === RST_DEFAULT[b.dataset.rst];
}
// 音量を音の部品へ反映
function syncSoundUI() {
  audio.bgmVol = settings.bgmVol / 100; audio.seVol = settings.seVol / 100;
  for (const k of PARTS) audio.partVol[k] = (settings.partVol[k] ?? 100) / 100;
  syncParts('pv');
  audio.applyVolume();
}
for (const [id, key] of SLIDERS) {
  $(id).addEventListener('input', (e) => { settings[key] = Number(e.target.value); FOLLOW[key]?.(); syncTitleUI(); if (key === 'seVol') audio.sfx('ui'); });
}
// −／＋ の釦：[id の頭, 設定の項目, つまみの id, 1 回で動く量]
const STEPPERS = [
  ['rise', 'riseTime', 'riseTime', 0.125], ['sink', 'sinkTime', 'sinkTime', 0.125],
  ['chain', 'chainRate', 'chainrate', 0.25], ['time', 'time', 'timelimit', 15],
];
for (const [pre, key, slider, d] of STEPPERS) {
  // つまみの範囲を超えないように動かす
  const step = (v) => {
    const el = $(slider); settings[key] = snap(settings[key] + v, d, Number(el.min), Number(el.max));
    audio.sfx('ui'); syncTitleUI();
  };
  $(pre + 'minus').addEventListener('click', () => step(-d)); $(pre + 'plus').addEventListener('click', () => step(d));
}
// 選ぶだけで済む設定
for (const [id, key] of [['fxlevel', 'fxLevel'], ['onerange', 'oneRange']]) $(id).addEventListener('change', (e) => { settings[key] = e.target.value; saveSettings(); });
$('control').addEventListener('change', (e) => { settings.control = e.target.value; syncTitleUI(); });
$('ailevel').addEventListener('change', (e) => {
  const p = e.target.value;
  // まとめて段階を選ぶと全員が同じ段階に。見た目とニューラルの設定は残す
  if (p in AI_LEVELS) settings.aiSlots = settings.aiSlots.map((o) => ({ ...presetSlot(p, o), ...nnFields(o) }));
  syncAiSummary();
});

// 視点固定・画質・影は、その場で画面にも当てる
$('camfix').addEventListener('change', (e) => setCamFix(e.target.value === 'fix', true));
$('quality').addEventListener('change', (e) => {
  settings.quality = e.target.value; saveSettings(); applyQuality();
  if (G.state === 'title') setupTitleScene();
});
$('shadows').addEventListener('change', (e) => { settings.shadows = e.target.value; saveSettings(); applyQuality(); });
// BGMの声部ごとの音量（0〜200%）
$('partvols').innerHTML = PARTS.map((k) => {
  const slider = partSlider('pv', k, ` aria-label="${PART_NAMES[k]}の音量" style="flex:1"`);
  return `<span class="row2 pv">${partPic(k)}<span class="pvn">${PART_NAMES[k]}</span>${slider}<b id="pvv_${k}">100%</b>${partReset(k)}</span>`;
}).join('');
bindParts('partvols', 'pv', 'partresetall', syncTitleUI);
$('partvols').addEventListener('change', () => saveSettings());

// ---- 生き物選び（プレビューは preview.js） ----
function renderPicker() {
  // 種類・色・能力値・回る見本を、今の選び方で描き直す
  $('species').innerHTML = SPECIES.map((s, i) => btnHtml(spIcon(i, i === settings.species ? settings.color : 0) + s.name, { cls: 'sp', on: i === settings.species, data: { i } })).join('');
  const sp = SPECIES[settings.species];
  $('colors').innerHTML = sp.colors.map((c, i) => swatchHtml(c, sp.colorNames[i], i === settings.color, { i })).join('');
  $('pickname').textContent = `${sp.name}（${sp.colorNames[settings.color]}）`;
  $('pickstats').innerHTML = abilityHtml(sp.ab);
  pickerPreviewSet(settings.species, settings.color);
  // 観戦では自分のキャラクターを使わないので薄くする
  $('picker').classList.toggle('dim', settings.control !== 'human');
}
$('species').addEventListener('click', (e) => {
  const b = e.target.closest('button'); if (!b) return;
  // 種類を変えたら、色は1つ目に戻す
  settings.species = Number(b.dataset.i); settings.color = 0; audio.init(); audio.sfx('ui'); renderPicker();
});
$('colors').addEventListener('click', (e) => {
  const b = e.target.closest('button'); if (!b) return;
  settings.color = Number(b.dataset.i); audio.sfx('ui'); renderPicker();
});

// 画面の大きさが変わったら、カメラと描く大きさを合わせる
window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  if (dynRes.pr > maxPR()) { dynRes.pr = maxPR(); renderer.setPixelRatio(dynRes.pr); } // 広げたときに細かすぎないように
  renderer.setSize(window.innerWidth, window.innerHeight);
  dynRes.cool = 2;
});

// ---- 設定の窓（ゲームの設定はすべてこの窓にまとめる）とタイトルの「いまの設定」 ----
export function syncSetSummary() {
  const txt = (el) => (el.tagName === 'SELECT' ? (el.selectedOptions[0] ? el.selectedOptions[0].textContent : '') : el.textContent); // 部品が今見せている文字
  $('setsumlist').innerHTML = SUM_ROWS.map(([k, id]) => `<dt>${k}</dt><dd>${txt($(id)).replace(/[<>&]/g, '')}</dd>`).join('');
}
// 設定の窓が開いているか
export const setOpen = () => !$('setpanel').classList.contains('hidden');
// 設定の窓を閉じて保存し、要約の表示を更新する
export function closeSettings() { $('setpanel').classList.add('hidden'); saveSettings(); syncSetSummary(); }
$('setbtn').addEventListener('click', () => { audio.sfx('ui'); syncTitleUI(); $('setpanel').classList.remove('hidden'); $('setpanel').scrollTop = 0; });
$('setclose').addEventListener('click', () => { audio.sfx('ui'); closeSettings(); });
// 窓の外側（暗いところ）を押しても閉じる
$('setpanel').addEventListener('click', (e) => { if (e.target === $('setpanel')) closeSettings(); });
