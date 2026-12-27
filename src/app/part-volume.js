// BGM の声部ごとの音量のつまみ（設定の窓と一時停止の小窓で同じものを使う）
import { PARTS, PART_NAMES } from '../data/songs.js';
import { settings } from '../game/settings.js';
import { $, audio, saveSettings } from './core.js';
import { partIcon } from './icons.js';

const volOf = (k) => settings.partVol[k] ?? 100; // 0〜200%
export const partPic = (k) => `<i class="pic" aria-hidden="true">${partIcon(k)}</i>`;
export const partSlider = (pre, k, attr = '') => `<input id="${pre}_${k}" type="range" min="0" max="200" step="5" value="100"${attr} />`; // 声部1つぶんのつまみ（0〜200%）
export const partReset = (k) => `<button type="button" class="pv1" data-k="${k}" title="${PART_NAMES[k]}を 100%（そのまま）に戻す" aria-label="${PART_NAMES[k]}を 100% に戻す">↺</button>`; // 声部1つを 100% に戻す釦
// つまみの表示を設定に合わせる。つまみの id は「pre_声部」、数字は「prev_声部」
export function syncParts(pre) {
  for (const k of PARTS) {
    const el = $(`${pre}_${k}`), v = volOf(k); if (!el) continue;
    el.value = v; $(`${pre}v_${k}`).textContent = `${v}%`;
    el.parentElement.querySelector('.pv1').disabled = v === 100;
  }
}
// 箱 box の中のつまみと「100% に戻す」釦（声部ごと・全部＝resetAll）を設定につなぐ。sync：変えた後に表示を合わせる関数
export function bindParts(box, pre, resetAll, sync) {
  const reset = (keys) => { for (const k of keys) settings.partVol[k] = 100; audio.sfx('ui'); sync(); saveSettings(); }; // 声部 keys を 100% に戻して、つまみに映して、残す
  $(box).addEventListener('click', (e) => { const b = e.target.closest('.pv1'); if (b) { e.preventDefault(); reset([b.dataset.k]); } });
  $(resetAll).addEventListener('click', () => reset(PARTS));
  $(box).addEventListener('input', (e) => { const k = e.target.id.replace(`${pre}_`, ''); if (PARTS.includes(k)) { settings.partVol[k] = Number(e.target.value); sync(); } });
}
