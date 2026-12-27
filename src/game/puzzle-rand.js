// お題の自動作成で使う乱数。ゲームの乱数（rng.js）とは別に持ち、種を固定すればいつ作っても同じ問題になる
// 線形合同法
let seed = 20261209;
export const setSeed = (n) => { seed = (n >>> 0) || 1; }; // 乱数の種（0 は使わない）
export const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; }; // 0 以上 1 未満（線形合同法。種が同じなら、作られる問題も同じ）
export const ri = (a, b) => a + Math.floor(rnd() * (b - a + 1)); // a 以上 b 以下の整数
// 並び a から1つ選ぶ
export const pick = (a) => a[ri(0, a.length - 1)];
// 並び a をその場で混ぜて返す
export const shuffle = (a) => { for (let i = a.length - 1; i > 0; i--) { const j = ri(0, i); [a[i], a[j]] = [a[j], a[i]]; } return a; };
