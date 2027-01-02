// 見た目の決まった値：画質・景色の細かさ・地図・サイコロの目の並び

// 画質：pr 解像度の倍率の上限／shadow 影の絵の大きさ／soft 影のふちをぼかす／scenery 景色の細かさ（SCENERY_LEVELS）
export const QUALITY = {
  high: { pr: 2, shadow: 2048, soft: true, scenery: 'high' },
  medium: { pr: 1.25, shadow: 2048, soft: false, scenery: 'medium' },
  low: { pr: 0.85, shadow: 1024, soft: false, scenery: 'low' },
  auto: { pr: 2, shadow: 2048, soft: false, scenery: 'medium' },
};
// スマートフォン・タブレット（指で触る画面）の「自動」：影と景色を粗くして始める
export const TOUCH_AUTO = { ...QUALITY.auto, shadow: 1024, scenery: 'low' };
// 「自動」で描く点の数の上限（指で触る画面・それ以外）と、いちばん下げた時の細かさの倍率
export const PIX_BUDGET = { touch: 1.1e6, desk: 2.4e6 }, MIN_PR = 0.5;
export const HELP_MIN_WIDTH = 700; // これより狭い画面では、下の操作説明を閉じて始める（盤面と足元の目が隠れるため）
export const KEEP_GROUNDS = 2; // 作った床と景色を取っておく数（タイトルと、いま遊んでいる広さ）
// 画質ごとの景色の細かさ（草・花・木・茂み・岩の数）。描く重さのほとんどは草と木の葉なので、重い時はここを減らす
export const SCENERY_LEVELS = {
  high: { blades: 20000, flowers: 1000, trees: 36, bushes: 18, rocks: 18 },
  medium: { blades: 11000, flowers: 650, trees: 26, bushes: 13, rocks: 13 },
  low: { blades: 5000, flowers: 350, trees: 16, bushes: 8, rocks: 8 },
};

// 右上の地図の表示：[大きさ（ピクセル）, 切り替えた時のお知らせ]
export const MAP_MODES = { small: [180, '地図：小'], large: [300, '地図：大'], off: [0, '地図：非表示'] };
// 地図の地面の色（市松模様）
export const GROUND = ['#7cc07a', '#6fb46e'];
// サイコロの目 1〜6 の点の位置（3×3 マスの左上から 0〜8）
export const PIP_CELLS = { 1: [4], 2: [2, 6], 3: [2, 4, 6], 4: [0, 2, 6, 8], 5: [0, 2, 4, 6, 8], 6: [0, 2, 3, 5, 6, 8] };
// サイコロの面：地の色・すき間（ふちの影になる）の色、ふちへ向けて暗くする色 [真ん中, ふち]、点の光、点の半径（面の幅を 1 として、1の目・ほか）と、目 1〜6 の点の位置（0〜1。左上から）
export const DIE_FACE = { ivory: '#fbf7ee', gap: '#c9c1b2', shade: ['rgba(255,255,255,0)', 'rgba(160,150,130,.25)'], shine: 'rgba(255,255,255,.35)', pip: { one: 0.15, other: 0.085 },
  px: 256, inset: 8, round: 40, dim: [.2, .7], glint: .3, // 絵の1辺・まわりの余り・角の丸み（画素）、暗くなり始める所と終わり（1辺の何倍か）、点の光の場所と大きさ（点の半径の何倍か）
  size: 0.96, rough: 0.45, bevel: 0.16 }; // bevel：角を丸くする時の、丸みの半径 // 立方体の1辺（マスより少し小さい）と、ざらつき
export const PIP_SPOTS = {
  1: [[.5, .5]], 2: [[.27, .27], [.73, .73]], 3: [[.25, .25], [.5, .5], [.75, .75]],
  4: [[.27, .27], [.73, .27], [.27, .73], [.73, .73]],
  5: [[.25, .25], [.75, .25], [.5, .5], [.25, .75], [.75, .75]],
  6: [[.27, .24], [.73, .24], [.27, .5], [.73, .5], [.27, .76], [.73, .76]],
};
// 盤の台の色：上の面・肩・下（土）
export const BASE_COLORS = [0x74ba72, 0x5e9a55, 0x7a5a3c];

