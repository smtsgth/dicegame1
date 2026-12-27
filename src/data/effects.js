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
