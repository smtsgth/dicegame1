// 小さな整数の配列を速く読む・写して書き換える（PureScript の関数を何段も呼ばずに済むように）
export const ixImpl = (a, i) => a[i];
export const set1Impl = (a, i, v) => { const b = a.slice(); b[i] = v; return b; }; // 写しを作って1か所を書き換える
export const set2Impl = (a, i, v, j, w) => { const b = a.slice(); b[i] = v; b[j] = w; return b; }; // 写しを作って2か所を書き換える
export const hasImpl = (a, k) => a.indexOf(k) >= 0; // 含んでいるか
export const ixAnyImpl = (a, i) => a[i]; // 範囲を確かめずに読む

// null を含む配列を、読んだ時に [i] を Maybe にして覚えておく形に（初めて読んだ所だけ作る。全部を先に作らない）
// 覚えておく配列は作り直さず使い回し、作るたびに変える番号（gen）で、どの配列のものか見分ける
// （別の配列の番号が付いていたら作り直すので、いくつ同時に使っても結果は同じ）
// mcVal 覚えた値、mcGen いつの思考で覚えたか、mcNext 思考の番号
let mcVal = [], mcGen = new Int32Array(0), mcNext = 0;
export const memoMaybeImpl = (just, nothing, src) => {
  // 番号が大きくなりすぎるか、盤が広くなったら作り直す
  if (mcGen.length < src.length || mcNext > 2000000000) { mcGen = new Int32Array(Math.max(src.length, mcGen.length)); mcVal = new Array(mcGen.length).fill(null); mcNext = 0; }
  return { src, gen: ++mcNext, just, nothing };
};
// i 番目を Maybe にして返す（2回目からは覚えておいたものを使う）
export const memoIxImpl = (m, i) => {
  if (mcGen[i] === m.gen) return mcVal[i]; // もう覚えていればそれを返す
  const s = m.src[i];
  const v = s == null ? m.nothing : m.just(s);
  mcGen[i] = m.gen; mcVal[i] = v;
  return v;
};
// null でないか・null でないと分かっている値をそのまま取り出す（Maybe を作らずに null を含む値を見る）
export const nonNull = (x) => x != null;
export const unNull = (x) => x; // null でないと分かっている値を、そのまま使う
// null を含む配列から、f が true のものを key(x)（0〜n-1）ごとの配列に分ける（範囲外の key は入れない。並びは元の順）
export const bucketNonNullImpl = (n, key, f, a) => {
  const out = [];
  for (let k = 0; k < n; k++) out.push([]);
  for (let i = 0; i < a.length; i++) { const x = a[i]; if (x != null && f(x)) { const k = key(x); if (k >= 0 && k < n) out[k].push(x); } }
  return out;
};
