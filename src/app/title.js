// タイトル画面：設定の UI・CPU の細かい設定・生き物選びとプレビュー
import * as THREE from '../../vendor/three.module.min.js';
import { PARTS, PART_NAMES, SONGS } from '../audio.js';
import { AI_LEVELS, AI_LEVEL_NAMES, AI_PARAM_DEFS, AUTO_DEFAULT, OFF_DEFAULT, aiTipText, resolveAuto } from '../ai.js';
import { JUMP_TIME, RISE_TIME, ROLL_TIME, SINK_TIME, WALK_TIME } from '../game/constants.js';
import { settings, snap } from '../game/settings.js';
import { creatures } from '../game/board.js';
import { chainMul } from '../game/rules.js';
import { makeLabel } from '../gfx/label.js';
import { SPECIES, buildCreature } from '../creatures.js';
import { G } from './state.js';
import { speciesIcon } from './icons.js';
import { PART_ICONS } from './part-icons.js';
import { $, COUNT_STEP, applyQuality, audio, maxPR, cam, camera, dynRes, renderer, saveSettings, scene } from './core.js';
import { buildBoard } from './build.js';
import { fmtMul } from './match.js';
import { fmtTime, toast } from './hud.js';
import { nextSong, prevSong, toggleShuffle } from './music.js';
import { startGame, syncPauseVol, toTitle, togglePause } from './flow.js';
import { setCamFix } from './input.js';
import { hasSaved, loadBrain, loadDefault, resetBrain, startTraining, stopTraining, trainer } from './train.js';

// ---- タイトル画面の UI ----
const sizeIn = $('size'), densIn = $('dens'), playersIn = $('players');
export const bgmSel = $('bgmsel');
bgmSel.innerHTML = '<option value="auto">おまかせ（順番）</option><option value="shuffle">シャッフル</option>' +
  SONGS.map((s, i) => `<option value="${i}">${i + 1}. ${s.title}</option>`).join('');

