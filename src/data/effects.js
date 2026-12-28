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

// ---- 演出ごとの動きの数値（動かすのは ../fx.js） ----
// 光の粒：drag・homeDrag・driftDrag 空気で遅くなる強さ（ふつう・得点の光・飛び始めの漂い）／floor 床の高さ、bounce 床で跳ね返る割合
//   shrink 消える時に残る大きさの割合／fade 早めに薄くし始める倍率／blink またたき [明るさの底, 幅, 速さ]
//   trailRate 1コマに尾を残す確率（小さい粒・ふつう）
export const SPARK = { drag: 1.6, homeDrag: 4, driftDrag: 3, floor: 0.02, bounce: 0.4, shrink: 0.5, fade: 1.8, blink: [0.75, 0.25, 40], trailRate: { tiny: 0.35, big: 0.9 } };
// 尾として残る粒：jitter 散らばる速さの幅／大きさ（小さい粒・ふつう）／life 続く秒／grav 重さ
export const TRAIL = { jitter: 0.3, size: { tiny: 0.12, big: 0.2 }, life: [0.35, 0.2], grav: -0.5 };
// 花火の打ち上げ：drift 横へのぶれ／climb・slow 高さ1あたりの、上がる速さと重さ／life はじけるまでの秒。はじけた粒：burstLife 続く秒・burstGrav 重さ
export const ROCKET = { drift: 1.2, climb: 1.5, slow: 1.2, life: [0.55, 0.15], burstLife: [1.1, 0.5], burstGrav: -1.2 };
// 得点の光の飛び出し方：y 出る高さ／out 横へ・up 上への速さ／size 大きさ／life 続く秒の上限／wait 向かい始めるまでの秒
export const HOMING_START = { y: 0.3, out: 3, up: [3, 2], size: 0.42, life: 3, wait: [0.25, 0.25] };
export const BURST = { speed: [0.4, 0.8], up: 1, size: [0.6, 0.8], life: [0.6, 0.7], grav: -4 }; // 四方へ散る粒：speed・size は呼ぶ側の値に掛ける倍率
export const RISE = { area: 0.9, drift: 0.2, up: [0.8, 1.2], size: [0.22, 0.2], life: 1, grav: 0.5 }; // 沈むサイコロから昇る粒：area 出る広さ／drift 横のぶれ
export const SHARD_SPREAD = 0.7; // 消える時のかけらの飛び散る勢い（紙吹雪を 1 として）
// 紙吹雪の横への速さの割合・始めの角度の幅・ゆれの速さ・消える前に縮み始める速さ（2 なら最後の 1/2 秒）
export const BIT_MOVE = { side: 0.6, angle: 6, swayRate: 5, shrink: 2 };
export const BIT_SIZE = [0.1, 0.1, 0.02]; // 紙吹雪1枚の大きさ
// 広がる輪：from 始めの大きさ／ease 速く広がってゆっくり止まる強さ
export const RING = { from: 0.1, ease: 3 };
// 光の板（f は 0〜1 の進み）：beam 立ちのぼる柱、star きらめき、spread 足元に広がる円、ground 地面の光
//   beam … thin 細くなる割合・grow 始めの高さの割合・rise 伸びる速さ・fade 消え始める速さ・alpha 濃さ
export const GLOW = {
  spin: 3, // きらめきの回る速さの幅
  beam: { thin: 0.6, grow: 0.4, rise: 4, fade: 2, alpha: 0.6 },
  star: { swell: 1.1, min: 0.01, fade: 0.5 },
  spread: { from: 0.15, alpha: 0.75 },
  ground: { from: 0.6, grow: 0.6, alpha: 0.5 },
};
export const DUST_LOOK = { y: 0.05, turn: 0.5, from: 0.6, grow: 1.4, alpha: 0.8 }; // 土ぼこり：出る高さ・向きのばらつき・始めの大きさ・ふくらむ量・濃さ

// ---- 消えた組の足元の光と輪、得点の光（出すのは ../app/match.js） ----
//   輪の広さ＝消えた並びの広がり×wide＋add＋連鎖の数×chain。y 上の面からの高さ、life 続く秒、alpha 濃さ（省略は輪の標準）
export const GROUND_FX = {
  calm: { y: 0.04, wide: 0.6, add: 0.9, chain: 0, life: 0.35, alpha: 0.5 }, // 控えめ：小さく・短く・薄く
  glow: { y: 0.04, add: 1.2, scale: 1.8, life: 0.9 },
  rings: [{ y: 0.04, wide: 1, add: 1.6, chain: 0.35, life: 0.8 }, { y: 0.05, wide: 1, add: 1.1, chain: 0.25, life: 0.5, white: true }],
  chain: { y: 0.08, wide: 0.7, add: 1.6, chain: 0.5, life: 1.1 }, // 2連鎖から足す輪
  homing: { base: 4, chain: 2, max: 16 }, // 生き物へ飛ぶ光の数：base＋消した数＋連鎖の数×chain（max まで）
};
export const WHITE_SPARKS = { share: 3, speed: 2, size: 0.25 }; // 目の色の粒に混ぜる白い粒：色の粒の share 分の1
export const VANISH_FX = { y: 0.1, shards: 5, star: [1.2, 0.35] }; // サイコロが沈みきった時のかけらの数と、きらめき [大きさ, 秒]
export const SPAWN_FX = { y: 0.05, spread: [1.3, 0.3], beam: [2.2, 0.45, 0.6], vol: 0.6 }; // サイコロが湧く時：足元の光 [広さ, 秒]、光の柱 [高さ, 秒, 太さ]、音の大きさ
// 連鎖の文字を画面の中央に出す時の大きさ（ふつう・控えめ）と、他の生き物の連鎖でも出す音量の境目
export const CHAIN_TEXT = { big: 0.72, calm: 0.5, near: 0.5, otherVol: 0.4 };
export const HEARING = { full: 1.15, range: 18, near: 0.05 }; // 遠くの音と演出：full−距離÷range（1まで）。near より小さい所では派手な演出を省く
