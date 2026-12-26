// 「いま押すキー」の案内（チュートリアルとお題のお手本で使う）
import { $ } from './core.js';

// 押すキーの表示：キーごとに明るい色のキーの形で出す（矢印は太い矢印、Shift・Space はアイコン付き）
const KEY_ARROW = { '↑': 0, '→': 90, '↓': 180, '←': 270 };
// キーの絵（assets/icons/ui.svg の中の key-〜）。deg：回す角度
const keyIcon = (name, deg) => `<svg${deg === undefined ? '' : ` style="transform:rotate(${deg}deg)"`}><use href="#i-key-${name}"/></svg>`;
// 「Shift ＋ Space ＋ ↑」のような文字から、キーの形を並べた HTML を作る
function keyCapsHTML(text) {
  return text.split('＋').map((k) => k.trim()).filter(Boolean).map((k) => {
    if (k in KEY_ARROW) return `<span class="kc arrow">${keyIcon('arrow', KEY_ARROW[k])}</span>`;
    if (k === 'Shift') return `<span class="kc shift">${keyIcon('shift')}<b>Shift</b></span>`;
    if (k === 'Space') return `<span class="kc space">${keyIcon('space')}<b>Space</b></span>`;
    return `<span class="kc letter"><b>${k}</b></span>`;
  }).join('<span class="kplus">＋</span>');
}

let tutKeyText = '';
// 画面の下の「いま押すキー」の案内を出す・消す
export function tutKey(text) {
  const el = $('tutkey');
  if (!text) { el.classList.remove('show'); tutKeyText = ''; return; }
  if (text !== tutKeyText) {
    el.innerHTML = keyCapsHTML(text);
  }
  tutKeyText = text;
  el.classList.add('show');
  // キーを押したように小さく弾ませる
  el.classList.remove('pop'); void el.offsetWidth; el.classList.add('pop');
}
