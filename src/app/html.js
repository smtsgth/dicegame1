// HTML に入れる文字を無害にする（曲名・重みや保存枠の名前など）
export const esc = (t) => String(t).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
// 釦の HTML。cls 見た目の class／on 選ばれているか／data 押された時に見る値 { 名前: 値 }／title 説明／pressed 押し込みの状態（読み上げ用）／disabled 押せない／style
export function btnHtml(html, { cls = '', on = false, data = {}, title = '', pressed, disabled = false, style = '' } = {}) {
  const attr = (name, v) => (v ? ` ${name}="${esc(v)}"` : ''); // 空なら付けない
  const attrs = Object.entries(data).map(([k, v]) => ` data-${k}="${esc(v)}"`).join('')
    + (pressed === undefined ? '' : attr('aria-pressed', String(!!pressed))) + attr('title', title) + attr('style', style) + (disabled ? ' disabled' : '');
  return `<button type="button" class="${[cls, on && 'on'].filter(Boolean).join(' ')}"${attrs}>${html}</button>`;
}
// 色を選ぶ丸い釦（c：0xRRGGBB）
export const swatchHtml = (c, name, on, data) => btnHtml('', { cls: 'sw', on, data, title: name, style: `background:#${c.toString(16).padStart(6, '0')}` });
// 一覧の右に並べる小さい釦
export const miniBtn = (label, data) => btnHtml(label, { cls: 'mini', data });
// 生き物の能力値（10段階）：10マスのバーと数字。ab：[ころがし, あるき, ジャンプ]
export const abilityHtml = (ab) => ['ころがし', 'あるき', 'ジャンプ'].map((t, k) =>
  `<span>${t}</span><i class="ab">${'<b></b>'.repeat(ab[k])}${'<u></u>'.repeat(10 - ab[k])}</i><em>${ab[k]}</em>`).join('');
// 箇条書き（items は HTML）
export const listHtml = (items) => `<ul class="pts">${items.map((t) => `<li>${t}</li>`).join('')}</ul>`;
// 数を桁区切りの文字に
export const fmtN = (v) => Math.round(v).toLocaleString();