const fmtSec = (t) => `${+t.toFixed(3)}秒`; // 1/8 秒きざみ（例 2.125秒）
export function syncTitleUI() {
  $('camfix').value = settings.camFix ? 'fix' : 'follow';
  sizeIn.value = settings.size; densIn.value = settings.dens; playersIn.value = settings.players;
  $('control').value = settings.control; $('timelimit').value = settings.time; $('timeval').textContent = settings.time > 0 ? fmtTime(settings.time) : 'なし'; $('quality').value = settings.quality; $('shadows').value = settings.shadows; syncAiSummary();
  bgmSel.value = settings.bgm; syncSetSong(); $('bgmvol').value = settings.bgmVol; $('sevol').value = settings.seVol;
  $('sizeval').textContent = `${settings.size} × ${settings.size}`;
  $('densval').textContent = `${settings.dens}%`;
  $('endfill').value = settings.endFill; $('endfillval').textContent = `${settings.endFill}%`;
  $('endtxt').textContent = `${settings.endFill}%`;
  $('playersval').textContent = `${settings.players}人`;
  $('fxlevel').value = settings.fxLevel;
  $('onerange').value = settings.oneRange === 'all' ? 'all' : 'link';
  $('maxstack').value = settings.maxStack; $('maxstackval').textContent = settings.maxStack === 1 ? '積めない' : `${settings.maxStack}段`;
  $('pushmax').value = settings.pushMax; $('pushmaxval').textContent = `${settings.pushMax}段`;
  $('countdown').value = settings.countdown; $('countdownval').textContent = settings.countdown ? `${settings.countdown}カウント（${+(settings.countdown * COUNT_STEP).toFixed(1)}秒）` : 'なし';
  $('climb').value = settings.climb; $('climbval').textContent = `${settings.climb}段`;
  $('jump1h').value = settings.jump1H; $('jump1hval').textContent = `${settings.jump1H}段`;
  $('throwmax').value = settings.throwMax; $('throwmaxval').textContent = `${settings.throwMax}マス`;
  $('chainrate').value = settings.chainRate; $('spawn').value = settings.spawn;
  $('chainval').textContent = settings.chainRate === 0 ? 'なし' : `+${fmtMul(settings.chainRate)}ずつ`;
  $('chainhint').textContent = `2連鎖 ×${fmtMul(chainMul(2))}・3連鎖 ×${fmtMul(chainMul(3))}・5連鎖 ×${fmtMul(chainMul(5))}`;
  $('spawnval').textContent = `${settings.spawn}%`;
  $('riseTime').value = settings.riseTime; $('riseval').textContent = fmtSec(settings.riseTime);
  $('risehint').textContent = settings.riseTime === 0 ? '一瞬で湧き上がる' : `${fmtSec(settings.riseTime)}かけて湧き上がる（初期0.875秒）`;
  $('sinkTime').value = settings.sinkTime; $('sinkval').textContent = fmtSec(settings.sinkTime);
  // 湧き上がる・消える速さの「初期値」釦：初期値のときは押せない
  for (const b of document.querySelectorAll('[data-rst]')) b.disabled = settings[b.dataset.rst] === RST_DEFAULT[b.dataset.rst];
  $('sinkhint').textContent = `${fmtSec(settings.sinkTime)}かけて沈みきる・その間は上に乗って連鎖できる（初期1秒）`;
  $('spawnhint').textContent = settings.spawn === 0 ? '新しいサイコロは出てきません' : settings.spawn < 70 ? 'のんびり' : settings.spawn <= 130 ? 'ふつう' : settings.spawn <= 200 ? 'はやい' : settings.spawn <= 400 ? 'とてもはやい' : settings.spawn <= 700 ? 'すごくはやい' : settings.spawn <= 1500 ? 'あふれる！' : 'あっという間に埋まる！';
  audio.bgmVol = settings.bgmVol / 100; audio.seVol = settings.seVol / 100;
  for (const k of PARTS) { audio.partVol[k] = (settings.partVol[k] ?? 100) / 100; const el = $('pv_' + k); if (el) { el.value = settings.partVol[k] ?? 100; $('pvv_' + k).textContent = `${settings.partVol[k] ?? 100}%`; const b = el.parentElement.querySelector('.pv1'); if (b) b.disabled = (settings.partVol[k] ?? 100) === 100; } }
  audio.applyVolume();
  renderPicker();
  if ($('setsumlist')) syncSetSummary();
}
sizeIn.addEventListener('input', () => { settings.size = Number(sizeIn.value); syncTitleUI(); });
densIn.addEventListener('input', () => {
  settings.dens = Number(densIn.value);
  // 初期量は終わる量より少なくしておく
  if (settings.endFill < settings.dens + 5) settings.endFill = Math.min(95, settings.dens + 5);
  syncTitleUI();
});
$('endfill').addEventListener('input', (e) => {
  settings.endFill = Number(e.target.value);
  if (settings.dens > settings.endFill - 5) settings.dens = Math.max(10, settings.endFill - 5);
  syncTitleUI();
});
playersIn.addEventListener('input', () => { settings.players = Number(playersIn.value); syncTitleUI(); });
$('fxlevel').addEventListener('change', (e) => { settings.fxLevel = e.target.value; saveSettings(); });
$('onerange').addEventListener('change', (e) => { settings.oneRange = e.target.value; saveSettings(); });
$('maxstack').addEventListener('input', (e) => { settings.maxStack = Number(e.target.value); syncTitleUI(); });
$('pushmax').addEventListener('input', (e) => { settings.pushMax = Number(e.target.value); syncTitleUI(); });
$('countdown').addEventListener('input', (e) => { settings.countdown = Number(e.target.value); syncTitleUI(); });
$('climb').addEventListener('input', (e) => { settings.climb = Number(e.target.value); syncTitleUI(); });
$('jump1h').addEventListener('input', (e) => { settings.jump1H = Number(e.target.value); syncTitleUI(); });
$('throwmax').addEventListener('input', (e) => { settings.throwMax = Number(e.target.value); syncTitleUI(); });
$('chainrate').addEventListener('input', (e) => { settings.chainRate = Number(e.target.value); syncTitleUI(); });
$('spawn').addEventListener('input', (e) => { settings.spawn = Number(e.target.value); syncTitleUI(); });
$('riseTime').addEventListener('input', (e) => { settings.riseTime = Number(e.target.value); syncTitleUI(); });
$('sinkTime').addEventListener('input', (e) => { settings.sinkTime = Number(e.target.value); syncTitleUI(); });
for (const [id, key, el0, d] of [['riseminus', 'riseTime', 'riseTime', -0.125], ['riseplus', 'riseTime', 'riseTime', 0.125], ['sinkminus', 'sinkTime', 'sinkTime', -0.125], ['sinkplus', 'sinkTime', 'sinkTime', 0.125],
  ['chainminus', 'chainRate', 'chainrate', -0.25], ['chainplus', 'chainRate', 'chainrate', 0.25]]) {
  $(id).addEventListener('click', () => {
    const el = $(el0); settings[key] = snap(settings[key] + d, Math.abs(d), Number(el.min), Number(el.max));
    audio.sfx('ui'); syncTitleUI();
  });
}
$('control').addEventListener('change', (e) => { settings.control = e.target.value; syncTitleUI(); });
$('ailevel').addEventListener('change', (e) => {
  const p = e.target.value;
  if (p in AI_LEVELS) settings.aiSlots = settings.aiSlots.map((o) => ({ preset: p, ...AI_LEVELS[p], auto: [...AUTO_DEFAULT], off: [...OFF_DEFAULT], species: o.species ?? -1, color: o.color ?? -1 }));
  syncAiSummary();
});

