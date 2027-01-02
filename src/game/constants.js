// ゲームの決まった値（速さ・方向・色・人数の上限）。時間の単位はすべて秒
// 転がし・押し・跳び・歩きの速さ（1.5倍速）
export const ACT_SPEED = 1.5;
export const ROLL_TIME = 0.2 / ACT_SPEED; // 転がす時間（秒）
export const SLIDE_TIME = 0.18 / ACT_SPEED; // サイコロが滑る時間
export const WALK_TIME = 0.16 / ACT_SPEED; // 1歩の時間
export const JUMP_TIME = 0.34 / ACT_SPEED; // 跳ぶ時間
export const HOP_TIME = 0.22 / ACT_SPEED; // 飛び降りる時間
// 沈む・湧き上がるのにかかる時間の標準（設定で変えられる。settings.sinkTime / riseTime）
export const SINK_TIME = 1.0;
export const RISE_TIME = 0.875; // 湧き上がる時間の初期値（秒）
export const FLIP_TIME = 0.46 / ACT_SPEED;     // サイコロごとジャンプの時間

// 方向 0〜3 ＝ 奥（-z）・右（+x）・手前（+z）・左（-x）の、x と z の増分
export const DIRS = [[0, -1], [1, 0], [0, 1], [-1, 0]];
// 同じ表を x と z に分けたもの（たくさん調べる先読み用）
export const DX = DIRS.map((d) => d[0]), DZ = DIRS.map((d) => d[1]);
// サイコロの目の色（1〜6）
export const PIP_COLORS = { 1: '#e2403a', 2: '#f08a24', 3: '#d7b20f', 4: '#3aa856', 5: '#2f7fd6', 6: '#8a4fd0' };
export const MAX_PLAYERS = 32; // 同時に遊べる生き物の上限（人間＋CPU）
// SLOT_COLORS：生き物ごとの色（16 色は固定、17 人目以降は色相をずらして作る）
export const SLOT_COLORS = ['#ff5e7a', '#4fb3ff', '#5ed67a', '#ffc83d', '#b07cff', '#ff8a3d', '#3de0d0', '#ff7ad9',
  '#a3e048', '#7a8cff', '#e0b070', '#ff4d4d', '#40a0a0', '#c070ff', '#90c0ff', '#f0f070',
  // 17人目からは色相をずらして作る
  ...Array.from({ length: 16 }, (_, k) => `hsl(${Math.round((k * 137.5 + 20) % 360)}, ${k % 2 ? 60 : 80}%, ${k % 3 ? 58 : 68}%)`)];
export const HOLD_Y = 1.25; // 頭の上に持つ高さ（足元から）
export const COUNT_STEP = 0.4; // カウントダウン1つの長さ（秒）

// 動きのなめらかさ（0〜1 の t を、始めと終わりがゆっくりな 0〜1 に）
// 3次のなめらかな補間（smoothstep）。t=0 と t=1 の傾きが 0 で、動きの始まりと終わりがやわらかい
export const ease = (t) => t * t * (3 - 2 * t);
