// 画面とゲームの流れで共有する状態。複数のファイルから書き換えるので、ひとつのオブジェクト G のプロパティとして持つ
// （ほかの値は、それを持つファイルだけが書き換え、ほかのファイルは import して読む）
export const G = {
  state: 'title', // title | ready | play | pause | over
  human: null, // 操作中の生き物（観戦時は null）
  followIdx: 0, // 観戦時にカメラが追う生き物
  elapsed: 0, // 経った秒数
  level: 1,
  spawnTimer: 0, // 湧き上がりの貯まり（1 貯まるごとに 1個湧く）
  readyT: 0, // 始まるまでの残り秒数（カウントダウン）
  fill: 0, // 盤面の埋まり具合（0〜1）
  shake: 0, // 画面の揺れ
  tut: null, // チュートリアル中の状態
  pz: null, // お題解き中の状態
  diceMesh: null, boardGroup: null, scenery: null, // 盤面の描画物（サイコロ全部・盤・景色）
  training: false, // 画面を描かない対戦学習中（src/app/train.js）
  fitD: 0, // チュートリアル・お題で全部が収まる視点の距離
};
