// ニューラルネットCPUの学習の進め方の値
export const IMITATE_UPDATES = 900; // 基礎の学習（まね・dagger・distill の 3 段）の更新回数。超えたら自己対戦／他CPU対戦へ進む
export const EVAL_GAMES = 2; // 強さを測る試合数
export const VARY_MAX = 16; // 強さを測る間隔が可変の時、広げる上限（指定の何倍まで）
export const FOE_CUSTOM = 4; // 対戦相手に選べる「カスタム」の CPU の数（CPU1〜4）
// 学習の試合の設定
export const GAME = { size: 12, dens: 25, players: 4, control: 'watch', time: 60, endFill: 80, countdown: 0, spawn: 400 };
// 重み対抗戦
export const ARENA_SEATS = 4; // 1試合の席の数（出られる重みの数も同じ）
export const ARENA_SEED = { from: 1000, step: 7919 }; // 試合の種の付け方（どの組み合わせでも同じ種になるよう固定）
// 学習の試合
export const MAX_STEPS = 30 * 200; // 1試合の上限コマ数（1コマ＝1/30秒。200秒ぶん）。無限に続かないための保険
export const EXPLORE = { learn: 1, dagger: 0.8, best: 0.4 };
export const GAMMA = 0.97; // 割引率：先の得点ほど少し軽く見る（0.97 ＝ 1手先で 3% 減る）
