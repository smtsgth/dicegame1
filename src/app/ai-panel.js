// CPU の細かい設定の窓：キャラクター・強さ・性格のつまみ（保存枠は ai-saves.js、説明の吹き出しは ai-tip.js、設定の作り方は ai-slot.js）
import { AI_LEVELS, AI_LEVEL_NAMES, AI_PARAM_DEFS, nnFields, resolveAuto } from '../ai.js';
import { settings } from '../game/settings.js';
import { SPECIES, buildCreature } from '../creatures.js';
import { G } from './state.js';
import { rep } from './replay.js';
import { aiPreviewSet, spIcon } from './preview.js';
import { $, audio, scene } from './core.js';
import { initAiSaves, renderAiSaves } from './ai-saves.js';
import { copySlot, isDefault, listOf, presetSlot, setDefault, setListed } from './ai-slot.js';
import './ai-tip.js';
import { abilityHtml, btnHtml, esc, swatchHtml } from './html.js';
import { cpuCount, setMinCpu } from './ai-summary.js';
import { nnSlotHtml } from './nn-slot-ui.js';
import { initTrainUi } from './train-ui.js';
import { setOpp } from './opponent.js';
import { trainer } from './train-state.js';
import { change } from './options.js';
import { creatures } from '../game/board.js';
import { dropLabel, makeLabel } from '../gfx/label.js';
import { toast } from './messages.js';
import { speedsOf } from './setup.js';

// ---- 部品の HTML：強さ・性格の項目 1 つぶんの行と、キャラクターを選ぶ所 ----
// ×1.0 に戻す釦を付ける項目（速さ・跳ぶ高さの見た目の倍率）
const X1_KEYS = ['walkSpeed', 'rollSpeed', 'jumpSpeed', 'jumpArc', 'flipArc'];
// ---- 項目 1 つぶんの行 ----
const resetBtn = (slot, d) => (X1_KEYS.includes(d.key) ? '' : btnHtml('初期値', { cls: 'rst', data: { ai0: d.key }, title: `${d.label}を初期値に戻す`, disabled: isDefault(slot, d.key) }));
const titleHtml = (d, val) => `<span class="ttl">${d.label} <span class="val" data-v="${d.key}">${esc(val)}</span></span>`; // 項目の名前と今の値
const rangeHtml = (d, v, disabled) => `<input type="range" data-k="${d.key}" min="${d.min}" max="${d.max}" step="${d.step}" value="${esc(v)}" ${disabled ? 'disabled' : ''}/>`; // つまみ
// する・しないの項目
const boolRow = (slot, d) => btnHtml(d.label, { cls: 'tg chkb', on: slot[d.key], data: { tg: d.key }, pressed: slot[d.key] });
// 「無効」にできる項目
function offRow(slot, d) {
  // 「無効」にした項目は値を 0 として扱う（元の値は残す）
  const off = listOf(slot.off).includes(d.key);
  const offBtn = btnHtml('無効', { cls: 'tg offb', on: off, data: { offb: d.key }, pressed: off, title: `${d.label}を無効にする・戻す` });
  return `<div class="albl">${titleHtml(d, off ? '無効' : d.fmt(slot[d.key]))}${rangeHtml(d, slot[d.key], off)}<span class="abtns">${offBtn} ${resetBtn(slot, d)}</span></div>`;
}
// ふつうの項目（eff：「自動」の値も計算した設定）
function rangeRow(slot, d, eff) {
  // 「自動」の項目は、ほかの設定から決まった値 eff を見せる
  const auto = listOf(slot.auto).includes(d.key), v = auto ? eff[d.key] : slot[d.key];
  const x1 = X1_KEYS.includes(d.key) ? btnHtml('×1.0', { cls: 'x1', data: { x1: d.key }, title: `${d.label}を ×1.0 に戻す`, disabled: slot[d.key] === 1 }) : '';
  return `<label>${titleHtml(d, `${auto ? '自動・' : ''}${d.fmt(v)}`)}${rangeHtml(d, v, auto)}<span class="abtns">${resetBtn(slot, d)}${x1}</span></label>`;
}
// 項目 d の行。種類（する・しない／「無効」にできる／ふつう）に合わせて作る
const paramRow = (slot, d, eff) => (d.type === 'bool' ? boolRow(slot, d) : d.off ? offRow(slot, d) : rangeRow(slot, d, eff));
// キャラクターと色を選ぶ所。sp・col：いま選んでいる種類と色（-1 はおまかせ）
function charHtml(sp, col) {
  const def = SPECIES[sp];
  const name = def ? `${def.name}（${col >= 0 ? def.colorNames[col] : '色おまかせ'}）` : 'おまかせ';
  const kind = (i, html) => btnHtml(html, { cls: 'sp', on: i === sp || (i < 0 && sp < 0), data: { s: i } }); // 種類を選ぶ釦（-1 はおまかせ）
  const kinds = SPECIES.map((d, i) => kind(i, spIcon(i, i === sp ? col : 0) + d.name)).join('');
  const anyColor = btnHtml('?', { cls: 'sw rnd', on: col < 0, data: { c: -1 }, title: 'おまかせ' });
  // 種類がおまかせなら、色は選べない
  const colors = def && anyColor + def.colors.map((c, i) => swatchHtml(c, def.colorNames[i], i === col, { c: i })).join('');
  return `
    <div class="aichead">キャラクター：<b>${name}</b></div>
    <div class="aisp">${kind(-1, '<span class="ic q">?</span>おまかせ')}${kinds}</div>
    ${def ? `<div class="aicol">${colors}</div>` : ''}`;
}

