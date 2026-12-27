// CPU の窓の説明の吹き出し：つまみを動かしている間は項目の説明、ニューラルの見出しの「？」ではその説明
import { AI_PARAM_DEFS, aiTipText } from '../ai.js';
import { NN_TIPS } from '../data/texts.js';
import { $ } from './core.js';

// 吹き出しの部品（1つを使い回す）
const aiTip = document.createElement('div'); aiTip.id = 'aitip'; aiTip.hidden = true; aiTip.setAttribute('role', 'tooltip'); document.body.appendChild(aiTip);
let aiTipTimer = 0, mark = null; // mark：いま説明を出している「？」（つまみの説明の間は null）
// 吹き出しを、部品 el の上（入らない時は下）に出す。x：指す所の横の位置
function placeTip(el, html, x) {
  clearTimeout(aiTipTimer);
  aiTip.innerHTML = html; aiTip.hidden = false; aiTip.style.left = '0px'; // 端にあると幅が縮むので、左に寄せてから測る
  const r = el.getBoundingClientRect(), w = aiTip.offsetWidth, h = aiTip.offsetHeight;
  // 画面の左右からはみ出さない位置。上に入らなければ下に出す
  const left = Math.max(6, Math.min(window.innerWidth - w - 6, x - w / 2));
  const below = r.top - h - 12 < 4;
  aiTip.style.left = `${left}px`; aiTip.style.top = `${below ? r.bottom + 12 : r.top - h - 12}px`;
  aiTip.classList.toggle('below', below);
  aiTip.style.setProperty('--ax', `${Math.max(12, Math.min(w - 12, x - left))}px`);
}
// 吹き出しを少し待って隠す
const hideAiTip = (ms = 1200) => { clearTimeout(aiTipTimer); aiTipTimer = setTimeout(() => { aiTip.hidden = true; }, ms); };

// ---- つまみ：100% を超えられる項目だけ、つまみの上に出す ----
function showAiTip(el) {
  const def = AI_PARAM_DEFS.find((d) => d.key === el.dataset.k);
  if (!def || !def.tip || def.max <= 1 || el.disabled) return;
  // つまみの丸の真上に出すため、今の値の割合 f から横の位置を求める
  const r = el.getBoundingClientRect(), f = (Number(el.value) - def.min) / (def.max - def.min);
  mark = null; placeTip(el, aiTipText(def, Number(el.value)), r.left + 8 + f * (r.width - 16));
}
for (const ev of ['input', 'pointerdown', 'focusin']) $('aisliders').addEventListener(ev, (e) => { if (e.target.type === 'range') showAiTip(e.target); });
for (const ev of ['pointerup', 'pointercancel', 'focusout']) $('aisliders').addEventListener(ev, () => hideAiTip());

// ---- 「？」：マウスは重ねている間、指はさわると出て、ほかの所にさわると消える ----
function showNnTip(b) { const r = b.getBoundingClientRect(); mark = b; placeTip(b, NN_TIPS[b.dataset.tip], r.left + r.width / 2); }
const onMark = (fn) => (e) => { const b = e.target.closest('.tipq'); if (b) fn(b, e); }; // 「？」の印の上で起きたときだけ fn を呼ぶ
$('ainn').addEventListener('pointerover', onMark((b, e) => { if (e.pointerType === 'mouse') showNnTip(b); }));
$('ainn').addEventListener('pointerout', onMark((b, e) => { if (e.pointerType === 'mouse') hideAiTip(150); }));
$('ainn').addEventListener('focusin', onMark(showNnTip));
$('ainn').addEventListener('click', onMark(showNnTip));
$('ainn').addEventListener('focusout', onMark(() => hideAiTip(0)));
$('aipanel').addEventListener('pointerdown', (e) => { if (!e.target.closest('.tipq, #aisliders')) hideAiTip(0); });

// 窓を送った時：「？」の吹き出しは付いて動き、「？」が画面の外に出たら消す。つまみの吹き出しは消す
$('aipanel').addEventListener('scroll', () => {
  if (aiTip.hidden) return;
  // 出した後に画面が動いたら消すための、印の高さ
  const y = mark?.isConnected ? mark.getBoundingClientRect().top : -1;
  if (y >= 0 && y < window.innerHeight) showNnTip(mark); else hideAiTip(0);
}, true);
for (const id of ['aiclose', 'aiback']) $(id).addEventListener('click', () => hideAiTip(0));
