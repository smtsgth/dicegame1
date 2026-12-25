// CPU の細かい設定の窓：キャラクター・強さ・性格のスライダー・8 組の保存・項目の説明の吹き出し
import { AI_LEVELS, AI_LEVEL_NAMES, AI_PARAM_DEFS, AUTO_DEFAULT, OFF_DEFAULT, aiTipText, nnFields, resolveAuto } from '../ai.js';
import { JUMP_TIME, RISE_TIME, ROLL_TIME, SINK_TIME, WALK_TIME } from '../game/constants.js';
import { settings } from '../game/settings.js';
import { creatures } from '../game/board.js';
import { makeLabel } from '../gfx/label.js';
import { SPECIES, buildCreature } from '../creatures.js';
import { G } from './state.js';
import { aiPreviewSet, spIcon } from './preview.js';
import { $, audio, saveSettings, scene } from './core.js';
import { toast } from './hud.js';
import { syncPauseVol } from './flow.js';
import { initTrainUi, nnWeightsHtml } from './train-ui.js';
import { trainer, setOpp } from './weights.js';
import { syncTitleUI, syncSetSummary } from './title.js';

// ---- CPU の細かい設定 ----
let aiTab = 0;
let aiMin = 0; // 学習の窓から開いたとき、選んだ CPU の番号までは必ず出す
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
// CPU 設定の窓を作る：CPU ごとのタブ、強さ・性格のつまみ、キャラクター・色、ニューラルの重み
function renderAiPanel() {
  const n = cpuCount();
  if (aiTab >= n) aiTab = 0;
  $('aitabs').innerHTML = n === 0 ? '<p>CPUはいません（人数を2人以上にしてください）</p>' :
    Array.from({ length: n }, (_, i) => `<button class="sp${i === aiTab ? ' on' : ''}" data-i="${i}">CPU${i + 1}<small>${settings.aiSlots[i].nn ? 'ニューラル' : AI_LEVEL_NAMES[settings.aiSlots[i].preset]}</small></button>`).join('');
  const slot = settings.aiSlots[aiTab];
  $('aipresets').innerHTML = n === 0 ? '' : Object.keys(AI_LEVELS).map((k) =>
    `<button class="sp${slot.preset === k ? ' on' : ''}" data-p="${k}">${AI_LEVEL_NAMES[k]}</button>`).join('') +
    `<span class="custom${slot.preset === 'custom' ? ' on' : ''}">カスタム</span>`;
  $('ainn').innerHTML = n === 0 ? '' : `<button type="button" class="tg nnbtn${slot.nn ? ' on' : ''}" data-nn aria-pressed="${!!slot.nn}" title="このCPUの動きを、学習したニューラルネットワークにする（性格の設定は、下の「併用」がオンの時だけ使う。考える時間と動く速さはいつも使う）">ニューラルネットで動く</button>${nnWeightsHtml(slot)}`;
  const auto = Array.isArray(slot.auto) ? slot.auto : [], off = Array.isArray(slot.off) ? slot.off : [];
  const eff = resolveAuto(slot, settings);
  // 各項目の「初期値」釦：初期値は「ふつう」の値（自動・無効の入り方も初期のものに）。いま初期値なら押せない
  const base = AI_LEVELS.normal;
  const isDef = (d) => slot[d.key] === base[d.key] && auto.includes(d.key) === AUTO_DEFAULT.includes(d.key) && off.includes(d.key) === OFF_DEFAULT.includes(d.key);
  const rstBtn = (d) => X1_KEYS.includes(d.key) ? '' : ` <button type="button" class="rst" data-ai0="${d.key}" title="${d.label}を初期値に戻す" ${isDef(d) ? 'disabled' : ''}>初期値</button>`;
  const offRow = (d) => `<div class="albl"><span class="ttl">${d.label} <span class="val" data-v="${d.key}">${off.includes(d.key) ? '無効' : d.fmt(slot[d.key])}</span></span><input type="range" data-k="${d.key}" min="${d.min}" max="${d.max}" step="${d.step}" value="${slot[d.key]}" ${off.includes(d.key) ? 'disabled' : ''}/><span class="abtns"><button type="button" class="tg offb${off.includes(d.key) ? ' on' : ''}" data-offb="${d.key}" aria-pressed="${off.includes(d.key)}" title="${d.label}を無効にする・戻す">無効</button>${rstBtn(d)}</span></div>`;
  $('aisliders').innerHTML = n === 0 ? '' : AI_PARAM_DEFS.map((d) => d.type === 'bool'
    ? `<button type="button" class="tg chkb${slot[d.key] ? ' on' : ''}" data-tg="${d.key}" aria-pressed="${!!slot[d.key]}">${d.label}</button>`
    : d.off ? offRow(d)
    : `<${d.auto ? 'div class="albl"' : 'label'}><span class="ttl">${d.label} <span class="val" data-v="${d.key}">${auto.includes(d.key) ? `自動・${d.fmt(eff[d.key])}` : d.fmt(slot[d.key])}</span></span><input type="range" data-k="${d.key}" min="${d.min}" max="${d.max}" step="${d.step}" value="${auto.includes(d.key) ? eff[d.key] : slot[d.key]}" ${auto.includes(d.key) ? 'disabled' : ''}/><span class="abtns">${rstBtn(d).trim()}${X1_KEYS.includes(d.key) ? `<button type="button" class="x1" data-x1="${d.key}" title="${d.label}を ×1.0 に戻す" ${slot[d.key] === 1 ? 'disabled' : ''}>×1.0</button>` : ''}${d.auto ? `<label class="auto"><input type="checkbox" data-auto="${d.key}" ${auto.includes(d.key) ? 'checked' : ''}/>自動</label>` : ''}</span></${d.auto ? 'div' : 'label'}>`).join('');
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
$('aibtn').addEventListener('click', () => { aiMin = 0; audio.init(); audio.sfx('ui'); renderAiPanel(); $('aipanel').classList.remove('hidden'); });
// 学習の窓の「細かく設定」：相手を「カスタム」にして、そのCPUの設定を開く（まだ「カスタム」でなければ CPU1）（閉じたら学習の窓の表示も新しくする）
$('trainaibtn').addEventListener('click', () => {
  if (trainer.opp.level !== 'custom') setOpp({ level: 'custom', slot: 0 }); // 細かく設定したCPUを相手にする
  const t = trainer.opp.slot;
  aiMin = t + 1; aiTab = t; audio.sfx('ui'); renderAiPanel(); $('aipanel').classList.remove('hidden');
});
$('aiclose').addEventListener('click', () => { if (trainer.onChange) trainer.onChange(); $('aipanel').classList.add('hidden'); saveSettings(); syncAiSummary(); syncSetSummary(); if (G.state === 'pause') applyAiToGame(); });
// 一時停止中に CPU設定 を開く。閉じたら、いま遊んでいる CPU にすぐ反映する
$('pauseaibtn').addEventListener('click', () => { aiMin = 0; audio.sfx('ui'); renderAiPanel(); $('aipanel').classList.remove('hidden'); });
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
  const old = settings.aiSlots[aiTab];
  settings.aiSlots[aiTab] = { preset: b.dataset.p, ...AI_LEVELS[b.dataset.p], auto: [...AUTO_DEFAULT], off: [...OFF_DEFAULT], species: old.species ?? -1, color: old.color ?? -1, ...nnFields(old) };
  renderAiPanel();
});
// ---- 強さ・性格の設定を 8 組まで保存して呼び出す（キャラクターは保存しない） ----
const AI_SAVE_KEY = 'korokoro-aisaves', AI_SAVE_N = 8;
// 保存した CPU 設定（8組）を読む
const loadAiSaves = () => {
  try { const a = JSON.parse(localStorage.getItem(AI_SAVE_KEY)); if (Array.isArray(a)) return Array.from({ length: AI_SAVE_N }, (_, i) => a[i] || null); } catch { /* 壊れていたら空 */ }
  return Array(AI_SAVE_N).fill(null);
};
let aiSaves = loadAiSaves(), aiSaveSel = 0, aiSaveFlash = -1;
// 保存日時を「月/日 時:分」の文字に
const saveDate = (t) => { const d = new Date(t); return `${d.getMonth() + 1}/${d.getDate()} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`; };
// HTML に入れる文字を無害にする
export const esc = (t) => String(t).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
// 保存枠の名前（無ければ「設定N」）
const saveName = (v, i) => (v && v.name) || `設定${i + 1}`;
// CPU 設定の保存枠を端末に保存する
function storeAiSaves() { try { localStorage.setItem(AI_SAVE_KEY, JSON.stringify(aiSaves)); } catch { /* 保存できない環境 */ } }
// 保存枠の一覧（呼び出し・保存・名前・削除）を作る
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
// いまの CPU の設定を保存枠 i に保存
function saveAiSlot(slot, i) {
  const { species, color, ...rest } = slot; // キャラクター以外（強さ・性格）を保存
  aiSaves[i] = { t: Date.now(), name: aiSaves[i]?.name || '', slot: JSON.parse(JSON.stringify(rest)) }; // 名前は上書きしても残す
  storeAiSaves();
  aiSaveFlash = i; audio.sfx('ui'); renderAiPanel(); toast(`CPU${aiTab + 1} の設定を「${saveName(aiSaves[i], i)}」に保存しました`);
}
// 保存枠 i の設定を、いまの CPU に呼び出す
function loadAiSlot(slot, i) {
  const v = aiSaves[i]; if (!v) return;
  // 今の版の項目をもとに、保存した値で上書き（あとから増えた項目は今の値のまま。ニューラルの併用だけは、保存に無ければオフ）
  settings.aiSlots[aiTab] = { ...slot, nnMix: false, ...JSON.parse(JSON.stringify(v.slot)), species: slot.species ?? -1, color: slot.color ?? -1 };
  { const ns = settings.aiSlots[aiTab], dd = AI_PARAM_DEFS.find((d) => d.key === 'delay'); if (dd && ns.delay > dd.max) ns.delay = dd.max; } // 上限を超えた古い保存値
  aiSaveFlash = i; audio.sfx('ui'); renderAiPanel(); toast(`「${saveName(v, i)}」を CPU${aiTab + 1} に呼び出しました`);
}
$('aisaves').addEventListener('click', (e) => {
  const b = e.target.closest('button'); if (!b) return;
  const slot = settings.aiSlots[aiTab], i = aiSaveSel;
  if (b.dataset.sel !== undefined) { aiSaveSel = Number(b.dataset.sel); audio.sfx('ui'); renderAiSaves(cpuCount()); return; }
  if (b.dataset.act === 'save') saveAiSlot(slot, i);
  else if (b.dataset.act === 'load') loadAiSlot(slot, i);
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
// つまみの説明（ツールチップ）を出す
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
// ツールチップを少し待って隠す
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

// ニューラルネットCPUの切り替えと学習窓（train-ui.js）
initTrainUi({ slot: () => settings.aiSlots[aiTab], render: renderAiPanel });