// 世界の光と霧。sky 空からの光 [上の色, 地面からの照り返し, 強さ]／sun 太陽の強さ／fog 遠くを溶かす霧 [色, 始まる距離, 見えなくなる距離]
// farAt：盤がこの広さを超えたら、1マスごとに霧の始まり・終わりを near・far ずつ遠くする
export const CAMERA_FAR = 400; // カメラに映る、いちばん遠い所（ふつうの広さの盤）
export const WIDE_FOG = { farAt: 30, near: 1.2, far: 2.5, beyond: 60 }; // beyond：霧の終わりから、さらに描く距離
export const WORLD = { back: 0x9fd4f0, fog: [0xcfe6ee, 60, 165], sky: [0xfff6e8, 0x6a7a99, 1.4], sun: 2.0 };
// 太陽：from 注目点から見た位置／shadow 影を描く範囲（カメラの距離×per を min〜max に収める）、reach 太陽から影を調べる近い所・遠い所、bias 面に自分の影の縞が出ないようにずらす量
export const SUN = { from: [12, 25, 8], shadow: { per: 1.3, min: 12, max: 40, reach: [1, 80], bias: -0.0008 } };
// 生き物を1体だけ写す小さな画面の光：上の色・照り返し・それぞれの強さ・斜め前の光の位置
export const PORTRAIT_LIGHT = { top: 0xffffff, ground: 0x8899aa, sky: 1.8, sun: 1.6, from: [2, 3, 3] };

// マウスの指すマスに出す目印の色：サイコロごと跳ぶ・跳ぶ・飛び降りる/押す・ふつう
export const MARKER_COLORS = { flip: 0xff8fd0, jump: 0x7fd4ff, shift: 0xffb35a, move: 0xffffff };
// 学習のグラフの色：背景・自己対戦の得点・CPU と対戦した得点
export const CHART = { back: '#f4f7fc', self: '#ff8a00', cpu: '#2a7de1' };
// 地図の線の色：積んだサイコロの枠（目を描く時・目の色で塗る時）と、生き物の顔の下地・あなたの外側の輪
export const MAP_INK = { stack: '#56607e', stackSmall: '#fff', face: '#f1f5fb', you: '#fff' };
// 名札：絵の大きさ（ピクセル）・文字・帯の高さと左右の余白・文字のふち・3D の中での大きさ
export const NAME_TAG = {
  size: [256, 72], font: 'bold 40px "MofuMaru","Hiragino Maru Gothic ProN","Hiragino Sans","Yu Gothic UI",sans-serif',
  band: 54, pad: 36, maxWidth: 240, text: '#fff', edge: ['rgba(0,0,0,.25)', 6], scale: [1.1, 0.31],
};
// 画質「自動」の調整（1コマの時間 ms はミリ秒）：every この秒ごとに見る／slow・awful これより遅ければ解像度を down・drop 倍に下げる
//   fine これより速ければ up 倍に戻す／shadow いちばん下げても重い時の影の細かさ／noShadow それでもこれより遅ければ影を消す
export const AUTO_RES = { every: 0.5, slow: 22, awful: 45, down: 0.85, drop: 0.65, fine: 14, up: 1.1, shadow: 1024, noShadow: 30 };

// 小さな地図の盤面（描くのは ../app/minimap-board.js）
export const MAP_BOARD = {
  pad: 6, // まわりの余白（画素）
  tile: 8, // tile×tile マスを1区画として、変わった区画だけを塗り直す
  pipFrom: 5, // 1マスがこの画素数より小さい時は、目の点を打たず目の色で塗る
  pip: [0.1, 0.6], one: 0.17, // 目の点の半径：マスの何割か・その下限（画素）、1の目だけ大きく
  sinking: [0.35, 0.4], rising: 0.45, sinkSteps: 16, // 沈む途中（底の濃さ＋残りの高さぶん）と、出てくる途中の濃さ、薄くなっていく段階の数
};
export const RES_STEP = 0.02; // 自動の解像度：これより小さい差では変えない（変えるたびに画面の作り直しになる）

