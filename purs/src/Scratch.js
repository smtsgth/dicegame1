// 思考の作業用の配列（印・評価の覚え書き・行けるマスの印）を、考えるたびに作り直さず使い回す。
// 印の番号（stamp）は増え続けるので、前の思考で付けた印と混ざらない（中身を消す必要がない）。
// 盤面の大きさが変わった時と、番号が大きくなりすぎた時だけ作り直す。
let buf = null;

export const takeImpl = (cells) => () => {
  if (!buf || buf.cells !== cells || buf.stamp > 2000000000) {
    buf = { cells, stamp: 0, seen: new Int32Array(cells * 36), memo: new Int32Array(cells * 6), memoV: new Float64Array(cells * 6), cell: new Int32Array(cells) };
  }
  return buf;
};

export const lastStamp = (b) => () => b.stamp;

export const setStamp = (b) => (s) => () => { b.stamp = s; };

export const coerce = (b) => b;
