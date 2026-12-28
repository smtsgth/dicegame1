// 視点（カメラ）の決まった値。動かすのは ../app/camera.js。距離の 1 はサイコロ1マスぶん、角度はラジアン

export const FOLLOW_LEAN = 0.15; // 生き物を追う見方で、注目点を盤の真ん中からその生き物の方へ寄せる割合（大きいと、端にいる時に遠く引いてしまう）
export const FOLLOW_DIST = 13; // 近づきの制限が無い時の、生き物を追う見方の始めの距離
// 近づきの制限があれば、盤面全体が映る距離（start はその計算を始める距離）より近づかず、そこからさらに out まで引ける。無ければ near まで近づけて、盤面全体が映る距離まで引ける
// fitExtra：チュートリアルで、盤面全体が映る距離からさらに引ける量
export const ZOOM = { start: 30, near: 5, out: 15, fitExtra: 30 };
export const TILT_MAX = 0.6; // 見下ろす角度を手で変えられる幅（上下それぞれ）
// 見下ろす角度：距離 near〜far に合わせて low（低い所から）〜high（真上寄り）へ変え、手で変えた分を足して min〜max に収める
export const PITCH = { near: 5, far: 30, low: 0.62, high: 1.05, min: 0.12, max: 1.5 };
export const FIT_PITCH = { base: 0.95, min: 0.3, max: 1.5 }; // 全体を映す見方（チュートリアル・お題）の、見下ろす角度
// 画面のふちに残す余白：board・head は盤の四隅のはみ出しと生き物の頭の高さ、side・top は使う割合、panel・edge は窓との間と画面の端（ピクセル）
export const MARGIN = { board: 0.3, head: 1.4, side: 0.94, boardSide: 0.96, boardTop: 0.9, panel: 8, edge: 10 };
export const EASE = { yaw: 10, target: 6, dist: 5, shake: 6 }; // なめらかに追いつく速さ（大きいほど素早い）：向き・注目点・距離・揺れの収まり
export const LOOK_UP = 0.3; // 生き物を追う時は、足元より少し上を見る
export const DRAG = { start: 8, yaw: 0.008, tilt: 0.006, pinch: 0.05 }; // 指・マウスで回す：始まるまでの動き（ピクセル）と、1ピクセルで変わる向き・見下ろす角度、つまんだ時の距離