// 地図に置く生き物の札（描くのは ../app/minimap.js）。長さは画素
export const MAP_BADGE = {
  radius: { min: 7, max: 14, cell: 0.9 }, // 半径：1マスの cell 倍を、min〜max に収める
  fine: 2, ring: 2, you: { out: 1.75, width: 1.5 }, // 描く細かさ（倍）・色の輪の太さ・あなたの白い輪（外へずらす量と太さ）
  face: { size: 1.25, up: 0.54, low: 0.75 }, // 顔の絵：札の直径の何倍で描くか、中心から上へどれだけずらすか（low は背の低いモチ）
  keep: 200, // 覚えておく札の数
};
export const ICON_SHOT = { size: 96, sky: 1.9, eye: [0.3, 0.85, 1.85], look: [0, 0.45, 0], turn: 0.35 }; // 生き物の顔の絵：大きさ（画素）・空の明るさ・カメラの場所と見る所・横を向かせる角度
// 床と台：tile 市松模様の絵の1マス（画素）／bevel 肩の丸み／topY 台の上の面（床のすぐ下。同じ高さだとちらつく）／out 床より広い幅／depth 厚さ／dark 土の色へ変わりきる深さ／rough ざらつき
export const BOARD_BASE = { tile: 64, bevel: 0.22, topY: -0.003, out: 0.6, depth: 1.0, dark: 0.6, rough: { floor: 0.95, base: 0.92 } };
// サイコロの色：出てくる途中 rising（明るさ r・g・b）／沈む途中 sinking … 目の色を white だけ白に寄せ、rate の速さで pulse だけ明るさがゆれ、連鎖ごとに chain ずつ明るく（max まで）
//   sparks 1秒に昇る光の粒（控えめ・ふつう）
export const DICE_LOOK = { rising: [0.7, 0.72, 0.8], sinking: { white: 0.55, rate: 10, pulse: 0.35, chain: 0.05, max: 5, sparks: { calm: 1, normal: 3 } } };
// 画面の文字：popup 浮かぶ得点の消えるまで（ミリ秒。控えめ・連鎖・ふつう）と、画面の外とみなす端／big 中央の文字の大きさ（ピクセル。base＋強さ×per、max まで）と、色を熱くする強さ／toast お知らせの長さ
export const TEXTS_SHOW = { popup: { calm: 700, chain: 1000, normal: 1500, edge: 1.1 }, big: { base: 56, per: 8, max: 110, hot: 4 }, toast: 3000 };
export const MARKER = { size: 0.92, alpha: 0.35, lift: 0.02 }; // 行き先の目印：大きさ・濃さ・面から浮かせる高さ
export const LENS = { fov: 45, near: 0.1 }; // カメラ：縦の画角（度）と、いちばん近くまで映る距離
// CPU 設定の窓の、回る生き物：大きさ（画素）・カメラの場所と見る所（少し上から見下ろす）・1秒に回る角度・「おまかせ」の ? の札の高さと大きさ
export const AI_PREVIEW = { size: 120, eye: [0, 1.0, 2.6], look: [0, 0.42, 0], spin: 0.9, mark: { y: 0.45, size: 0.8 } };
// 「続ける」の釦の後ろの絵：画角・正面から横へ回す角度・見下ろす角度・距離・足元より上を見る高さ・大きさ（ピクセル）・絵の質
export const PAUSE_SHOT = { fov: 38, turn: 0.5, tilt: 0.62, dist: 6.2, up: 0.5, size: 180, jpeg: 0.9 };
export const IDLE_WALK = 0.8; // 対戦なしの時に、題名画面の生き物が1秒に歩き出す割合
export const DEMO_WALK = 0.15; // 題名画面の生き物が、思考とは別に、1秒にでたらめに動く割合
export const FRAME_CAP = { play: 0.05, replay: 0.1 }; // 1コマで進める時間の上限（秒）。別の窓から戻った時などに、一気に進まないように
