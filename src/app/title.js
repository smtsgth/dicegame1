// タイトル画面：設定の UI・設定の窓・生き物選び（CPU の細かい設定は ai-panel.js、3D プレビューは preview.js）
import { PARTS, PART_NAMES } from '../audio.js';
import { AI_LEVELS, nnFields } from '../ai.js';
import { settings, snap } from '../game/settings.js';
import { creatures } from '../game/board.js';
import { chainMul } from '../game/rules.js';
import { SPECIES } from '../creatures.js';
import { G } from './state.js';
import { speciesIcon } from './icons.js';
import { pickerPreviewSet, spIcon } from './preview.js';
import { $, COUNT_STEP, applyQuality, audio, maxPR, cam, camera, dynRes, renderer, saveSettings } from './core.js';
import { buildBoard } from './build.js';
import { fmtMul } from './match.js';
import { fmtTime } from './hud.js';
import { nextSong, prevSong, toggleShuffle } from './music.js';
import { startGame, toTitle, togglePause } from './flow.js';
import { setCamFix } from './camera.js';
import { RST_DEFAULT, syncAiSummary } from './ai-panel.js';
import { presetSlot } from './ai-slot.js';
import { bindParts, partPic, partReset, partSlider, syncParts } from './part-volume.js';
import { onSongWheel, syncSetSong } from './set-song.js';

// ---- タイトル画面の UI ----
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
// 湧く速さの感じ：[この % 未満, 言葉]
const SPAWN_WORDS = [[70, 'のんびり'], [131, 'ふつう'], [201, 'はやい'], [401, 'とてもはやい'], [701, 'すごくはやい'], [1501, 'あふれる！'], [Infinity, 'あっという間に埋まる！']];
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
for (const [pre, key, slider, d] of [['rise', 'riseTime', 'riseTime', 0.125], ['sink', 'sinkTime', 'sinkTime', 0.125], ['chain', 'chainRate', 'chainrate', 0.25], ['time', 'time', 'timelimit', 15]]) {
  const step = (v) => {
    const el = $(slider); settings[key] = snap(settings[key] + v, d, Number(el.min), Number(el.max));
    audio.sfx('ui'); syncTitleUI();
  };
  $(pre + 'minus').addEventListener('click', () => step(-d)); $(pre + 'plus').addEventListener('click', () => step(d));
}
for (const [id, key] of [['fxlevel', 'fxLevel'], ['onerange', 'oneRange']]) $(id).addEventListener('change', (e) => { settings[key] = e.target.value; saveSettings(); });
$('control').addEventListener('change', (e) => { settings.control = e.target.value; syncTitleUI(); });
$('ailevel').addEventListener('change', (e) => {
  const p = e.target.value;
  if (p in AI_LEVELS) settings.aiSlots = settings.aiSlots.map((o) => ({ ...presetSlot(p, o), ...nnFields(o) }));
  syncAiSummary();
});

$('camfix').addEventListener('change', (e) => setCamFix(e.target.value === 'fix', true));
$('quality').addEventListener('change', (e) => {
  settings.quality = e.target.value; saveSettings(); applyQuality();
  if (G.state === 'title') setupTitleScene();
});
$('shadows').addEventListener('change', (e) => { settings.shadows = e.target.value; saveSettings(); applyQuality(); });
// BGMの声部ごとの音量（0〜200%）
$('partvols').innerHTML = PARTS.map((k) => `<span class="row2 pv">${partPic(k)}<span class="pvn">${PART_NAMES[k]}</span>${partSlider('pv', k, ` aria-label="${PART_NAMES[k]}の音量" style="flex:1"`)}<b id="pvv_${k}">100%</b>${partReset(k)}</span>`).join('');
bindParts('partvols', 'pv', 'partresetall', syncTitleUI);
$('partvols').addEventListener('change', () => saveSettings());
for (const [id, fn] of [['startbtn', startGame], ['retrybtn', startGame], ['titlebtn', toTitle], ['resumebtn', togglePause], ['quitbtn', toTitle], ['nextsongbtn', nextSong], ['prevsongbtn', prevSong], ['shufflebtn', toggleShuffle]]) $(id).addEventListener('click', fn);
onSongWheel('pausesong', (d) => (d > 0 ? nextSong() : prevSong()));

