// CPU の細かい設定の窓：キャラクター・強さ・性格のつまみ（保存枠は ai-saves.js、説明の吹き出しは ai-tip.js、設定の作り方は ai-slot.js）
import { AI_LEVELS, AI_LEVEL_NAMES, AI_PARAM_DEFS, nnFields, resolveAuto } from '../ai.js';
import { JUMP_TIME, RISE_TIME, ROLL_TIME, SINK_TIME, WALK_TIME } from '../game/constants.js';
import { settings } from '../game/settings.js';
import { creatures } from '../game/board.js';
import { makeLabel } from '../gfx/label.js';
import { SPECIES, buildCreature } from '../creatures.js';
import { G } from './state.js';
import { aiPreviewSet, spIcon } from './preview.js';
import { $, audio, saveSettings, scene } from './core.js';
import { toast } from './messages.js';
import { renderAiSaves, initAiSaves } from './ai-saves.js';
import { copySlot, isDefault, listOf, presetSlot, setDefault, setListed } from './ai-slot.js';
import './ai-tip.js';
import { syncPauseVol } from './pause-panel.js';
import { initTrainUi, nnWeightsHtml } from './train-ui.js';
import { trainer, setOpp } from './weights.js';
import { syncTitleUI, syncSetSummary } from './title.js';

