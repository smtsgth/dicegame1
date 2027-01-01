// CPU 設定の窓の部品の HTML：強さ・性格の項目 1 つぶんの行と、キャラクターを選ぶ所
import { SPECIES } from '../creatures.js';
import { isDefault, listOf } from './ai-slot.js';
import { btnHtml, esc, swatchHtml } from './html.js';
import { spIcon } from './preview.js';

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
export const paramRow = (slot, d, eff) => (d.type === 'bool' ? boolRow(slot, d) : d.off ? offRow(slot, d) : rangeRow(slot, d, eff));
// キャラクターと色を選ぶ所。sp・col：いま選んでいる種類と色（-1 はおまかせ）
export function charHtml(sp, col) {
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
