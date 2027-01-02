// ニューラルネットCPUの学習の進め方の値
export const IMITATE_UPDATES = 900; // 基礎の学習（まね・dagger・distill の 3 段）の更新回数。超えたら自己対戦／他CPU対戦へ進む
export const EVAL_GAMES = 2; // 強さを測る試合数
export const VARY_MAX = 16; // 強さを測る間隔が可変の時、広げる上限（指定の何倍まで）
export const FOE_CUSTOM = 4; // 対戦相手に選べる「カスタム」の CPU の数（CPU1〜4）
// 学習の試合の設定
export const GAME = { size: 12, dens: 25, players: 4, control: 'watch', time: 60, endFill: 80, countdown: 0, spawn: 400 };
