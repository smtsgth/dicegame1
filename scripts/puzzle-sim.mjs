// お題を作る・確かめるスクリプト用のルールシミュレーターの窓口。中身は PureScript（purs/src/PuzzleSim.purs）
// 先に cd purs && npx spago build（または npm run build）で purs/output を作っておく
// 盤面：size（広さ）・cx/cz（生き物の位置）・cell・x/z/o/s/ch（サイコロごと）・sunk・maxChain・ones・moved
import * as P from '../purs/output/PuzzleSim/index.js';

// 24通りの向き { t: 上, n: 奥, … }
export const ORIENT = P.orient;
// 上の目と奥の目から向きの番号（無ければ undefined）
export const orientOf = (t, n) => P.orientOfJs(t)(n) ?? undefined;
// 盤面を作る：広さ N・始めの位置 [x, z]・サイコロ [[x, z, 向き], …]
export const makeState = (N, start, dice) => P.makeState(N)(start)(dice);
// 手を打つ（できなければ null）。盤面は書き換えず、新しい盤面を返す
// やり方の文字は Mode（PureScript の値）へ一度だけ直しておく
const MODE = Object.fromEntries(['normal', 'special', 'jump', 'flip'].map((m) => [m, P.parseMode(m)]));
const actFn = P.actAtModeFnJs;
export const act = (S, dir, mode = 'normal', dist = 2) => actFn(S, S.cx, S.cz, dir, MODE[mode] ?? P.parseMode(mode), dist);
// 生き物が (cx, cz) にいるとして手を打つ（{ ...S, cx, cz } を作らずに済む）
export const actAt = (S, cx, cz, dir, mode = 'normal', dist = 2) => actFn(S, cx, cz, dir, MODE[mode] ?? P.parseMode(mode), dist);
// 難易度ごとに使える手 [[やり方, 距離], …]
export const MOVESETS = Object.fromEntries(Object.entries(P.movesets).map(([k, v]) => [k, v.map((m) => [m.mode, m.dist])]));
// サイコロの並びのキー・全部沈んだか
export const diceKey = P.diceKey;
export const allSunk = P.allSunk;
