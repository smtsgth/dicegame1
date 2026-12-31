// 端末の保存場所（localStorage）で使う名前の一覧。名前を変えると、それまでの保存が読めなくなるので注意
// 読み書きは ../game/storage.js
// 名前の頭は PREFIX。アプリケーションの名前（app.js）とは関係がないので、そちらを変えてもここは変えない
export const PREFIX = 'dicegame-';
// 前の版で使っていた頭。この頭で残っている記録は、開いた時に今の名前へ移す（../game/storage.js の moveOldKeys）
export const OLD_PREFIX = 'korokoro-';
export const KEYS = {
  deleted: `${PREFIX}deleted-records`, // 消した成績の番号
  gistBase: `${PREFIX}gist-base`, // 最後に同期した設定（どちら側が変わったかを見分ける）
  settings: `${PREFIX}settings`, // 設定
  aiSaves: `${PREFIX}aisaves`, // CPU設定の保存枠
  compass: `${PREFIX}compass`, // 足元の目の見せ方
  help: `${PREFIX}help`, // 操作の説明を開いているか
  // お題解き
  puzzles: `${PREFIX}puzzles11`, // 解いた印。問題を作り直したら番号を上げる（前の問題の「解いた」印を引き継がない）
  customPuzzles: `${PREFIX}pz-custom`, // 自動で作ったお題
  // 成績・リプレイ
  replays: `${PREFIX}replays`, recordStats: `${PREFIX}record-stats`, ghosts: `${PREFIX}ghosts`,
  // ニューラルネットの学習
  nn: `${PREFIX}nn`, // 今の重み
  gist: `${PREFIX}gist`, // Gist の接続（アクセストークンと Gist の番号）。保存ファイルや Gist には入れない
  nnOld: `${PREFIX}nn-old`, // 古い形の重み（今の CPU では使えないので取っておくだけ）
  nnBest: `${PREFIX}nn-best`, // いちばん強かった重み
  nnSaves: `${PREFIX}nn-saves`, // 名前を付けて保存した重み
  nnOpp: `${PREFIX}nn-opp`, // 学習の相手
  nnEval: `${PREFIX}nn-eval`, // 学習中に強さを測る間隔
  nnBudget: `${PREFIX}nn-budget`, nnDepth: `${PREFIX}nn-depth`, // 先読みの時間上限（ミリ秒）と手数
  nnPar: `${PREFIX}nn-par`, nnGames: `${PREFIX}nn-par-games`, // 同時に回す試合の数・1回の更新に使う試合の数
};
