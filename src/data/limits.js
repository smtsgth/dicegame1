// 端末に残せる数の上限。保存する所と、ほかの端末の記録を合わせる所（../app/transfer.js）で同じ値を使う
export const MAX_SAVES = 16; // 名前を付けて保存する重み
export const MAX_CUSTOM = 100; // 自動で作ったお題
export const MAX_GHOSTS = 12; // ゴースト（自己ベストの動き）
export const MAX_DELETED = 500; // 消した成績の番号（同期で戻ってこないようにする）
export const MAX_COUNTED = 500; // 通算に数えた試合の番号（合わせる時に二重に数えないようにする）
export const MAX_FOES = 7; // 学習の対戦相手の数の上限（自分と合わせて 8 体）
export const CPU_SAVES = 8, CPU_SAVE_NAME = 16; // CPU設定の保存枠の数と、名前の長さ
export const WEIGHT_NAME = 12; // 保存する重みの名前の長さ（読み込む時は、少し長くても受け付ける：WEIGHT_NAME_LOOSE）
export const WEIGHT_NAME_LOOSE = 40;
export const HIST_KEPT = 300, EVALS_KEPT = 100; // 端末に残す学習の記録（得点・強さの測定）
export const OLD_WEIGHTS_KEPT = 20; // 取っておく古い形の重み
export const RANK_ROWS = 20; // 成績の得点順の一覧に出す件数
export const REPLAY_LINK_MAX = 12000; // 共有リンクの長さ
// 学習の画面の値の範囲 [下限, 上限]
export const TRAIN_RANGES = {
  par: [1, 8], // 同時に回す試合の数
  games: [4, 32], // 1回の更新に使う試合の数（下限の倍数）
  every: [1, 100], // 強さを測る間隔（更新の回数）
  budget: [0, 50], // 先読みの時間の上限（ミリ秒）
  depth: [0, 10], // 先読みの手数
};
// 設定のつまみの範囲 [下限, 上限]。画面（index.html の min・max）と同じ値（tests/limits.mjs が確かめる）
export const SETTING_RANGES = {
  size: [8, 100], dens: [10, 100], endFill: [50, 100], players: [1, 32], time: [0, 10800], countdown: [0, 10],
  maxStack: [1, 10], climb: [1, 10], pushMax: [1, 10], jump1H: [1, 10], throwMax: [1, 20],
  spawn: [0, 5000], riseTime: [0, 60], sinkTime: [0.125, 60], chainRate: [0, 50], bgmVol: [0, 100], seVol: [0, 100],
};
export const PART_VOL = [0, 200]; // 声部ごとの音量（%）
// 保存値の点検で、つまみより広く認めるもの（チュートリアルやお題は、つまみに無い値を使う）
export const LOOSE_RANGES = { size: [4, 100], dens: [0, 100], endFill: [1, 100] };

// v を範囲 [lo, hi] に収める
export const clamp = (v, [lo, hi]) => Math.max(lo, Math.min(hi, v));
// 成績（決まりは ../app/records.js）
export const MAX_RECORDS = 100;    // 新しい順に残す件数
export const KEEP_RECENT = 8;      // 新しい順にリプレイを残す件数
export const KEEP_BEST = 10;       // 自分の得点が高い順にリプレイを残す件数
export const KEEP_WATCH = 3;       // CPUだけの試合で、1位の得点が高い順にリプレイを残す件数