// ---- CPU の細かい設定 ----
let aiTab = 0;
let aiMin = 0; // 学習の窓から開いたとき、選んだ CPU の番号までは必ず出す
// いま選んでいる CPU の設定
const curSlot = () => settings.aiSlots[aiTab];
// CPU の数（人が遊ぶなら人数−1）。学習の窓から開いた時は、選んだ CPU の番号までは必ず出す
const cpuCount = () => Math.max(aiMin, settings.control === 'human' ? settings.players - 1 : settings.players);
// CPU 設定の要約（タイトル画面の釦の文字）を更新する
export function syncAiSummary() {
  const n = cpuCount();
  const used = settings.aiSlots.slice(0, Math.max(1, n)).map((s) => s.preset);
  const same = used.every((p) => p === used[0]);
  const sel = $('ailevel');
  sel.querySelector('option[value=mixed]').hidden = same;
  sel.value = same ? (used[0] === 'custom' ? 'custom' : used[0]) : 'mixed';
}
// 湧き上がる・消える速さの初期値（「初期値」釦）
export const RST_DEFAULT = { riseTime: RISE_TIME, sinkTime: SINK_TIME };
document.addEventListener('click', (e) => {
  const b = e.target.closest('[data-rst]'); if (!b || b.disabled) return;
  e.preventDefault();
  settings[b.dataset.rst] = RST_DEFAULT[b.dataset.rst];
  audio.sfx('ui'); syncTitleUI(); saveSettings(); syncPauseVol();
});
// ×1.0 に戻す釦を付ける項目（速さ・跳ぶ高さの見た目の倍率）
const X1_KEYS = ['walkSpeed', 'rollSpeed', 'jumpSpeed', 'jumpArc', 'flipArc'];
// ---- 項目 1 つぶんの行 ----
const resetBtn = (slot, d) => (X1_KEYS.includes(d.key) ? '' : `<button type="button" class="rst" data-ai0="${d.key}" title="${d.label}を初期値に戻す" ${isDefault(slot, d.key) ? 'disabled' : ''}>初期値</button>`);
const titleHtml = (d, val) => `<span class="ttl">${d.label} <span class="val" data-v="${d.key}">${val}</span></span>`;
const rangeHtml = (d, v, disabled) => `<input type="range" data-k="${d.key}" min="${d.min}" max="${d.max}" step="${d.step}" value="${v}" ${disabled ? 'disabled' : ''}/>`;
// する・しないの項目
const boolRow = (slot, d) => `<button type="button" class="tg chkb${slot[d.key] ? ' on' : ''}" data-tg="${d.key}" aria-pressed="${!!slot[d.key]}">${d.label}</button>`;
// 「無効」にできる項目
function offRow(slot, d) {
  const off = listOf(slot.off).includes(d.key);
  return `<div class="albl">${titleHtml(d, off ? '無効' : d.fmt(slot[d.key]))}${rangeHtml(d, slot[d.key], off)}<span class="abtns"><button type="button" class="tg offb${off ? ' on' : ''}" data-offb="${d.key}" aria-pressed="${off}" title="${d.label}を無効にする・戻す">無効</button> ${resetBtn(slot, d)}</span></div>`;
}
// ふつうの項目（eff：「自動」の値も計算した設定）
function rangeRow(slot, d, eff) {
  const auto = listOf(slot.auto).includes(d.key), v = auto ? eff[d.key] : slot[d.key];
  const x1 = X1_KEYS.includes(d.key) ? `<button type="button" class="x1" data-x1="${d.key}" title="${d.label}を ×1.0 に戻す" ${slot[d.key] === 1 ? 'disabled' : ''}>×1.0</button>` : '';
  return `<label>${titleHtml(d, `${auto ? '自動・' : ''}${d.fmt(v)}`)}${rangeHtml(d, v, auto)}<span class="abtns">${resetBtn(slot, d)}${x1}</span></label>`;
}
// キャラクターと色を選ぶ所
function charHtml(sp, col) {
  const def = SPECIES[sp];
  const name = def ? `${def.name}（${col >= 0 ? def.colorNames[col] : '色おまかせ'}）` : 'おまかせ';
  const kinds = SPECIES.map((d, i) => `<button class="sp${i === sp ? ' on' : ''}" data-s="${i}">${spIcon(i, i === sp ? col : 0)}${d.name}</button>`).join('');
  const colors = def && def.colors.map((c, i) => `<button class="sw${i === col ? ' on' : ''}" data-c="${i}" title="${def.colorNames[i]}" style="background:#${c.toString(16).padStart(6, '0')}"></button>`).join('');
  return `
    <div class="aichead">キャラクター：<b>${name}</b></div>
    <div class="aisp"><button class="sp${sp < 0 ? ' on' : ''}" data-s="-1"><span class="ic q">?</span>おまかせ</button>${kinds}</div>
    ${def ? `<div class="aicol"><button class="sw rnd${col < 0 ? ' on' : ''}" data-c="-1" title="おまかせ">?</button>${colors}</div>` : ''}`;
}
// CPU 設定の窓を作る：CPU ごとのタブ、強さ・性格のつまみ、キャラクター・色、ニューラルの重み
function renderAiPanel() {
  const n = cpuCount();
  if (aiTab >= n) aiTab = 0;
  $('aicopy').hidden = n < 2;
  renderAiSaves(n);
  if (n === 0) {
    $('aitabs').innerHTML = '<p>CPUはいません（人数を2人以上にしてください）</p>';
    for (const id of ['aipresets', 'ainn', 'aisliders', 'aichar']) $(id).innerHTML = '';
    return;
  }
  const slot = curSlot(), eff = resolveAuto(slot, settings);
  $('aitabs').innerHTML = Array.from({ length: n }, (_, i) => `<button class="sp${i === aiTab ? ' on' : ''}" data-i="${i}">CPU${i + 1}<small>${settings.aiSlots[i].nn ? 'ニューラル' : AI_LEVEL_NAMES[settings.aiSlots[i].preset]}</small></button>`).join('');
  $('aipresets').innerHTML = Object.keys(AI_LEVELS).map((k) => `<button class="sp${slot.preset === k ? ' on' : ''}" data-p="${k}">${AI_LEVEL_NAMES[k]}</button>`).join('') +
    `<span class="custom${slot.preset === 'custom' ? ' on' : ''}">カスタム</span>`;
  $('ainn').innerHTML = `<button type="button" class="tg nnbtn${slot.nn ? ' on' : ''}" data-nn aria-pressed="${!!slot.nn}" title="このCPUの動きを、学習したニューラルネットワークにする（性格の設定は、下の「併用」がオンの時だけ使う。考える時間と動く速さはいつも使う）">ニューラルネットで動く</button>${nnWeightsHtml(slot)}`;
  $('aisliders').innerHTML = AI_PARAM_DEFS.map((d) => (d.type === 'bool' ? boolRow(slot, d) : d.off ? offRow(slot, d) : rangeRow(slot, d, eff))).join('');
  const sp = slot.species ?? -1, col = slot.color ?? -1;
  $('aichar').innerHTML = charHtml(sp, col);
  aiPreviewSet(sp, col);
}
$('aichar').addEventListener('click', (e) => {
  const b = e.target.closest('button'); if (!b) return;
  const slot = curSlot();
  if (b.dataset.s !== undefined) { slot.species = Number(b.dataset.s); slot.color = -1; }
  if (b.dataset.c !== undefined) slot.color = Number(b.dataset.c);
  audio.sfx('ui'); renderAiPanel();
});
// 窓を開く。min：この番号の CPU までは必ず出す
function openAiPanel(min = 0) { aiMin = min; audio.sfx('ui'); renderAiPanel(); $('aipanel').classList.remove('hidden'); }
$('aibtn').addEventListener('click', () => { audio.init(); openAiPanel(); });
$('pauseaibtn').addEventListener('click', () => openAiPanel()); // 一時停止中。閉じたら、いま遊んでいる CPU にすぐ反映する
// 学習の窓の「細かく設定」：相手を「カスタム」にして、そのCPUの設定を開く（まだ「カスタム」でなければ CPU1）（閉じたら学習の窓の表示も新しくする）
$('trainaibtn').addEventListener('click', () => {
  if (trainer.opp.level !== 'custom') setOpp({ level: 'custom', slot: 0 }); // 細かく設定したCPUを相手にする
  aiTab = trainer.opp.slot; openAiPanel(aiTab + 1);
});
$('aiclose').addEventListener('click', () => {
  if (trainer.onChange) trainer.onChange();
  $('aipanel').classList.add('hidden');
  saveSettings(); syncAiSummary(); syncSetSummary();
  if (G.state === 'pause') applyAiToGame();
});
// いま遊んでいる CPU に、設定の変更をすぐ反映する（チュートリアル・お題では反映しない）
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
  const old = curSlot();
  settings.aiSlots[aiTab] = { ...presetSlot(b.dataset.p, old), ...nnFields(old) };
  renderAiPanel();
});
// 釦：×1.0 に戻す（速さ・跳ぶ高さの見た目）、する・しないの項目の切り替え、「無効」の切り替え
$('aisliders').addEventListener('click', (e) => {
  const b = e.target.closest('.x1, .tg, .rst'); if (!b) return;
  e.preventDefault();
  const slot = curSlot();
  const { ai0, x1, tg, offb } = b.dataset;
  if (ai0) setDefault(slot, ai0);
  else if (x1) slot[x1] = 1;
  else if (tg) slot[tg] = !slot[tg];
  else if (offb) setListed(slot, 'off', offb, !listOf(slot.off).includes(offb));
  slot.preset = 'custom';
  audio.sfx('ui'); renderAiPanel();
});
$('aisliders').addEventListener('input', (e) => {
  const slot = curSlot();
  const k = e.target.dataset.k; if (!k) return;
  slot[k] = Number(e.target.value);
  slot.preset = 'custom';
  const part = (sel) => $('aisliders').querySelector(sel), defOf = (key) => AI_PARAM_DEFS.find((d) => d.key === key);
  part(`[data-v="${k}"]`).textContent = defOf(k).fmt(slot[k]);
  const x1 = part(`[data-x1="${k}"]`), r0 = part(`[data-ai0="${k}"]`);
  if (x1) x1.disabled = slot[k] === 1;
  if (r0) r0.disabled = isDefault(slot, k);
  // 自動の項目は他の設定に合わせて変わるので表示を更新
  const eff = resolveAuto(slot, settings);
  for (const key of listOf(slot.auto)) {
    const v = part(`[data-v="${key}"]`), r = part(`input[data-k="${key}"]`);
    if (v) v.textContent = `自動・${defOf(key).fmt(eff[key])}`; if (r) r.value = eff[key];
  }
  $('aitabs').querySelector('.on small').textContent = AI_LEVEL_NAMES.custom;
  $('aipresets').querySelectorAll('button').forEach((b) => b.classList.remove('on'));
  $('aipresets').querySelector('.custom').classList.add('on');
});
// 選んでいるCPUの全項目を初期値（「ふつう」）に戻す（キャラクターと色はそのまま）
$('aireset').addEventListener('click', () => {
  settings.aiSlots[aiTab] = presetSlot('normal', curSlot());
  audio.sfx('ui'); renderAiPanel(); syncAiSummary();
});
$('aicopy').addEventListener('click', () => {
  const src = curSlot();
  settings.aiSlots = settings.aiSlots.map((o) => copySlot(src, o));
  audio.sfx('ui'); renderAiPanel();
});

// ニューラルネットCPUの切り替えと学習窓（train-ui.js）
initTrainUi({ slot: curSlot, render: renderAiPanel });
// 保存枠（ai-saves.js）
initAiSaves({ tab: () => aiTab, slot: curSlot, setSlot: (s) => { settings.aiSlots[aiTab] = s; }, count: cpuCount, render: renderAiPanel });
