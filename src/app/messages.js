// 画面に出す文字：得点のポップアップ・中央の大きな文字・画面の光・下のお知らせ
import { G } from './state.js';
import { $, camera } from './core.js';

const DIE1_SVG = '<svg viewBox="0 0 24 24" aria-label="サイコロの1の目"><rect x="1.5" y="1.5" width="21" height="21" rx="5" fill="#fffaf0" stroke="#c9b9a0" stroke-width="1.5"/><circle cx="12" cy="12" r="4" fill="#e23b3b"/></svg>';
// 3D の位置 pos に、上へ浮かぶ得点の文字を出す（学習中は出さない）
export function popup(pos, text, cls = '', color, name = '') {
  if (G.training) return;
  const p = pos.clone().project(camera);
  if (p.z > 1 || Math.abs(p.x) > 1.1 || Math.abs(p.y) > 1.1) return;
  const el = document.createElement('div');
  el.className = `popup ${cls}`;
  // 「⚀」はサイコロの1の目のアイコンにする（さいころ1の目 Bonus）
  const parts = String(text).split('⚀');
  parts.forEach((t, i) => {
    if (i) { const ic = document.createElement('span'); ic.className = 'die1'; ic.innerHTML = DIE1_SVG; el.append(ic); }
    if (t) el.append(t);
  });
  // 名前の行（連鎖の表示）：CPU は名前だけを 1P〜 の色に
  if (name) { const n = document.createElement('span'); n.className = 'nm'; n.textContent = name; el.prepend(n); }
  if (color) el.style.setProperty('--c', color);
  el.style.left = `${(p.x * 0.5 + 0.5) * window.innerWidth}px`;
  el.style.top = `${(-p.y * 0.5 + 0.5) * window.innerHeight}px`;
  $('popups').appendChild(el);
  setTimeout(() => el.remove(), cls.includes('calm') ? 700 : cls.includes('chain') ? 1000 : 1500);
}
// 画面の中央に大きな文字（3・2・1・GO!・連鎖）を出す。power が大きいほど大きく熱く
export function bigText(text, power = 1, sub = '', scale = 1, calm = false) {
  if (G.training) return;
  const el = $('bigtext');
  el.textContent = text;
  if (sub) { const sm = document.createElement('small'); sm.textContent = sub; el.appendChild(sm); }
  el.classList.toggle('hot', power >= 4);
  el.classList.toggle('calm', calm); // 控えめ：短く、はねずに出て消える
  el.style.fontSize = `${Math.round(Math.min(110, 56 + power * 8) * scale)}px`;
  el.classList.remove('show'); void el.offsetWidth; el.classList.add('show');
}
// 画面全体を一瞬、color で光らせる
export function flash(color) {
  if (G.training) return;
  const el = $('flash');
  el.style.background = color;
  el.classList.remove('on'); void el.offsetWidth; el.classList.add('on');
}
let toastTimer = null;
// 画面の下にお知らせを3秒出す（曲名・地図の切り替えなど）
export function toast(text, icon = '') {
  const el = $('songtoast');
  el.textContent = text;
  if (icon) { const i = document.createElement('span'); i.className = 'ticon'; i.innerHTML = icon; el.prepend(i); } // 文の左のアイコン（決まった SVG だけ）
  el.classList.add('show');
  clearTimeout(toastTimer); toastTimer = setTimeout(() => el.classList.remove('show'), 3000);
}
