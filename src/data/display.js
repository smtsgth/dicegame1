// 見た目の決まった値：画質・景色の細かさ・地図・サイコロの目の並び

// 画質：pr 解像度の倍率の上限／shadow 影の絵の大きさ／soft 影のふちをぼかす／scenery 景色の細かさ（SCENERY_LEVELS）
export const QUALITY = {
  high: { pr: 2, shadow: 2048, soft: true, scenery: 'high' },
  medium: { pr: 1.25, shadow: 2048, soft: false, scenery: 'medium' },
  low: { pr: 0.85, shadow: 1024, soft: false, scenery: 'low' },
  auto: { pr: 2, shadow: 2048, soft: false, scenery: 'medium' },
};
// 画質ごとの景色の細かさ
export const SCENERY_LEVELS = {
  high: { blades: 60000, flowers: 1600, trees: 70, bushes: 40, rocks: 26 },
  medium: { blades: 32000, flowers: 1000, trees: 50, bushes: 28, rocks: 18 },
  low: { blades: 12000, flowers: 500, trees: 30, bushes: 16, rocks: 10 },
};

// 右上の地図の表示：[大きさ（ピクセル）, 切り替えた時のお知らせ]
export const MAP_MODES = { small: [180, '地図：小'], large: [300, '地図：大'], off: [0, '地図：非表示'] };
// 地図の地面の色（市松模様）
export const GROUND = ['#7cc07a', '#6fb46e'];
// サイコロの目 1〜6 の点の位置（3×3 マスの左上から 0〜8）
export const PIP_CELLS = { 1: [4], 2: [2, 6], 3: [2, 4, 6], 4: [0, 2, 6, 8], 5: [0, 2, 4, 6, 8], 6: [0, 2, 3, 5, 6, 8] };
