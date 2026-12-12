// お題を作る・確かめるスクリプト用のルールシミュレーター。中身は PureScript（purs/src/PuzzleSim.purs）
// 先に cd purs && npx spago build（または npm run build）で purs/output を作っておく
import * as P from '../purs/output/PuzzleSim/index.js';

// 24通りの向き { t: 上, n: 奥, … }
export const ORIENT = P.orient;
// 上の目と奥の目から向きの番号（無ければ undefined）
export const orientOf = (t, n) => P.orientOfJs(t)(n) ?? undefined;
// 盤面を作る：広さ N・始めの位置 [x, z]・サイコロ [[x, z, 向き], …]
// （PureScript の盤面は広さを size に持つ。スクリプトが読む N も付けておく）
const withN = (S) => { if (S) S.N = S.size; return S; };
export const makeState = (N, start, dice) => withN(P.makeState(N)(start)(dice));
// 手を打つ（できなければ null）。盤面は書き換えず、新しい盤面を返す
export const act = (S, dir, mode = 'normal', dist = 2) => withN(P.actJs(S)(dir)(mode)(dist));
// 難易度ごとに使える手 [[やり方, 距離], …]
export const MOVESETS = Object.fromEntries(Object.entries(P.movesets).map(([k, v]) => [k, v.map((m) => [m.mode, m.dist])]));
// サイコロの並びのキー・全部沈んだか
export const diceKey = P.diceKey;
export const allSunk = P.allSunk;
