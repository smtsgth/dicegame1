// 盤の外の景色のデータ：空・地面・草・花・岩・丘・木の、色と大きさと数。作るのは ../scenery.js と ../gfx/scenery-〜.js
// [小, 大] と書いた値は、その間の乱数（置くたびに変わる）。長さの 1 はサイコロ1マスぶん。画質で変わる数は display.js の SCENERY_LEVELS

export const GROUND_Y = -1.2; // 地面の高さ

// 空の色：真上・水平線の少し上・水平線の下
export const SKY = { radius: 180, top: 0x4f9be0, mid: 0xa9d6f5, bot: 0xe3f1ea };

// 地面の絵：下地の色に、土と草のむら（spots）・細かい草の筋（strokes）・小石を重ねる
export const GROUND_TEX = {
  size: 1024, base: '#4f7a35',
  spots: { count: 260, r: [20, 110], alpha: 0.35, soil: '120,96,60', soilRate: 0.18, grass: ['70,110,45', '95,135,55'] }, // soilRate：土の色にする割合
  // 草の筋：割合の上限 upTo までをその色 rgb・濃さ alpha で描く
  strokes: { count: 26000, len: [3, 11], width: [0.6, 1.6], kinds: [
    { upTo: 0.3, rgb: '40,70,25', alpha: [0.3, 0.7] }, { upTo: 0.8, rgb: '90,140,55', alpha: [0.3, 0.7] }, { upTo: Infinity, rgb: '160,190,90', alpha: [0.3, 0.6] },
  ] },
  pebbles: { count: 500, rgb: [[120, 170], [110, 150], [90, 120]], alpha: 0.6, r: [0.6, 2] },
};
export const GROUND_DISC = 170; // 地面の円の半径
// 遠くの丘：つぶれた球を円く並べる。dist 盤からの距離、flat 縦のつぶし方、sink 地面に埋める深さ
// round・rings 球の横と縦の分け方（地面から上の半分だけを作る）
export const HILLS = { count: 10, round: 16, rings: 5, color: 0x5f8f4a, dist: [110, 140], radius: [26, 42], flat: [0.25, 0.45], sink: 3 };

// 草：midWidth 真ん中の太さの割合、bend 先の反り、根元と先の色、1本ごとの色のずれ（hsl の h・s・l）、風の揺れ
export const GRASS = {
  width: 0.08, height: 0.5, midWidth: 0.55, bend: 0.08, root: 0x2c4a1c, tip: 0x9cc45a, wind: 0.12,
  near: 0.85, nearDist: 10, // 8割半は、よく見える盤のすぐ近く（端から 10 マスまで）に生やす
  tilt: [-0.25, 0.25], wide: [0.8, 1.4], tall: [0.6, 1.5], h: [0.2, 0.3], s: [0.4, 0.6], l: [0.65, 1.0],
};
export const CELLS = { grass: 8, leaves: 5, flowers: 5 }; // 一辺をこの数の区画に分け、画面に映る区画だけを描く
export const SCENERY_EDGE = { board: 0.7, wide: 34 }; // 盤の端（台を含む）の幅と、そこから外へ景色を置く広さ
// 花：白・黄・ピンク・紫・橙。y は草の上に出る高さ
export const FLOWERS = { radius: 0.07, y: 0.42, wind: 0.05, tilt: [-0.3, 0.3], size: [0.7, 1.3], colors: [0xffffff, 0xfff27a, 0xff9ec4, 0xb9a6ff, 0xffb14d] };
// 岩：横・縦・奥行きの伸び縮みと、地面に埋める割合
export const ROCKS = { color: 0x8d8a82, size: [0.25, 1.1], sx: [0.8, 1.5], sy: [0.5, 0.9], sz: [0.8, 1.4], lift: 0.2 };

