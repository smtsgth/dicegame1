// 小さな整数の配列を速く読む・写して書き換える（PureScript の関数を何段も呼ばずに済むように）
export const ixImpl = (a, i) => a[i];
export const set1Impl = (a, i, v) => { const b = a.slice(); b[i] = v; return b; };
export const set2Impl = (a, i, v, j, w) => { const b = a.slice(); b[i] = v; b[j] = w; return b; };
export const hasImpl = (a, k) => a.indexOf(k) >= 0;
