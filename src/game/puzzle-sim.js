// お題のルールシミュレーターの窓口（ブラウザでも Node でも動く）。中身は PureScript（purs/src/PuzzleSim.purs。src/ps.js に入っている）
// 盤面：size（広さ）・cx/cz（生き物の位置）・cell・x/z/o/s/ch（サイコロごと）・sunk・maxChain・ones・moved
import * as P from '../ps.js';

// 24通りの向き { t: 上, n: 奥, … }
// （nn-sim.js は、これと別にバニラ JS で書いた模擬。積む・持つ・投げるまで読める）
export const ORIENT = P.orient;
// 上の目と奥の目から向きの番号（無ければ undefined）
export const orientOf = (t, n) => P.orientOfJs(t)(n) ?? undefined;
// 盤面を作る：広さ N・始めの位置 [x, z]・サイコロ [[x, z, 向き], …]
export const makeState = (N, start, dice) => P.makeState(N)(start)(dice);
// 手を打つ（できなければ null）。盤面は書き換えず、新しい盤面を返す
// やり方の文字は Mode（PureScript の値）へ一度だけ直しておく
const MODE = Object.fromEntries(['normal', 'special', 'jump', 'flip'].map((m) => [m, P.parseMode(m)]));
// やり方の名前は番号に直して渡す（文字の比較を減らす）
const actFn = P.actAtModeFnJs;
// 手を打った後の盤面を返す（S は書き換えない）。打てない手なら null
export const act = (S, dir, mode = 'normal', dist = 2) => actFn(S, S.cx, S.cz, dir, MODE[mode] ?? P.parseMode(mode), dist);
// 生き物が (cx, cz) にいるとして手を打つ（{ ...S, cx, cz } を作らずに済む）
export const actAt = (S, cx, cz, dir, mode = 'normal', dist = 2) => actFn(S, cx, cz, dir, MODE[mode] ?? P.parseMode(mode), dist);
// 難易度ごとに使える手 [[やり方, 距離], …]
export const MOVESETS = Object.fromEntries(Object.entries(P.movesets).map(([k, v]) => [k, v.map((m) => [m.mode, m.dist])]));
// サイコロの並びのキー・全部沈んだか
export const diceKey = P.diceKey;
export const allSunk = P.allSunk; // 全部沈んだか
