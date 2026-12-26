// HTML に入れる文字を無害にする（曲名・重みや保存枠の名前など）
export const esc = (t) => String(t).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
// 数を桁区切りの文字に
export const fmtN = (v) => Math.round(v).toLocaleString();
