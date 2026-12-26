// HTML に入れる文字を無害にする（曲名・重みや保存枠の名前など）
export const esc = (t) => String(t).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
