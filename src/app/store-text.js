// 保存場所（localStorage）の文字列を扱う小さな道具。復元保存（transfer.js）と同期（gist-*.js）で使う。画面に依存しない

// 文字列を JSON として読む。無い（null・undefined）・壊れていれば fallback
export function parseJSON(text, fallback) {
  try { return JSON.parse(text ?? 'null') ?? fallback; } catch (e) { return fallback; }
}
// 文字列を配列として読む。配列でなければ空の配列
export const parseList = (text) => { const a = parseJSON(text, []); return Array.isArray(a) ? a : []; };
// localStorage の代わりになる、メモリ上の保存場所。entries は [名前, 文字列] の一覧（null の値は入れない）。
// 「合わせるとどうなるか」を、端末に書かずに調べる時に使う
export function memoryStore(entries) {
  const m = new Map(entries.filter(([, v]) => v !== null && v !== undefined));
  return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, v), removeItem: (k) => m.delete(k) };
}