// ---- CPU の細かい設定 ----
let aiTab = 0;
const cpuCount = () => (settings.control === 'human' ? settings.players - 1 : settings.players);
function syncAiSummary() {
  const n = cpuCount();
  const used = settings.aiSlots.slice(0, Math.max(1, n)).map((s) => s.preset);
  const same = used.every((p) => p === used[0]);
  const sel = $('ailevel');
  sel.querySelector('option[value=mixed]').hidden = same;
  sel.value = same ? (used[0] === 'custom' ? 'custom' : used[0]) : 'mixed';
}
// 湧き上がる・消える速さの初期値（「初期値」釦）
const RST_DEFAULT = { riseTime: RISE_TIME, sinkTime: SINK_TIME };
document.addEventListener('click', (e) => {
  const b = e.target.closest('[data-rst]'); if (!b || b.disabled) return;
  e.preventDefault();
  settings[b.dataset.rst] = RST_DEFAULT[b.dataset.rst];
  audio.sfx('ui'); syncTitleUI(); saveSettings(); syncPauseVol();
});
// ×1.0 に戻す釦を付ける項目（速さ・跳ぶ高さの見た目の倍率）
const X1_KEYS = ['walkSpeed', 'rollSpeed', 'jumpSpeed', 'jumpArc', 'flipArc'];
function renderAiPanel() {
  const n = cpuCount();
  if (aiTab >= n) aiTab = 0;
  $('aitabs').innerHTML = n === 0 ? '<p>CPUはいません（人数を2人以上にしてください）</p>' :
    Array.from({ length: n }, (_, i) => `<button class="sp${i === aiTab ? ' on' : ''}" data-i="${i}">CPU${i + 1}<small>${settings.aiSlots[i].nn ? 'ニューラル' : AI_LEVEL_NAMES[settings.aiSlots[i].preset]}</small></button>`).join('');
  const slot = settings.aiSlots[aiTab];
  $('aipresets').innerHTML = n === 0 ? '' : Object.keys(AI_LEVELS).map((k) =>
    `<button class="sp${slot.preset === k ? ' on' : ''}" data-p="${k}">${AI_LEVEL_NAMES[k]}</button>`).join('') +
    `<span class="custom${slot.preset === 'custom' ? ' on' : ''}">カスタム</span>`;
  $('ainn').innerHTML = n === 0 ? '' : `<button type="button" class="tg nnbtn${slot.nn ? ' on' : ''}" data-nn aria-pressed="${!!slot.nn}" title="このCPUの動きを、学習したニューラルネットワークにする（強さ・性格の設定は使わない）">ニューラルネットで動く</button><button type="button" class="mini" id="trainopen">学習…</button>`;
  const auto = Array.isArray(slot.auto) ? slot.auto : [], off = Array.isArray(slot.off) ? slot.off : [];
  const eff = resolveAuto(slot, settings);
  // 各項目の「初期値」釦：初期値は「ふつう」の値（自動・無効の入り方も初期のものに）。いま初期値なら押せない
  const base = AI_LEVELS.normal;
  const isDef = (d) => slot[d.key] === base[d.key] && auto.includes(d.key) === AUTO_DEFAULT.includes(d.key) && off.includes(d.key) === OFF_DEFAULT.includes(d.key);
  const rstBtn = (d) => X1_KEYS.includes(d.key) ? '' : ` <button type="button" class="rst" data-ai0="${d.key}" title="${d.label}を初期値に戻す" ${isDef(d) ? 'disabled' : ''}>初期値</button>`;
  const offRow = (d) => `<div class="albl"><span class="ttl">${d.label} <button type="button" class="tg offb${off.includes(d.key) ? ' on' : ''}" data-offb="${d.key}" aria-pressed="${off.includes(d.key)}" title="${d.label}を無効にする・戻す">無効</button>${rstBtn(d)} <span class="val" data-v="${d.key}">${off.includes(d.key) ? '無効' : d.fmt(slot[d.key])}</span></span><input type="range" data-k="${d.key}" min="${d.min}" max="${d.max}" step="${d.step}" value="${slot[d.key]}" ${off.includes(d.key) ? 'disabled' : ''}/></div>`;
  $('aisliders').innerHTML = n === 0 ? '' : AI_PARAM_DEFS.map((d) => d.type === 'bool'
    ? `<button type="button" class="tg chkb${slot[d.key] ? ' on' : ''}" data-tg="${d.key}" aria-pressed="${!!slot[d.key]}">${d.label}</button>`
    : d.off ? offRow(d)
    : `<${d.auto ? 'div class="albl"' : 'label'}><span class="ttl">${d.label}${rstBtn(d)}${X1_KEYS.includes(d.key) ? ` <button type="button" class="x1" data-x1="${d.key}" title="${d.label}を ×1.0 に戻す" ${slot[d.key] === 1 ? 'disabled' : ''}>×1.0</button>` : ''}${d.auto ? ` <label class="auto"><input type="checkbox" data-auto="${d.key}" ${auto.includes(d.key) ? 'checked' : ''}/>自動</label>` : ''} <span class="val" data-v="${d.key}">${auto.includes(d.key) ? `自動・${d.fmt(eff[d.key])}` : d.fmt(slot[d.key])}</span></span><input type="range" data-k="${d.key}" min="${d.min}" max="${d.max}" step="${d.step}" value="${auto.includes(d.key) ? eff[d.key] : slot[d.key]}" ${auto.includes(d.key) ? 'disabled' : ''}/></${d.auto ? 'div' : 'label'}>`).join('');
  renderAiSaves(n);
  $('aicopy').hidden = n < 2;
  // キャラクター
  if (n === 0) { $('aichar').innerHTML = ''; return; }
  const sp = slot.species ?? -1, col = slot.color ?? -1;
  const spDef = sp >= 0 ? SPECIES[sp] : null;
  $('aichar').innerHTML = `
    <div class="aichead">キャラクター：<b>${spDef ? spDef.name : 'おまかせ'}${spDef ? `（${col >= 0 ? spDef.colorNames[col] : '色おまかせ'}）` : ''}</b></div>
    <div class="aisp"><button class="sp${sp < 0 ? ' on' : ''}" data-s="-1"><span class="ic q">?</span>おまかせ</button>${SPECIES.map((d, i) =>
      `<button class="sp${i === sp ? ' on' : ''}" data-s="${i}">${spIcon(i, i === sp ? col : 0)}${d.name}</button>`).join('')}</div>
    ${spDef ? `<div class="aicol"><button class="sw rnd${col < 0 ? ' on' : ''}" data-c="-1" title="おまかせ">?</button>${spDef.colors.map((cc, i) =>
      `<button class="sw${i === col ? ' on' : ''}" data-c="${i}" title="${spDef.colorNames[i]}" style="background:#${cc.toString(16).padStart(6, '0')}"></button>`).join('')}</div>` : ''}`;
  aiPreviewSet(sp, col);
}
$('aichar').addEventListener('click', (e) => {
  const b = e.target.closest('button'); if (!b) return;
  const slot = settings.aiSlots[aiTab];
  if (b.dataset.s !== undefined) { slot.species = Number(b.dataset.s); slot.color = -1; }
  if (b.dataset.c !== undefined) slot.color = Number(b.dataset.c);
  audio.sfx('ui'); renderAiPanel();
});
$('aibtn').addEventListener('click', () => { audio.init(); audio.sfx('ui'); renderAiPanel(); $('aipanel').classList.remove('hidden'); });
$('aiclose').addEventListener('click', () => { $('aipanel').classList.add('hidden'); saveSettings(); syncAiSummary(); syncSetSummary(); if (G.state === 'pause') applyAiToGame(); });
// 一時停止中に CPU設定 を開く。閉じたら、いま遊んでいる CPU にすぐ反映する
$('pauseaibtn').addEventListener('click', () => { audio.sfx('ui'); renderAiPanel(); $('aipanel').classList.remove('hidden'); });
function applyAiToGame() {
  if (G.tut || G.pz) return;
  creatures.filter((c) => c.isAI).forEach((c, k) => {
    const slot = settings.aiSlots[k]; if (!slot) return;
    const ai = resolveAuto(slot, settings);
    const sp = slot.species >= 0 ? slot.species : c.species, col = slot.color >= 0 ? slot.color : c.color;
    if (sp !== c.species || col !== c.color) {
      scene.remove(c.mesh); c.mesh = buildCreature(sp, col); scene.add(c.mesh);
      c.species = sp; c.color = col;
      if (settings.control !== 'human') { c.name = SPECIES[sp].name; scene.remove(c.label); c.label = makeLabel(c.name, c.slotColor); scene.add(c.label); }
    }
    const S = SPECIES[sp];
    Object.assign(c, { ai, aiName: AI_LEVEL_NAMES[slot.preset], rollT: ROLL_TIME * S.roll / (ai.rollSpeed || 1), walkT: WALK_TIME * S.walk / (ai.walkSpeed || 1),
      jumpT: JUMP_TIME * S.jump / (ai.jumpSpeed || 1), jumpSpd: ai.jumpSpeed || 1, jumpArc: ai.jumpArc || 1, flipArc: ai.flipArc || 1 });
    c.thinkT = Math.min(c.thinkT, 0.3);
  });
  toast('CPUの設定を反映しました');
}
$('aitabs').addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) { aiTab = Number(b.dataset.i); renderAiPanel(); } });
$('aipresets').addEventListener('click', (e) => {
  const b = e.target.closest('button'); if (!b) return;
  const old = settings.aiSlots[aiTab];
  settings.aiSlots[aiTab] = { preset: b.dataset.p, ...AI_LEVELS[b.dataset.p], auto: [...AUTO_DEFAULT], off: [...OFF_DEFAULT], species: old.species ?? -1, color: old.color ?? -1 };
  renderAiPanel();
});
// ---- 強さ・性格の設定を 8 組まで保存して呼び出す（キャラクターは保存しない） ----
const AI_SAVE_KEY = 'korokoro-aisaves', AI_SAVE_N = 8;
const loadAiSaves = () => {
  try { const a = JSON.parse(localStorage.getItem(AI_SAVE_KEY)); if (Array.isArray(a)) return Array.from({ length: AI_SAVE_N }, (_, i) => a[i] || null); } catch { /* 壊れていたら空 */ }
  return Array(AI_SAVE_N).fill(null);
};
let aiSaves = loadAiSaves(), aiSaveSel = 0, aiSaveFlash = -1;
const saveDate = (t) => { const d = new Date(t); return `${d.getMonth() + 1}/${d.getDate()} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`; };
const esc = (t) => String(t).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const saveName = (v, i) => (v && v.name) || `設定${i + 1}`;
function storeAiSaves() { try { localStorage.setItem(AI_SAVE_KEY, JSON.stringify(aiSaves)); } catch { /* 保存できない環境 */ } }
function renderAiSaves(n) {
  const el = $('aisaves');
  if (n === 0) { el.innerHTML = ''; return; }
  const sel = aiSaves[aiSaveSel];
  el.innerHTML = `<div class="ttl">設定の保存（${AI_SAVE_N}組まで）</div><div class="grid">${aiSaves.map((v, i) =>
    `<button type="button" class="sv${v ? ' has' : ''}${i === aiSaveSel ? ' on' : ''}${i === aiSaveFlash ? ' flash' : ''}" data-sel="${i}" title="${v ? `${AI_LEVEL_NAMES[v.slot.preset] || ''} ${saveDate(v.t)} に保存` : '空き'}"><span class="nm">${esc(saveName(v, i))}</span></button>`).join('')}</div>` +
    `<div class="bt"><label class="svname">名前 <input type="text" id="aisavename" maxlength="16" placeholder="${esc(saveName(null, aiSaveSel))}" value="${sel ? esc(sel.name || '') : ''}" ${sel ? '' : 'disabled title="保存すると名前を付けられます"'}/></label>` +
    `<button type="button" data-act="save" title="いまの CPU${aiTab + 1} の設定を ${aiSaveSel + 1} に保存">保存</button><button type="button" data-act="load" ${sel ? '' : 'disabled'} title="${aiSaveSel + 1} の設定を CPU${aiTab + 1} に呼び出す">呼出</button></div>`;
  aiSaveFlash = -1;
}
// 名前の変更（入力するたびに保存し、番号の釦の表示も変える）
$('aisaves').addEventListener('input', (e) => {
  if (e.target.id !== 'aisavename') return;
  const v = aiSaves[aiSaveSel]; if (!v) return;
  v.name = e.target.value.trim().slice(0, 16); storeAiSaves();
  const nm = $('aisaves').querySelector(`[data-sel="${aiSaveSel}"] .nm`); if (nm) nm.textContent = saveName(v, aiSaveSel);
});
$('aisaves').addEventListener('keydown', (e) => { if (e.target.id === 'aisavename') e.stopPropagation(); }); // 名前の入力中はゲームのキー操作にしない
$('aisaves').addEventListener('click', (e) => {
  const b = e.target.closest('button'); if (!b) return;
  const slot = settings.aiSlots[aiTab], i = aiSaveSel;
  if (b.dataset.sel !== undefined) { aiSaveSel = Number(b.dataset.sel); audio.sfx('ui'); renderAiSaves(cpuCount()); return; }
  if (b.dataset.act === 'save') {
    const { species, color, ...rest } = slot; // キャラクター以外（強さ・性格）を保存
    aiSaves[i] = { t: Date.now(), name: aiSaves[i]?.name || '', slot: JSON.parse(JSON.stringify(rest)) }; // 名前は上書きしても残す
    storeAiSaves();
    aiSaveFlash = i; audio.sfx('ui'); renderAiPanel(); toast(`CPU${aiTab + 1} の設定を「${saveName(aiSaves[i], i)}」に保存しました`);
  } else if (b.dataset.act === 'load') {
    const v = aiSaves[i]; if (!v) return;
    // 今の版の項目をもとに、保存した値で上書き（あとから増えた項目は今の値のまま）
    settings.aiSlots[aiTab] = { ...slot, ...JSON.parse(JSON.stringify(v.slot)), species: slot.species ?? -1, color: slot.color ?? -1 };
    { const ns = settings.aiSlots[aiTab], dd = AI_PARAM_DEFS.find((d) => d.key === 'delay'); if (dd && ns.delay > dd.max) ns.delay = dd.max; } // 上限を超えた古い保存値
    aiSaveFlash = i; audio.sfx('ui'); renderAiPanel(); toast(`「${saveName(v, i)}」を CPU${aiTab + 1} に呼び出しました`);
  }
});
// 釦：×1.0 に戻す（速さ・跳ぶ高さの見た目）、する・しないの項目の切り替え、「無効」の切り替え
$('aisliders').addEventListener('click', (e) => {
  const b = e.target.closest('.x1, .tg, .rst'); if (!b) return;
  e.preventDefault();
  const slot = settings.aiSlots[aiTab];
  if (b.dataset.ai0) {
    const k = b.dataset.ai0, put = (arr, on) => { const a = (Array.isArray(arr) ? arr : []).filter((x) => x !== k); if (on) a.push(k); return a; };
    slot[k] = AI_LEVELS.normal[k]; slot.auto = put(slot.auto, AUTO_DEFAULT.includes(k)); slot.off = put(slot.off, OFF_DEFAULT.includes(k));
  }
  else if (b.dataset.x1) slot[b.dataset.x1] = 1;
  else if (b.dataset.tg) slot[b.dataset.tg] = !slot[b.dataset.tg];
  else if (b.dataset.offb) {
    // 「無効」の切り替え（積みたがる度合いは自動の頻度にも効くので描き直す）
    const ok = b.dataset.offb, was = Array.isArray(slot.off) && slot.off.includes(ok);
    slot.off = (Array.isArray(slot.off) ? slot.off : []).filter((x) => x !== ok);
    if (!was) slot.off.push(ok);
  }
  slot.preset = 'custom';
  audio.sfx('ui'); renderAiPanel();
});
$('aisliders').addEventListener('input', (e) => {
  const slot = settings.aiSlots[aiTab];
  const ak = e.target.dataset.auto;
  if (ak) {
    // 「自動」の切り替え：他の自動の値にも影響するので描き直す
    const auto = (Array.isArray(slot.auto) ? slot.auto : []).filter((x) => x !== ak);
    if (e.target.checked) auto.push(ak);
    slot.auto = auto; slot.preset = 'custom'; renderAiPanel(); return;
  }
  const k = e.target.dataset.k; if (!k) return;
  slot[k] = e.target.type === 'checkbox' ? e.target.checked : Number(e.target.value);
  slot.preset = 'custom';
  const def = AI_PARAM_DEFS.find((d) => d.key === k);
  const vEl = $('aisliders').querySelector(`[data-v="${k}"]`);
  if (def.fmt && vEl) vEl.textContent = def.fmt(slot[k]);
  const x1 = $('aisliders').querySelector(`[data-x1="${k}"]`);
  if (x1) x1.disabled = slot[k] === 1;
  const r0 = $('aisliders').querySelector(`[data-ai0="${k}"]`);
  if (r0) r0.disabled = slot[k] === AI_LEVELS.normal[k] && (Array.isArray(slot.auto) ? slot.auto : []).includes(k) === AUTO_DEFAULT.includes(k) && (Array.isArray(slot.off) ? slot.off : []).includes(k) === OFF_DEFAULT.includes(k);
  // 自動の項目は他の設定に合わせて変わるので表示を更新
  if (Array.isArray(slot.auto) && slot.auto.length) {
    const eff = resolveAuto(slot, settings);
    for (const a of slot.auto) {
      const d = AI_PARAM_DEFS.find((x) => x.key === a), v = $('aisliders').querySelector(`[data-v="${a}"]`), r = $('aisliders').querySelector(`input[data-k="${a}"]`);
      if (d && v) v.textContent = `自動・${d.fmt(eff[a])}`; if (r) r.value = eff[a];
    }
  }
  $('aitabs').querySelector('.on small').textContent = AI_LEVEL_NAMES.custom;
  $('aipresets').querySelectorAll('button').forEach((b) => b.classList.remove('on'));
  $('aipresets').querySelector('.custom').classList.add('on');
});
// 100% を超えられる項目：スライダーを動かしている間、つまみの上に説明の吹き出しを出す
const aiTip = document.createElement('div'); aiTip.id = 'aitip'; aiTip.hidden = true; document.body.appendChild(aiTip);
let aiTipTimer = 0;
function showAiTip(el) {
  const def = AI_PARAM_DEFS.find((d) => d.key === el.dataset.k);
  if (!def || !def.tip || def.max <= 1 || el.disabled) return;
  clearTimeout(aiTipTimer);
  aiTip.innerHTML = aiTipText(def, Number(el.value)); aiTip.hidden = false;
  const r = el.getBoundingClientRect(), f = (Number(el.value) - def.min) / (def.max - def.min);
  const x = r.left + 8 + f * (r.width - 16), w = aiTip.offsetWidth, h = aiTip.offsetHeight;
  const left = Math.max(6, Math.min(window.innerWidth - w - 6, x - w / 2));
  const below = r.top - h - 12 < 4; // 上に入らない時は下に出す
  aiTip.style.left = `${left}px`; aiTip.style.top = `${below ? r.bottom + 12 : r.top - h - 12}px`;
  aiTip.classList.toggle('below', below);
  aiTip.style.setProperty('--ax', `${Math.max(12, Math.min(w - 12, x - left))}px`);
}
const hideAiTip = (ms = 1200) => { clearTimeout(aiTipTimer); aiTipTimer = setTimeout(() => { aiTip.hidden = true; }, ms); };
$('aisliders').addEventListener('input', (e) => { if (e.target.type === 'range') showAiTip(e.target); });
$('aisliders').addEventListener('pointerdown', (e) => { if (e.target.type === 'range') showAiTip(e.target); });
$('aisliders').addEventListener('focusin', (e) => { if (e.target.type === 'range') showAiTip(e.target); });
for (const ev of ['pointerup', 'pointercancel', 'focusout']) $('aisliders').addEventListener(ev, () => hideAiTip());
$('aisliders').addEventListener('scroll', () => hideAiTip(0), true);
$('aiclose').addEventListener('click', () => hideAiTip(0));
// 選んでいるCPUの全項目を初期値（「ふつう」）に戻す（キャラクターと色はそのまま）
$('aireset').addEventListener('click', () => {
  const o = settings.aiSlots[aiTab];
  settings.aiSlots[aiTab] = { preset: 'normal', ...AI_LEVELS.normal, auto: [...AUTO_DEFAULT], off: [...OFF_DEFAULT], species: o.species ?? -1, color: o.color ?? -1 };
  audio.sfx('ui'); renderAiPanel(); syncAiSummary();
});
$('aicopy').addEventListener('click', () => {
  const src = settings.aiSlots[aiTab];
  settings.aiSlots = settings.aiSlots.map((o) => ({ ...src, auto: [...(src.auto || [])], off: [...(src.off || [])], species: o.species ?? -1, color: o.color ?? -1 }));
  audio.sfx('ui'); renderAiPanel();
});
$('camfix').addEventListener('change', (e) => setCamFix(e.target.value === 'fix', true));
$('quality').addEventListener('change', (e) => {
  settings.quality = e.target.value; saveSettings(); applyQuality();
  if (G.state === 'title') setupTitleScene();
});
$('shadows').addEventListener('change', (e) => { settings.shadows = e.target.value; saveSettings(); applyQuality(); });
$('timelimit').addEventListener('input', (e) => { settings.time = Number(e.target.value); syncTitleUI(); });
for (const [id, d] of [['timeminus', -15], ['timeplus', 15]]) {
  $(id).addEventListener('click', () => { settings.time = Math.max(0, Math.min(Number($("timelimit").max), settings.time + d)); audio.sfx('ui'); syncTitleUI(); });
}
bgmSel.addEventListener('change', (e) => {
  settings.bgm = e.target.value; audio.init();
  if (settings.bgm !== 'auto' && settings.bgm !== 'shuffle') audio.play(Number(settings.bgm));
  syncSetSong(); saveSettings();
});
// 設定の BGM：一時停止中と同じ見た目の曲名と、前・次・シャッフルのボタン。曲名の上のホイールでも曲を切り替える。
// 前・次で選んだ曲はその曲に決まる（プルダウンも同じ曲になる）。シャッフルは押すたびにオン・オフ
export function syncSetSong() {
  const b = settings.bgm, on = b === 'shuffle', sb = $('setshufflebtn');
  const esc = (x) => x.replace(/[<>&]/g, '');
  if (b === 'auto' || on) {
    // おまかせ・シャッフルでも、いま流れている曲の名前を出す（まだ流れていなければ流れ方を出す）
    const i = audio.song, mode = on ? '🔀 シャッフル' : '🔁 おまかせ（順番）';
    $('setsong').innerHTML = i >= 0 ? `<small>${mode}　♪ ${i + 1} / ${SONGS.length}</small>${esc(SONGS[i].title)}` : `<small>${mode}</small>${on ? 'ばらばらの順に流れる' : '曲順どおりに流れる'}`;
  } else { const i = Number(b); $('setsong').innerHTML = `<small>♪ ${i + 1} / ${SONGS.length}</small>${esc(SONGS[i].title)}`; }
  sb.classList.toggle('on', on); sb.setAttribute('aria-pressed', String(on)); sb.title = `シャッフル：${on ? 'オン' : 'オフ'}`;
}
function stepSetSong(d) {
  audio.init();
  const cur = settings.bgm === 'auto' || settings.bgm === 'shuffle' ? (audio.song >= 0 ? audio.song : (d > 0 ? -1 : 0)) : Number(settings.bgm);
  const i = (((cur + d) % SONGS.length) + SONGS.length) % SONGS.length;
  settings.bgm = String(i); bgmSel.value = settings.bgm; audio.play(i);
  syncSetSong(); saveSettings();
}
$('setprevbtn').addEventListener('click', () => stepSetSong(-1));
$('setnextbtn').addEventListener('click', () => stepSetSong(1));
$('setshufflebtn').addEventListener('click', () => {
  settings.bgm = settings.bgm === 'shuffle' ? 'auto' : 'shuffle'; bgmSel.value = settings.bgm;
  audio.sfx('ui'); syncSetSong(); saveSettings();
});
let setWheelT = 0;
$('setsongwrap').addEventListener('wheel', (e) => {
  e.preventDefault();
  const now = performance.now();
  if (now - setWheelT < 250 || Math.abs(e.deltaY) < 1) return; // 1回の回転で何曲も飛ばないように
  setWheelT = now;
  stepSetSong(e.deltaY > 0 ? 1 : -1);
}, { passive: false });
$('bgmvol').addEventListener('input', (e) => { settings.bgmVol = Number(e.target.value); syncTitleUI(); });
// BGMの声部ごとの音量（0〜200%）
$('partvols').innerHTML = PARTS.map((k) => `<span class="row2 pv"><i class="pic" aria-hidden="true">${PART_ICONS[k]}</i><span class="pvn">${PART_NAMES[k]}</span><input id="pv_${k}" type="range" min="0" max="200" step="5" value="100" aria-label="${PART_NAMES[k]}の音量" style="flex:1" /><b id="pvv_${k}">100%</b><button type="button" class="pv1" data-k="${k}" title="${PART_NAMES[k]}を 100%（そのまま）に戻す" aria-label="${PART_NAMES[k]}を 100% に戻す">↺</button></span>`).join('');
// 声部ごと・すべてを 100%（そのまま）に戻す
$('partvols').addEventListener('click', (e) => { const b = e.target.closest('.pv1'); if (!b) return; settings.partVol[b.dataset.k] = 100; audio.sfx('ui'); syncTitleUI(); saveSettings(); });
$('partresetall').addEventListener('click', () => { for (const k of PARTS) settings.partVol[k] = 100; audio.sfx('ui'); syncTitleUI(); saveSettings(); });
$('partvols').addEventListener('input', (e) => { const k = e.target.id.replace('pv_', ''); if (!PARTS.includes(k)) return; settings.partVol[k] = Number(e.target.value); syncTitleUI(); });
$('partvols').addEventListener('change', () => saveSettings());
$('sevol').addEventListener('input', (e) => { settings.seVol = Number(e.target.value); syncTitleUI(); audio.sfx('ui'); });
$('startbtn').addEventListener('click', startGame);
$('retrybtn').addEventListener('click', startGame);
$('titlebtn').addEventListener('click', toTitle);
$('resumebtn').addEventListener('click', togglePause);
$('quitbtn').addEventListener('click', toTitle);
$('nextsongbtn').addEventListener('click', nextSong);
$('shufflebtn').addEventListener('click', toggleShuffle);
$('prevsongbtn').addEventListener('click', prevSong);
// 曲名の上でホイールを回すと曲を切り替える（下へ = 次の曲・上へ = 前の曲）
let songWheelT = 0;
$('pausesong').addEventListener('wheel', (e) => {
  e.preventDefault();
  const now = performance.now();
  if (now - songWheelT < 250 || Math.abs(e.deltaY) < 1) return; // 1回の回転で何曲も飛ばないように
  songWheelT = now;
  if (e.deltaY > 0) nextSong(); else prevSong();
}, { passive: false });

