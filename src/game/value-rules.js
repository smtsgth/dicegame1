// 値 1 つの決まりの部品（何にも依存しない）。使う側は sanitize.js。どれも、合わなければ undefined（取り除く）
export const isObject = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
export const list = (v) => (Array.isArray(v) ? v : []);
export const finite = (v) => (typeof v === 'number' && Number.isFinite(v) ? v : undefined);
export const num = (lo, hi) => (v) => (finite(v) === undefined ? undefined : Math.min(hi, Math.max(lo, v))); // 数は範囲に収める
export const int = (lo, hi) => (v) => (Number.isInteger(v) ? num(lo, hi)(v) : undefined);
export const bool = (v) => (typeof v === 'boolean' ? v : undefined);
export const str = (v) => (typeof v === 'string' ? v : undefined);
export const oneOf = (...a) => (v) => (a.includes(v) ? v : undefined);
const ID = /^[\w-]{1,40}$/; // 保存した重み・成績の番号
export const id = (v) => (typeof v === 'string' && ID.test(v) ? v : undefined);
export const emptyOrId = (v) => (v === '' ? '' : id(v));
// 見本 rules にある項目だけを、決まりを通して写す（ほかの項目は捨てる）
export const pick = (v, rules) => {
  const out = {};
  if (!isObject(v)) return out;
  for (const k of Object.keys(v)) {
    if (!Object.prototype.hasOwnProperty.call(rules, k)) continue;
    const x = rules[k](v[k]);
    if (x !== undefined) out[k] = x;
  }
  return out;
};
// 今ある項目はそのままに、rules の項目だけを直す（合わないものは消す）
export const fix = (v, rules) => {
  const out = { ...v };
  for (const [k, rule] of Object.entries(rules)) {
    if (!(k in out)) continue;
    const x = rule(out[k]);
    if (x === undefined) delete out[k]; else out[k] = x;
  }
  return out;
};
