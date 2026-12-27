// タイトル画面の2つの小さな盤面（メニューと、生き物選び）の並べ方・見え方。動かすのは ../app/dice-stage.js・title-menu.js・picker.js
// 長さの 1 はサイコロ1マスぶん、時間は秒、角度はラジアン。見た目だけの値で、ゲームの勝ち負けには関わらない

// 並べ方と見え方
//   cols 横に並べる数 [[この幅（ピクセル）以上なら, 個数], …]。広い方から順に書く
//   gap サイコロの間隔 [横, 奥行き]（1 ならとなり同士がくっつく）／stair 奥の列ほど高く積む段数（ひな壇）／pitch 見下ろす角度
//   head 絵の上の端に入れる高さ（生き物の頭。跳ねる分も入れる。段の高さは別に足す）／label 札を付ける所 [高さ, サイコロのまん中から手前へ]
//   grab 釦の上の端の高さ（ここから札までを押せる）／size 生き物の大きさ
export const MENU_STAGE = { cols: [[700, 6], [0, 3]], gap: [2, 3], stair: 0, pitch: 0.75, head: 2.9, label: [0.05, 0.6], grab: 1.9, size: 1.15 };
export const PICK_STAGE = { cols: [[440, 6], [0, 4]], gap: [1, 2], stair: 1, pitch: 0.72, head: 2.35, label: [0.2, 0.5], grab: 1.9, size: 1 };

export const VIEW_HALF = 0.11; // カメラの横の画角の半分（狭いほど、遠近の差が小さい落ち着いた絵になる）
export const EDGE = { side: 0.62, low: -0.4 }; // 絵に入れる台のふち：盤の端から外へ・床から下へ
export const LABEL_HALF = 15; // 札の高さの半分（ピクセル）
export const STAGE_SHADOW = { size: 1024, bias: -0.0006, normalBias: 0.02 }; // 影の絵の細かさと、しま模様を防ぐずらし

export const CHOSEN = { color: 0xffd666, lift: 0.22, rate: 12 }; // 選んでいるサイコロ：色・持ち上がる高さ・変わる速さ
// メニューの生き物が跳び移る動き：secs いちばん短い時間、per 1マスごとに足す時間、max いちばん長い時間／up 跳ぶ高さ／squash 着いた時の縮みと、戻る速さ
export const HOP = { secs: 0.26, per: 0.035, max: 0.5, up: 0.95, squash: 1, back: 6 };
export const SPIN = 0.9; // 選んだ生き物が回って見せる速さ（1秒あたり）