// ---- 生き物選び（プレビューは preview.js） ----
function renderPicker() {
  $('species').innerHTML = SPECIES.map((s, i) => `<button class="sp${i === settings.species ? ' on' : ''}" data-i="${i}">${spIcon(i, i === settings.species ? settings.color : 0)}${s.name}</button>`).join('');
  const sp = SPECIES[settings.species];
  $('colors').innerHTML = sp.colors.map((c, i) =>
    `<button class="sw${i === settings.color ? ' on' : ''}" data-i="${i}" title="${sp.colorNames[i]}" style="background:#${c.toString(16).padStart(6, '0')}"></button>`).join('');
  $('pickname').textContent = `${sp.name}（${sp.colorNames[settings.color]}）`;
  // 能力値（10段階）：10マスのバーと数字で
  const bar = (n) => `<i class="ab">${'<b></b>'.repeat(n)}${'<u></u>'.repeat(10 - n)}</i><em>${n}</em>`;
  $('pickstats').innerHTML = ['ころがし', 'あるき', 'ジャンプ'].map((t, k) => `<span>${t}</span>${bar(sp.ab[k])}`).join('');
  pickerPreviewSet(settings.species, settings.color);
  $('picker').classList.toggle('dim', settings.control !== 'human');
}
$('species').addEventListener('click', (e) => {
  const b = e.target.closest('button'); if (!b) return;
  settings.species = Number(b.dataset.i); settings.color = 0; audio.init(); audio.sfx('ui'); renderPicker();
});
$('colors').addEventListener('click', (e) => {
  const b = e.target.closest('button'); if (!b) return;
  settings.color = Number(b.dataset.i); audio.sfx('ui'); renderPicker();
});

window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  if (dynRes.pr > maxPR()) { dynRes.pr = maxPR(); renderer.setPixelRatio(dynRes.pr); } // 広げたときに細かすぎないように
  renderer.setSize(window.innerWidth, window.innerHeight);
  dynRes.cool = 2;
});

// タイトル背景：全種類の生き物が並ぶデモ盤面
export function setupTitleScene() {
  const demo = SPECIES.map((s, i) => ({ name: s.name, isAI: true, species: i, color: Math.floor(Math.random() * 5) })).slice(0, 6);
  buildBoard(24, 0.35, demo);
  G.human = null;
  for (const c of creatures) c.label.visible = false;
  cam.target.set(0, 0, 0); cam.dist = 22;
}

// ---- 設定の窓（ゲームの設定はすべてこの窓にまとめる）とタイトルの「いまの設定」 ----
export function syncSetSummary() {
  const SUM_ROWS = [['フィールド', 'sizeval'], ['人数', 'playersval'], ['操作', 'control'], ['CPU', 'ailevel'], ['制限時間', 'timeval'], ['サイコロの湧く速さ', 'spawnval'], ['連鎖倍率', 'chainval'], ['BGM', 'bgmsel']];
  const txt = (el) => (el.tagName === 'SELECT' ? (el.selectedOptions[0] ? el.selectedOptions[0].textContent : '') : el.textContent);
  $('setsumlist').innerHTML = SUM_ROWS.map(([k, id]) => `<dt>${k}</dt><dd>${txt($(id)).replace(/[<>&]/g, '')}</dd>`).join('');
}
// 設定の窓が開いているか
const setOpen = () => !$('setpanel').classList.contains('hidden');
// 設定の窓を閉じて保存し、要約の表示を更新する
function closeSettings() { $('setpanel').classList.add('hidden'); saveSettings(); syncSetSummary(); }
$('setbtn').addEventListener('click', () => { audio.sfx('ui'); syncTitleUI(); $('setpanel').classList.remove('hidden'); $('setpanel').scrollTop = 0; });
$('setclose').addEventListener('click', () => { audio.sfx('ui'); closeSettings(); });
// 窓の外側（暗いところ）を押しても閉じる
$('setpanel').addEventListener('click', (e) => { if (e.target === $('setpanel')) closeSettings(); });
// 音の提供元の小窓（タイトルの ♪ アイコン）
const creditOpen = () => !$('creditpanel').classList.contains('hidden');
$('creditbtn').addEventListener('click', () => { audio.sfx('ui'); $('creditpanel').classList.remove('hidden'); });
$('creditclose').addEventListener('click', () => { audio.sfx('ui'); $('creditpanel').classList.add('hidden'); });
$('creditpanel').addEventListener('click', (e) => { if (e.target === $('creditpanel')) $('creditpanel').classList.add('hidden'); });
window.addEventListener('keydown', (e) => {
  if (G.state === 'title' && e.code === 'Escape' && creditOpen()) { e.preventDefault(); $('creditpanel').classList.add('hidden'); return; }
  if (G.state === 'title' && e.code === 'Escape' && setOpen() && $('aipanel').classList.contains('hidden')) { e.preventDefault(); closeSettings(); }
});

// タイトルの題名の左右に、生き物を並べて飾る（アイコンは描けた順に出す）
function fillTitleChars() {
  const pick = [[0, 0], [1, 1], [2, 0], [3, 2], [4, 1], [0, 3]];
  const html = (a) => a.map(([i, c], k) => { const u = speciesIcon(i % SPECIES.length, c); return u ? `<img src="${u}" alt="" style="animation-delay:${(k * 0.35).toFixed(2)}s"/>` : ''; }).join('');
  $('ttll').innerHTML = html(pick.slice(0, 3)); $('ttlr').innerHTML = html(pick.slice(3));
}
try { fillTitleChars(); } catch (e) { /* 描けなくても題名は出る */ }
