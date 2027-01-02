// CPU 設定の保存枠：強さ・性格の設定を 8 組まで保存して呼び出す（キャラクターは保存しない）
import { AI_LEVEL_NAMES, AI_PARAM_DEFS } from '../ai.js';
import { KEYS } from '../data/storage-keys.js';
import { loadJSON, saveJSON } from '../game/storage.js';
import { cleanSlot } from '../game/sanitize.js';
import { $, audio } from './core.js';
import { toast } from './messages.js';
import { btnHtml, esc } from './html.js';
import { CPU_SAVES, CPU_SAVE_NAME } from '../data/limits.js';

// CPU 設定の窓（ai-panel.js）から受け取る：tab() 選んでいる CPU の番号・slot() その設定・setSlot(s) 入れ替え・count() CPU の数・render() 窓を描き直す
let ui;
export function initAiSaves(o) { ui = o; } // CPU設定の窓から、今の札と設定の読み書きを受け取る

// 保存した CPU 設定（8組）を読む
const loadAiSaves = () => {
  const a = loadJSON(KEYS.aiSaves); // 無い・壊れていたら空
  return Array.isArray(a) ? Array.from({ length: CPU_SAVES }, (_, i) => a[i] || null) : Array(CPU_SAVES).fill(null);
};
const aiSaves = loadAiSaves(); // 保存した組
let aiSaveSel = 0, aiSaveFlash = -1; // 選んでいる枠・光らせる枠
// 保存日時を「月/日 時:分」の文字に
const saveDate = (t) => { const d = new Date(t); return `${d.getMonth() + 1}/${d.getDate()} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`; };
// 保存枠の名前（無ければ「設定N」）
const saveName = (v, i) => (v && v.name) || `設定${i + 1}`;
// CPU 設定の保存枠を端末に保存する
function storeAiSaves() { saveJSON(KEYS.aiSaves, aiSaves); }
// 保存枠の一覧（呼び出し・保存・名前・削除）を作る
export function renderAiSaves(n) {
  const el = $('aisaves');
  if (n === 0) { el.innerHTML = ''; return; }
  // 枠の釦を並べ、選んだ枠の名前と「保存」「呼出」を下に出す
  const sel = aiSaves[aiSaveSel];
  const slots = aiSaves.map((v, i) => btnHtml(`<span class="nm">${esc(saveName(v, i))}</span>`, {
    cls: `sv${v ? ' has' : ''}${i === aiSaveSel ? ' on' : ''}${i === aiSaveFlash ? ' flash' : ''}`, data: { sel: i },
    title: v ? `${AI_LEVEL_NAMES[v.slot.preset] || ''} ${saveDate(v.t)} に保存` : '空き' })).join('');
  const nameBox = `<input type="text" id="aisavename" maxlength="${CPU_SAVE_NAME}" placeholder="${esc(saveName(null, aiSaveSel))}"
    value="${esc(sel?.name || '')}" ${sel ? '' : 'disabled title="保存すると名前を付けられます"'}/>`;
  const cpu = `CPU${ui.tab() + 1}`, no = aiSaveSel + 1;
  const save = btnHtml('保存', { data: { act: 'save' }, title: `いまの ${cpu} の設定を ${no} に保存` });
  const load = btnHtml('呼出', { data: { act: 'load' }, title: `${no} の設定を ${cpu} に呼び出す`, disabled: !sel });
  el.innerHTML = `<div class="ttl">設定の保存（${CPU_SAVES}組まで）</div><div class="grid">${slots}</div>
    <div class="bt"><label class="svname">名前 ${nameBox}</label>${save}${load}</div>`;
  // 光らせるのは保存した直後の1回だけ
  aiSaveFlash = -1;
}
// 名前の変更（入力するたびに保存し、番号の釦の表示も変える）
$('aisaves').addEventListener('input', (e) => {
  if (e.target.id !== 'aisavename') return;
  const v = aiSaves[aiSaveSel]; if (!v) return;
  v.name = e.target.value.trim().slice(0, CPU_SAVE_NAME); storeAiSaves();
  const nm = $('aisaves').querySelector(`[data-sel="${aiSaveSel}"] .nm`); if (nm) nm.textContent = saveName(v, aiSaveSel);
});
$('aisaves').addEventListener('keydown', (e) => { if (e.target.id === 'aisavename') e.stopPropagation(); }); // 名前の入力中はゲームのキー操作にしない
// いまの CPU の設定を保存枠 i に保存
function saveAiSlot(slot, i) {
  const copy = JSON.parse(JSON.stringify(slot)); delete copy.species; delete copy.color; // キャラクター以外（強さ・性格）を保存
  aiSaves[i] = { t: Date.now(), name: aiSaves[i]?.name || '', slot: copy }; // 名前は上書きしても残す
  storeAiSaves();
  aiSaveFlash = i; audio.sfx('ui'); ui.render(); toast(`CPU${ui.tab() + 1} の設定を「${saveName(aiSaves[i], i)}」に保存しました`);
}
// 保存枠 i の設定を、いまの CPU に呼び出す
function loadAiSlot(slot, i) {
  const v = aiSaves[i]; if (!v) return;
  // 今の版の項目をもとに、保存した値で上書き（あとから増えた項目は今の値のまま。ニューラルの併用だけは、保存に無ければオフ）
  const ns = { ...slot, nnMix: false, ...cleanSlot(v.slot), species: slot.species ?? -1, color: slot.color ?? -1 };
  const { max } = AI_PARAM_DEFS.find((d) => d.key === 'delay'); if (ns.delay > max) ns.delay = max; // 上限を超えた古い保存値
  ui.setSlot(ns);
  aiSaveFlash = i; audio.sfx('ui'); ui.render(); toast(`「${saveName(v, i)}」を CPU${ui.tab() + 1} に呼び出しました`);
}
$('aisaves').addEventListener('click', (e) => {
  const b = e.target.closest('button'); if (!b) return;
  const slot = ui.slot(), i = aiSaveSel;
  if (b.dataset.sel !== undefined) { aiSaveSel = Number(b.dataset.sel); audio.sfx('ui'); renderAiSaves(ui.count()); return; }
  if (b.dataset.act === 'save') saveAiSlot(slot, i);
  else if (b.dataset.act === 'load') loadAiSlot(slot, i);
});
