// 押すキーの表示：キーごとに明るい色のキーの形で出す（矢印は太い矢印、Shift・Space はアイコン付き）
export const KEY_ARROW = { '↑': 0, '→': 90, '↓': 180, '←': 270 };
export const KEY_SVG = {
  arrow: (deg) => `<svg viewBox="0 0 24 24" style="transform:rotate(${deg}deg)"><path d="M12 2.5 L21.5 12.5 H15.6 V21.5 H8.4 V12.5 H2.5 Z"/></svg>`,
  shift: '<svg viewBox="0 0 24 24"><path d="M12 3 L21 12.5 H16 V20.5 H8 V12.5 H3 Z" fill="none" stroke="currentColor" stroke-width="2.8" stroke-linejoin="round"/></svg>',
  space: '<svg viewBox="0 0 36 20"><path d="M4 5 V14 H32 V5" fill="none" stroke="currentColor" stroke-width="3.4" stroke-linecap="round" stroke-linejoin="round"/></svg>',
};
// 「Shift ＋ Space ＋ ↑」のような文字から、キーの形を並べた HTML を作る
export function keyCapsHTML(text) {
  return text.split('＋').map((k) => k.trim()).filter(Boolean).map((k) => {
    if (k in KEY_ARROW) return `<span class="kc arrow">${KEY_SVG.arrow(KEY_ARROW[k])}</span>`;
    if (k === 'Shift') return `<span class="kc shift">${KEY_SVG.shift}<b>Shift</b></span>`;
    if (k === 'Space') return `<span class="kc space">${KEY_SVG.space}<b>Space</b></span>`;
    return `<span class="kc letter"><b>${k}</b></span>`;
  }).join('<span class="kplus">＋</span>');
}