// ---- 一時停止中に変えた設定を、いま遊んでいる CPU に反映する ----
// 種類 sp・色 col が今と違う時だけ、見た目を作り直す（観戦中は名前も種類の名前にする）
function changeLook(c, sp, col) {
  if (sp === c.species && col === c.color) return;
  scene.remove(c.mesh); c.mesh = buildCreature(sp, col); scene.add(c.mesh);
  c.species = sp; c.color = col;
  if (settings.control === 'human') return;
  c.name = SPECIES[sp].name; dropLabel(c.label); c.label = makeLabel(c.name, c.slotColor); scene.add(c.label);
}
// 遊んでいる CPU 全員に、今の設定を1匹ずつ当てる。チュートリアルとお題では、CPU の動きが決まっているので当てない
function applyAiToGame() {
  if (G.tut || G.pz) return;
  creatures.filter((c) => c.isAI).forEach((c, k) => {
    const slot = settings.aiSlots[k]; if (!slot) return;
    const ai = resolveAuto(slot, settings), sp = slot.species >= 0 ? slot.species : c.species; // おまかせなら、今の見た目のまま
    changeLook(c, sp, slot.color >= 0 ? slot.color : c.color);
    Object.assign(c, { ai, aiName: AI_LEVEL_NAMES[slot.preset], ...speedsOf(sp, ai) }); // 考え方と速さ
    c.thinkT = Math.min(c.thinkT, 0.3); // 考えている途中の長い待ちは縮める
  });
  toast('CPUの設定を反映しました');
}

