// 画面とゲームの流れで共有する状態。複数のファイルから書き換えるので、ひとつのオブジェクト G のプロパティとして持つ
// （ほかの値は、それを持つファイルだけが書き換え、ほかのファイルは import して読む）
export const G = {
  state: 'title', // 画面の状態：title タイトル／ready カウントダウン中／play 試合中／pause 一時停止／over 終了
  replayKeep: null, // 再生の間、遊ぶ前の設定を覚えておく（保存する時はこちら）
  human: null, // 操作中の生き物（観戦時は null）
  followIdx: 0, // 観戦時にカメラが追う生き物
  elapsed: 0, // 経った秒数
  level: 1, // 難しさの段階（時間が経つほど上がり、湧き上がりが速くなる）
  spawnTimer: 0, // 湧き上がりの貯まり（1 貯まるごとに 1個湧く）
  readyT: 0, // 始まるまでの残り秒数（カウントダウン）
  fill: 0, // 盤面の埋まり具合（0〜1）
  shake: 0, // 画面の揺れ
  tut: null, // チュートリアル中の状態
  pz: null, // お題解き中の状態
  // diceMesh：全サイコロを1回の描画でまとめて描く入れ物（InstancedMesh）／boardGroup：盤の描画物／scenery：まわりの景色
  diceMesh: null, boardGroup: null, scenery: null, // 盤面の描画物（サイコロ全部・盤・景色）
  training: false, // 画面を描かない対戦学習中（src/app/train.js）
  fitD: 0, // 視点がこれより近づかない距離（ふつうは盤面全体が収まる距離）
};
// 盤面が動いている場面か（試合中と、タイトル画面の後ろの対戦）
export const live = () => G.state === 'play' || G.state === 'title';