// ---- 生き物選び（プレビュー付き） ----
const pvCanvas = $('preview');
export const pvRenderer = new THREE.WebGLRenderer({ canvas: pvCanvas, antialias: true, alpha: true });
pvRenderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
pvRenderer.setSize(160, 160, false);
pvRenderer.outputColorSpace = THREE.SRGBColorSpace;
export const pvScene = new THREE.Scene();
pvScene.add(new THREE.HemisphereLight(0xffffff, 0x8899aa, 1.8));
const pvLight = new THREE.DirectionalLight(0xffffff, 1.6); pvLight.position.set(2, 3, 3); pvScene.add(pvLight);
export const pvCam = new THREE.PerspectiveCamera(30, 1, 0.1, 20);
pvCam.position.set(0, 1.0, 2.6); pvCam.lookAt(0, 0.42, 0);
export let pvMesh = null;
const pvPedestal = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.6, 0.08, 40), new THREE.MeshStandardMaterial({ color: 0xffe9a8 }));
pvPedestal.position.y = -0.04; pvScene.add(pvPedestal);

// 選んでいる生き物は選んだ色で、ほかは1番目の色で
const spIcon = (i, c = 0) => { const u = speciesIcon(i, Math.max(0, c)); return u ? `<img class="ic" src="${u}" alt=""/>` : ''; };

