// 外から来る設定（復元ファイル・同期・共有リプレイのリンク・端末の保存値）から、危ない値を取り除く。
// 設定の値は画面の HTML に入るので、記号を仕込んだ文字列を通すと、ページの中でプログラムが動いてしまう。
// 正しい値はここで変わらない（再生の展開も変わらない）。

// HTML のタグや属性を抜け出せる記号を含まない文字列か（設定の文字列に、これらは使わない）
const safeString = (v) => !/[<>"'`]/.test(v);
const isObject = (v) => !!v && typeof v === 'object' && !Array.isArray(v);

// v の中の危ない文字列を、何段目でも取り除いた写し。取り除くものは undefined
function scrub(v) {
  if (typeof v === 'string') return safeString(v) ? v : undefined;
  if (Array.isArray(v)) return v.map(scrub).filter((x) => x !== undefined);
  if (!isObject(v)) return v;
  return Object.fromEntries(Object.entries(v).filter(([k]) => k !== '__proto__').map(([k, x]) => [k, scrub(x)]).filter(([, x]) => x !== undefined));
}
// scrub に加えて、見本 like が文字列でない項目（数・する/しない）に文字列や入れ物が来ていれば取り除く。
// 数と真偽値の違いは残す（前の版の値は、読む時の移行が直す）
export function scrubLike(v, like) {
  const out = scrub(isObject(v) ? v : {});
  for (const [k, x] of Object.entries(out)) {
    const t = like[k];
    if ((typeof t === 'number' || typeof t === 'boolean') && x !== null && typeof x !== 'number' && typeof x !== 'boolean') delete out[k];
  }
  return out;
}
// お題 1 問の形が正しいか（自作のお題は、復元ファイルや同期からも来る）
export function validPuzzle(P) {
  const count = (v) => v === undefined || (Number.isInteger(v) && v >= 0);
  return isObject(P) && Number.isInteger(P.m) && count(P.c) && count(P.k) && typeof P.g === 'string' && /^(all|chain\d+|clear\d+)$/.test(P.g)
    && Object.values(P).every((v) => typeof v !== 'string' || safeString(v));
}
