// 思考の作業用の配列（印・評価の覚え書き・行けるマスの印）を、考えるたびに作り直さず使い回す。
// 印の番号（stamp）は増え続けるので、前の思考で付けた印と混ざらない（中身を消す必要がない）。
// 盤面が今の配列より大きくなった時と、番号が大きくなりすぎた時だけ作り直す。
let buf = null;

// 広さ cells の置き場。盤が広くなった時だけ作り直す
export const takeImpl = (cells) => () => {
  // 今の配列で足りるなら盤面の大きさが変わっても使い回す（添字はマスの数の範囲に収まり、印の番号は増え続けるので混ざらない）
  if (!buf || buf.cells < cells || buf.stamp > 2000000000) {
    buf = { cells, stamp: 0, seen: new Int32Array(cells * 36), memo: new Int32Array(cells * 6), memoV: new Float64Array(cells * 6), cell: new Int32Array(cells) };
  }
  return buf;
};

export const lastStamp = (b) => () => b.stamp; // 最後の印の番号

export const setStamp = (b) => (s) => () => { b.stamp = s; }; // 印の番号を書く

export const coerce = (b) => b; // 型だけを変える

// 転がし方の探索から呼ぶ（引数をまとめて受け取る形）。
// 印 seen[i] が s ならそのまま true、違えば s を付けて false（「調べ済みか見て、まだなら印を付ける」）
export const testSetImpl = (b, i, s) => { if (b.seen[i] === s) return true; b.seen[i] = s; return false; };
// 評価の覚え書きがあるか・その値・書き込み（書いた値をそのまま返す）
export const memoHasImpl = (b, i, s) => b.memo[i] === s;
export const memoReadImpl = (b, i) => b.memoV[i]; // 覚えた値を読む
export const memoPutImpl = (b, i, s, v) => { b.memo[i] = s; b.memoV[i] = v; return v; }; // 値を覚える（印 s が、いつ覚えたか）
// 行けるマスの印 cell[i] が s か / 印 s を付けて v をそのまま返す
export const cellHasImpl = (b, i, s) => b.cell[i] === s;
export const cellMarkImpl = (b, i, s, v) => { b.cell[i] = s; return v; }; // マスに印を付けて、v を返す

// 評価で同じ目の塊を数えるときの「調べたマス」の印（1回数えるごとに印の番号を変える）。
// 塊を数えている途中で別の塊を数えることはないので、1つを使い回す
let fl = null, fstamp = 0;
// 塊をたどり始める：新しい印の番号を返す
export const floodBeginImpl = (cells) => {
  if (!fl || fl.length < cells || fstamp > 2000000000) { fl = new Int32Array(Math.max(1, cells)); fstamp = 0; }
  return ++fstamp;
};
export const floodTestSetImpl = (i, s) => { if (fl[i] === s) return true; fl[i] = s; return false; }; // 印があれば true。無ければ付けて false

// 作業用の配列を受け取る（ST の外から。take と同じ配列）・新しい印の番号を受け取る（番号を1つ進める）
export const bufForImpl = (cells) => takeImpl(cells)();
export const freshStampImpl = (b) => ++b.stamp; // 新しい印の番号