// CPU 設定画面のプレビュー
export const aiPvRenderer = new THREE.WebGLRenderer({ canvas: $('aipreview'), antialias: true, alpha: true });
aiPvRenderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
aiPvRenderer.setSize(120, 120, false);
aiPvRenderer.outputColorSpace = THREE.SRGBColorSpace;
export const aiPvScene = new THREE.Scene();
aiPvScene.add(new THREE.HemisphereLight(0xffffff, 0x8899aa, 1.8));
const aiPvLight = new THREE.DirectionalLight(0xffffff, 1.6); aiPvLight.position.set(2, 3, 3); aiPvScene.add(aiPvLight);
export let aiPvMesh = null, aiPvQ = null;
function aiPreviewSet(sp, col) {
  if (aiPvMesh) aiPvScene.remove(aiPvMesh);
  if (aiPvQ) aiPvScene.remove(aiPvQ);
  aiPvMesh = aiPvQ = null;
  if (sp >= 0) {
    aiPvMesh = buildCreature(sp, col >= 0 ? col : 0);
    aiPvMesh.scale.setScalar(1);
    aiPvScene.add(aiPvMesh);
  } else {
    const c = document.createElement('canvas'); c.width = c.height = 128;
    const g = c.getContext('2d'); g.fillStyle = '#ffe27a'; g.font = 'bold 100px "MofuMaru", sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('?', 64, 70);
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
    aiPvQ = new THREE.Sprite(new THREE.SpriteMaterial({ map: t })); aiPvQ.position.y = 0.45; aiPvQ.scale.setScalar(0.8);
    aiPvScene.add(aiPvQ);
  }
}

