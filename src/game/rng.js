// ゲームの進み方に関わる乱数（盤面・湧き上がる場所・サイコロの向き・CPU・技など）。xorshift32
// 見た目や音だけの乱数（花火・粒・揺れ・曲選び）は Math.random のまま。分けておくと、種を決めれば同じゲームを再現できる（テスト用）
let rngState = (1 + Math.floor(Math.random() * 0x7ffffffe)) | 0;
// 0 以上 1 未満の乱数。xorshift32（種が同じなら同じ並びになる）
export function rand() { let s = rngState; s ^= s << 13; s ^= s >>> 17; s ^= s << 5; rngState = s; return (s >>> 0) / 4294967296; }
// 種を決める（再現テスト・評価用。0 は使えないので 1 にする）
export const seedRandom = (seed) => { rngState = (seed | 0) || 1; };
// PureScript（ゲームの進行）に種を渡し、引いた後の種を受け取る
export const randomState = () => rngState;
export const setRandomState = (s) => { rngState = s; }; // 乱数の状態を戻す（再生で使う）
