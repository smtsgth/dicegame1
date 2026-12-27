// 演出（光の粒・紙吹雪・花火・土ぼこりなど）の数と色。動かすのは ../fx.js

export const MAX_SPARKS = 3000; // 光の粒の上限
export const MAX_BITS = 700; // 紙吹雪の上限
// まとめて描く入れ物に入る数（輪・地面の光・きらめき・光の柱・土ぼこり）
export const POOL_CAP = { ring: 256, ground: 256, star: 512, beam: 256, dust: 512 };

// 紙吹雪の色
export const CONFETTI_COLORS = [0xff5e7a, 0xffd34d, 0x5ed67a, 0x4fb3ff, 0xb07cff, 0xff9a3d];
export const SHARD_COLORS = [0xffffff, 0xfff6e0]; // 消える時のかけら（これにサイコロの目の色を足す）
// 着地した時の土ぼこりの色
export const DUST_COLOR = 0xf2ead8;
// 花火：打ち上がる粒の色と大きさ。はじけた時は n 個を球状に散らし、whiteEvery 個に1個は白、tailEvery 個に1個は尾を引く
export const FIREWORK = { rocket: 0xfff2c0, rocketSize: 0.4, n: 70, speed: [3.2, 0.6], size: 0.3, whiteEvery: 5, tailEvery: 3, flash: [3.2, 0.45] }; // speed：[最低, 乱数で足す幅]、flash：[光の大きさ, 秒]
// 得点の光：向かう先の高さ（足元から）、近づく加速、着いたとみなす距離、着いた時のきらめき [大きさ, 秒]
export const HOMING = { y: 0.6, acc: 40, reach: 0.35, flash: [1.1, 0.3] };
// 連鎖の時の二重めの輪の色と、花火の色（1つめはサイコロの目の色）
export const CHAIN_RING = 0xffe27a, FIREWORK_COLORS = [0xffe27a, 0xff7aa8, 0x7ad8ff, 0xb68cff, 0x8cff9e];
// 連鎖した時の画面のひかり：4連鎖からは金色
export const CHAIN_FLASH = { big: 'rgba(255,230,120,.55)', small: 'rgba(255,255,255,.4)' };
// サイコロが湧く時の光の柱の色
export const SPAWN_BEAM = 0xcfe8ff;

// ---- 光の絵（作るのは ../gfx/fx-textures.js。白で描き、色は出す時に付ける） ----
// stops：[中心（柱は下）からの割合, 不透明度]。間はなめらかにつなぐ
export const GLOW_STOPS = [[0, 1], [0.25, 0.55], [1, 0]]; // 丸い光
export const BEAM_TEX = { stops: [[0, 1], [0.5, 0.35], [1, 0]], lines: { count: 14, alpha: [0.15, 0.25], width: [2, 4] } }; // 光の柱と、縦の筋（[最低, 乱数で足す幅]）
// 十字のきらめき：真ん中の玉の半径と、重ねる細長い光 [太さ, 長さ, 角度]
export const STAR_TEX = { core: 22, rays: [[5, 62, 0], [5, 62, Math.PI / 2], [3, 36, Math.PI / 4], [3, 36, -Math.PI / 4]] };

// ---- 粒の動き（[最低, 乱数で足す幅]） ----
// 紙吹雪・かけら：gravity 重さ／drag 空気で遅くなる強さ／maxFall 落ちる速さの上限／sway 左右のゆれの幅／life 続く秒／scale 大きさ
export const BITS = { gravity: 6, drag: 1.8, maxFall: 1.6, sway: 0.6, up: [4, 4], out: [1.5, 3], spin: [6, 10], life: [2.5, 1], scale: [0.8, 0.8] };
export const DUST = { life: 0.45, out: 1.2, up: [0.4, 0.4], from: 0.25, drag: 5 }; // 土ぼこり：続く秒・外へ・上への速さ・出る所の半径・遅くなる強さ

// ---- サイコロが消える時の演出（出すのは ../app/match.js。連鎖が1つ増えるごとに大きくする量は chain） ----
export const CLEAR_FX = {
  // 1個あたりの光の粒：全体 total 個をサイコロの数で分け、min〜max に収める。calm は演出を「控えめ」にした時
  sparks: { total: 260, min: 4, max: 16, speed: 3, chain: 0.5, size: 0.4 }, calmSparks: { total: 80, min: 2, max: 6, speed: 2, chain: 0, size: 0.3 },
  beam: { height: 2.5, chainHeight: 0.8, life: 0.9, chainLife: 0.1, radius: 0.62 }, // 光の柱
  star: { size: 1.3, chain: 0.15, life: 0.45, delay: 45 }, // 十字のきらめき。delay：隣のサイコロとの時間のずれ（ミリ秒）
  confetti: { count: 40, chain: 15, spread: 0.1, from: 3 }, // 連鎖の紙吹雪：from 連鎖から
  big: { dice: 6, confetti: 30, shake: 0.1 }, // 連鎖でなくても、この数以上を一度に消したら紙吹雪と揺れ
  fireworks: { max: 6, gap: 180, height: 4, chain: 0.5 }, // 花火：数の上限・打ち上げの間（ミリ秒）・高さ
};