function renderPicker() {
  $('species').innerHTML = SPECIES.map((s, i) => `<button class="sp${i === settings.species ? ' on' : ''}" data-i="${i}">${spIcon(i, i === settings.species ? settings.color : 0)}${s.name}</button>`).join('');
  const sp = SPECIES[settings.species];
  $('colors').innerHTML = sp.colors.map((c, i) =>
    `<button class="sw${i === settings.color ? ' on' : ''}" data-i="${i}" title="${sp.colorNames[i]}" style="background:#${c.toString(16).padStart(6, '0')}"></button>`).join('');
  $('pickname').textContent = `${sp.name}（${sp.colorNames[settings.color]}）`;
  // 能力値（10段階）：10マスのバーと数字で
  const bar = (n) => `<i class="ab">${'<b></b>'.repeat(n)}${'<u></u>'.repeat(10 - n)}</i><em>${n}</em>`;
  $('pickstats').innerHTML = ['ころがし', 'あるき', 'ジャンプ'].map((t, k) => `<span>${t}</span>${bar(sp.ab[k])}`).join('');
  if (pvMesh) pvScene.remove(pvMesh);
  pvMesh = buildCreature(settings.species, settings.color);
  pvMesh.scale.setScalar(1);
  pvScene.add(pvMesh);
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
const setOpen = () => !$('setpanel').classList.contains('hidden');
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

// ---- ニューラルCPU ----
$('ainn').addEventListener('click', (e) => {
  if (e.target.closest('[data-nn]')) {
    const slot = settings.aiSlots[aiTab]; slot.nn = !slot.nn;
    audio.sfx('ui'); loadBrain(); renderAiPanel(); return;
  }
  if (e.target.closest('#trainopen')) { audio.sfx('ui'); renderTrain(); $('trainpanel').classList.remove('hidden'); loadBrain().then(renderTrain); }
});
const fmtN = (v) => Math.round(v).toLocaleString();
function drawChart() {
  const cv = $('trainchart'), g = cv.getContext('2d'), W = cv.width, H = cv.height;
  g.clearRect(0, 0, W, H);
  g.fillStyle = '#f4f7fc'; g.fillRect(0, 0, W, H);
  const line = (vals, col) => {
    if (vals.length < 2) return;
    const mx = Math.max(...vals, 1), n = vals.length;
    g.strokeStyle = col; g.lineWidth = 2; g.beginPath();
    vals.forEach((v, i) => { const x = 8 + (W - 16) * i / (n - 1), y = H - 8 - (H - 16) * v / mx; i ? g.lineTo(x, y) : g.moveTo(x, y); });
    g.stroke();
  };
  const sm = (a, k = 8) => a.map((_, i) => { const s = a.slice(Math.max(0, i - k + 1), i + 1); return s.reduce((x, y) => x + y, 0) / s.length; });
  line(sm(trainer.hist), '#ff8a00');                       // 自己対戦の平均得点
  line(trainer.evals.map((e) => e.nn), '#2a7de1');         // ふつうのCPUと対戦した時のニューラルCPUの得点
}
function renderTrain() {
  const ev = trainer.evals.slice(-3), last = ev.length ? ev.reduce((a, b) => a + b.nn, 0) / ev.length : null, cpu = ev.length ? ev.reduce((a, b) => a + b.cpu, 0) / ev.length : null;
  $('trainstat').innerHTML = `<div>${trainer.status || (trainer.running ? '' : '待機中')}</div>` +
    `<div>段階：<b>${trainer.phase === 'imitate' ? 'まね（ふつうのCPU）' : '自己対戦'}</b>　試合数：<b>${fmtN(trainer.games)}</b>　更新：<b>${fmtN(trainer.updates)}</b></div>` +
    (last == null ? '' : `<div>「ふつう」のCPUと対戦した平均得点：ニューラル <b>${fmtN(last)}</b> ／ 相手 <b>${fmtN(cpu)}</b></div>`);
  $('trainlegend').innerHTML = '<span style="color:#ff8a00">━</span> 自己対戦の平均得点　<span style="color:#2a7de1">━</span> 「ふつう」のCPUと対戦した時のニューラルの得点';
  $('trainstart').textContent = trainer.running ? '止める' : '学習を始める';
  for (const id of ['trainreset', 'traindefault', 'trainclose']) $(id).disabled = trainer.running;
  drawChart();
}
trainer.onChange = renderTrain;
$('trainstart').addEventListener('click', async () => {
  if (trainer.running) { stopTraining(); renderTrain(); return; }
  if (G.state !== 'title') return;
  audio.sfx('ui'); await startTraining(); renderTrain();
});
$('trainreset').addEventListener('click', () => { if (confirm('学習した内容を消して、最初からやり直します。よろしいですか？')) { resetBrain(); renderTrain(); } });
$('traindefault').addEventListener('click', async () => { await loadDefault(); renderTrain(); });
$('trainclose').addEventListener('click', () => { $('trainpanel').classList.add('hidden'); });
