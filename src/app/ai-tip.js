// CPU 設定のつまみの上に出す、項目の説明の吹き出し
import { AI_PARAM_DEFS, aiTipText } from '../ai.js';
import { $ } from './core.js';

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
for (const ev of ['input', 'pointerdown', 'focusin']) $('aisliders').addEventListener(ev, (e) => { if (e.target.type === 'range') showAiTip(e.target); });
for (const ev of ['pointerup', 'pointercancel', 'focusout']) $('aisliders').addEventListener(ev, () => hideAiTip());
$('aisliders').addEventListener('scroll', () => hideAiTip(0), true);
$('aiclose').addEventListener('click', () => hideAiTip(0));
