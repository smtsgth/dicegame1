// 小さな整数の配列を速く読む・写して書き換える（PureScript の関数を何段も呼ばずに済むように）
export const ixImpl = (a, i) => a[i];
export const set1Impl = (a, i, v) => { const b = a.slice(); b[i] = v; return b; };
export const set2Impl = (a, i, v, j, w) => { const b = a.slice(); b[i] = v; b[j] = w; return b; };
export const hasImpl = (a, k) => a.indexOf(k) >= 0;
export const ixAnyImpl = (a, i) => a[i];

// null を含む配列から、null でなく、f が true のものだけ
export const filterNonNullImpl = (f, a) => {
  const out = [];
  for (let i = 0; i < a.length; i++) { const x = a[i]; if (x != null && f(x)) out.push(x); }
  return out;
};
// null を含む配列の [i] を Maybe にして返す関数（初めて読んだ時に作って覚えておく。毎回作らない）
export const memoMaybeImpl = (just, nothing, src) => {
  const cache = new Array(src.length);
  return (i) => {
    let v = cache[i];
    if (v === undefined) { const s = src[i]; v = cache[i] = s == null ? nothing : just(s); }
    return v;
  };
};
// null を含む配列を Maybe の配列に（toMaybe を1つずつ呼ぶより速い）
export const toMaybesImpl = (just, nothing, a) => {
  const out = new Array(a.length);
  for (let i = 0; i < a.length; i++) { const x = a[i]; out[i] = x == null ? nothing : just(x); }
  return out;
};
