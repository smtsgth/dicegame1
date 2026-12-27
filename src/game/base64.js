// バイト列 ⇔ base64 の文字列（保存した重み・共有リンクの記録に使う）。ブラウザ・Web Worker・Node のどれでも動く
// バイト列 → 文字列
export function bytesToB64(u) {
  let s = ''; for (let i = 0; i < u.length; i += 8192) s += String.fromCharCode.apply(null, u.subarray(i, i + 8192)); // 一度に渡せる数に限りがあるので分ける
  return btoa(s);
}
// 文字列 → バイト列
export function b64ToBytes(str) {
  // atob の結果は1文字が1バイトなので、文字の番号をそのまま並べる
  const t = atob(str), u = new Uint8Array(t.length);
  for (let i = 0; i < t.length; i++) u[i] = t.charCodeAt(i);
  return u;
}