// ---- CPU の細かい設定 ----
let aiTab = 0;
// いま選んでいる CPU の設定
const curSlot = () => settings.aiSlots[aiTab];
// CPU 設定の窓を作る：CPU ごとのタブ、強さ・性格のつまみ、キャラクター・色、ニューラルの重み
function renderAiPanel() {
  // 今の人数ぶんの CPU の札・段階・ニューラル・つまみ・キャラクターを描き直す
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
  const levelOf = (s) => (s.nn ? 'ニューラルネット' : AI_LEVEL_NAMES[s.preset]); // 札に出す段階の名前
  $('aitabs').innerHTML = settings.aiSlots.slice(0, n).map((s, i) => btnHtml(`CPU${i + 1}<small>${levelOf(s)}</small>`, { cls: 'sp', on: i === aiTab, data: { i } })).join('');
  $('aipresets').innerHTML = Object.keys(AI_LEVELS).map((p) => btnHtml(AI_LEVEL_NAMES[p], { cls: 'sp', on: slot.preset === p, data: { p } })).join('') +
    `<span class="custom${slot.preset === 'custom' ? ' on' : ''}">カスタム</span>`;
  $('ainn').innerHTML = nnSlotHtml(slot);
  $('aisliders').innerHTML = AI_PARAM_DEFS.map((d) => paramRow(slot, d, eff)).join('');
  const sp = slot.species ?? -1, col = slot.color ?? -1;
  $('aichar').innerHTML = charHtml(sp, col);
  $('aistats').innerHTML = SPECIES[sp] ? abilityHtml(SPECIES[sp].ab) : ''; // おまかせの時は出さない
  aiPreviewSet(sp, col);
}
$('aichar').addEventListener('click', (e) => {
  const b = e.target.closest('button'); if (!b) return;
  const slot = curSlot();
  if (b.dataset.s !== undefined) { slot.species = Number(b.dataset.s); slot.color = -1; }
  if (b.dataset.c !== undefined) slot.color = Number(b.dataset.c);
  audio.sfx('ui'); renderAiPanel();
});
let before = null; // 窓を開いた時の設定と学習の相手（「戻る」で元に戻す）
// 窓を開く。min：この番号の CPU までは必ず出す
function openAiPanel(min = 0, opp = trainer.opp) {
  if (rep.play) return; // 再生中の設定は記録のものなので、開かない（キー C からも）
  before = { slots: JSON.stringify(settings.aiSlots), opp: { ...opp } };
  setMinCpu(min); audio.sfx('ui'); renderAiPanel(); $('aipanel').classList.remove('hidden');
}
// 窓を閉じて、設定を端末に保存し、ほかの画面の表示を合わせる
function closeAiPanel() {
  if (trainer.onChange) trainer.onChange();
  $('aipanel').classList.add('hidden');
  change({ aiSlots: settings.aiSlots }); // この窓では枠の中身を直接書き換えているので、閉じる時にまとめて知らせる
}
$('aibtn').addEventListener('click', () => { audio.init(); openAiPanel(); });
$('pauseaibtn').addEventListener('click', () => openAiPanel()); // 一時停止中。閉じたら、いま遊んでいる CPU にすぐ反映する
// 学習の窓の「細かく設定」：相手を「カスタム」にして、そのCPUの設定を開く（まだ「カスタム」でなければ CPU1）（閉じたら学習の窓の表示も新しくする）
$('trainaibtn').addEventListener('click', () => {
  const opp = trainer.opp;
  if (opp.level !== 'custom') setOpp({ level: 'custom', slot: 0 }); // 細かく設定したCPUを相手にする
  aiTab = trainer.opp.slot; openAiPanel(aiTab + 1, opp);
});
$('aiclose').addEventListener('click', () => { closeAiPanel(); if (G.state === 'pause') applyAiToGame(); });
// 戻る：開いてから変えた所（全員ぶん）を取り消して閉じる。保存枠に保存したものは残る
$('aiback').addEventListener('click', () => {
  settings.aiSlots = JSON.parse(before.slots);
  setOpp(before.opp);
  audio.sfx('ui'); closeAiPanel();
});
$('aitabs').addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) { aiTab = Number(b.dataset.i); renderAiPanel(); } });
$('aipresets').addEventListener('click', (e) => {
  const b = e.target.closest('button'); if (!b) return;
  const old = curSlot();
  // 段階を選び直しても、ニューラルの設定と見た目は残す
  settings.aiSlots[aiTab] = { ...presetSlot(b.dataset.p, old), ...nnFields(old) };
  renderAiPanel();
});
// 釦：×1.0 に戻す（速さ・跳ぶ高さの見た目）、する・しないの項目の切り替え、「無効」の切り替え
$('aisliders').addEventListener('click', (e) => {
  const b = e.target.closest('.x1, .tg, .rst'); if (!b) return;
  e.preventDefault();
  const slot = curSlot();
  // 押した釦の種類：初期値に戻す・×1.0・入／切・無効
  const { ai0, x1, tg, offb } = b.dataset;
  if (ai0) setDefault(slot, ai0);
  else if (x1) slot[x1] = 1;
  else if (tg) slot[tg] = !slot[tg];
  else if (offb) setListed(slot, 'off', offb, !listOf(slot.off).includes(offb));
  // 1つでも変えたら「カスタム」
  slot.preset = 'custom';
  audio.sfx('ui'); renderAiPanel();
});
$('aisliders').addEventListener('input', (e) => {
  const slot = curSlot();
  const k = e.target.dataset.k; if (!k) return;
  slot[k] = Number(e.target.value);
  slot.preset = 'custom';
  const part = (sel) => $('aisliders').querySelector(sel), defOf = (key) => AI_PARAM_DEFS.find((d) => d.key === key); // 行の中の部品・項目の決まり
  part(`[data-v="${k}"]`).textContent = defOf(k).fmt(slot[k]);
  const x1 = part(`[data-x1="${k}"]`), r0 = part(`[data-ai0="${k}"]`);
  // 今の値と同じになる釦は押せなくする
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
  audio.sfx('ui'); renderAiPanel();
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
