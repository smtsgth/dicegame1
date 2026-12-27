// 端末の保存場所（localStorage）で使う名前の一覧。名前を変えると、それまでの保存が読めなくなるので注意
// 読み書きは ../game/storage.js
// 名前の頭の korokoro- は、ゲームの前の名前から。変えると、前に保存した設定・成績・重みが読めなくなるので、そのままにする
export const KEYS = {
  settings: 'korokoro-settings', // 設定
  aiSaves: 'korokoro-aisaves', // CPU設定の保存枠
  compass: 'korokoro-compass', // 足元の目の見せ方
  help: 'korokoro-help', // 操作の説明を開いているか
  // お題解き
  puzzles: 'korokoro-puzzles11', // 解いた印。問題を作り直したら番号を上げる（前の問題の「解いた」印を引き継がない）
  customPuzzles: 'korokoro-pz-custom', // 自動で作ったお題
  // 成績・リプレイ
  replays: 'korokoro-replays', recordStats: 'korokoro-record-stats', ghosts: 'korokoro-ghosts',
  // ニューラルネットの学習
  nn: 'korokoro-nn', // 今の重み
  nnOld: 'korokoro-nn-old', // 古い形の重み（今の CPU では使えないので取っておくだけ）
  nnBest: 'korokoro-nn-best', // いちばん強かった重み
  nnSaves: 'korokoro-nn-saves', // 名前を付けて保存した重み
  nnOpp: 'korokoro-nn-opp', // 学習の相手
  nnBudget: 'korokoro-nn-budget', nnDepth: 'korokoro-nn-depth', // 先読みの時間上限（ミリ秒）と手数
  nnPar: 'korokoro-nn-par', nnGames: 'korokoro-nn-par-games', // 同時に回す試合の数・1回の更新に使う試合の数
};