// ---- 木 ----
// どの木も s（大きさの倍率）を掛けて使う。葉のかたまり（cluster）は { r 半径, n 葉の板の枚数, size 板の大きさ }
export const TREES = {
  sides: 6, // 幹と枝の円柱の角の数
  // 大きさ：盤から離れるほど大きく（min から、dist マスごとに 1 ずつ、max まで）、さらに vary の幅でばらつかせる
  scale: { min: 0.7, max: 1.4, dist: 30, vary: [0.85, 1.15] },
  thin: { below: 0.95, rate: 0.75 }, // 盤に近い小さな木（below 倍より小さいもの）は、この割合で間引く
  mix: [[0.45, 'broad'], [0.75, 'pine'], [1, 'birch']], // 種類の割合（乱数がこの値より小さければその木）
  // 広葉樹：幹のてっぺんに大きな葉のかたまり、途中から出た枝（4〜6本）の先にも
  broad: {
    height: [2.6, 3.6], lean: [-0.1, 0.1], trunk: 0.22, crown: { up: 0.6, r: 1.5, n: 40, size: 1.2 },
    branches: { min: 4, extra: 3, turn: [-0.3, 0.3], from: [0.5, 0.85], rise: [0.5, 1.1], len: [1.2, 1.9], thick: 0.09, leaf: { r: [1.0, 1.4], n: 26, size: 1.08 } },
  },
  // 白樺：少し傾いた細い幹に沿って、小さな葉のかたまりを 7 つと、てっぺんに1つ
  birch: { height: [4, 5.5], lean: [-0.15, 0.15], trunk: 0.13, clumps: { count: 7, at: [0.4, 0.95], off: [-0.6, 0.6], r: [0.75, 1.05], n: 25, size: 0.9 }, crown: { r: 0.9, n: 24, size: 0.9 } },
  // 針葉樹：まっすぐな幹に、下ほど広い 10 段の葉
  pine: { height: [5.5, 7.5], trunk: 0.2, trunkTop: 0.92, tiers: 10, leafSize: [1.08, 1.56],
    // tierFrom いちばん下の段の高さ（幹の何割か）／spread 段の半径 [上へ狭まる強さ, 下の段の広さ, てっぺんの広さ]／cards 段の葉の枚数 [最低, 半径1ごとに足す数]
    tierFrom: 0.22, spread: [1.1, 2.1, 0.25], cards: [10, 9],
    // 葉の板：at 幹からの離れ方 [最低, 足す幅]／reach 離れた分のうち実際に置く所／droop 外ほど垂れる量／bumpy 高さのばらつき／grow 広い段ほど大きくする [元, 足す量]
    leaf: { at: [0.35, 0.65], reach: 0.75, droop: 0.3, bumpy: [-0.2, 0.2], grow: [0.8, 0.25] },
    shade: { base: 0.5, outer: 0.3, upper: 0.3 }, // 明るさ：元・外側で足す分・上の段で足す分
  },
  bush: { up: 0.45, r: 0.8, n: 20, size: 0.9, scale: [0.7, 1.3] },
  leafWind: 0.05, leafCut: { needle: 0.3, birch: 0.2, other: 0.45 }, leafYellow: 0.95, // leafCut：絵のこれより薄い所は描かない（白樺は葉が小さく、遠くで消えてしまうので低め）。leafYellow：青を少し引いて黄みにする
};
// 木の皮の絵：下地の色
export const BARK = { birch: '#e8e4da', pine: '#5a3e2a', broad: '#5e4632' };
// 木の皮のすじ：count 本の四角を散らす。w・h 幅と高さ、kinds 色 rgb と濃さ alpha（2つあれば半分ずつ）
export const BARK_MARKS = {
  birch: { count: 70, w: [6, 30], h: [1.5, 4], kinds: [{ rgb: '30,28,25', alpha: [0.5, 0.9] }] }, // 黒い横すじ
  rough: { count: 160, w: [2, 7], h: [30, 120], kinds: [{ rgb: '25,18,12', alpha: [0.3, 0.7] }, { rgb: '140,115,85', alpha: [0.15, 0.35] }] }, // 暗い溝と明るい縦すじ
};
// 葉の絵：葉1枚の色合い（hsl の h）と、大きさの倍率
export const LEAVES = { broad: { hue: [85, 125], scale: 1 }, birch: { hue: [70, 95], scale: 0.8 } }; // 白樺は黄緑寄りで、少し小さい
// 広葉樹の葉の房：count 枚を半径 spread の円に散らす。w 幅・h 高さ（幅の何倍か）、dark・lit 葉の左と右の [彩度の幅, 明るさのずれ]
export const LEAF_TUFT = { count: 46, spread: 100, w: [9, 15], h: [1.7, 2.2], light: [22, 46], dark: [[40, 60], -8], lit: [[45, 65], 6], vein: 'rgba(30,50,20,.5)' };
// 針葉樹の小枝：twigs 本の枝（stem 枝の色、len 長さ、off 真ん中からのずれ）に、leaves 本ずつ細い葉を付ける（open 枝との角度）
export const NEEDLE = {
  twigs: 9, stem: '#3d2a18', len: [80, 120], off: [-30, 30],
  leaves: 110, open: [0.4, 1.0], leafLen: [14, 26], width: [2.4, 3.6], hue: [115, 150], sat: [35, 55], light: [18, 34],
};
