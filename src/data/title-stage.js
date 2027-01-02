// タイトル画面の盤面：メニューと生き物のサイコロの並べ方・見え方・動き。動かすのは ../app/title-stage.js・dice-stage.js・title-menu.js・picker.js
// 長さの 1 はサイコロ1マスぶん、時間は秒、角度はラジアン。見た目だけの値で、ゲームの勝ち負けには関わらない

export const TITLE_BOARD = { size: 25, density: 0.24, demo: 6 }; // 盤の広さ・まわりに散らすサイコロの割合・まわりで遊ぶ生き物の数
export const CLEAR = { side: 1.6, back: 3.2 }; // 並べたサイコロの横・奥の、散らしたサイコロを置かない幅
// 並べ方。wide 横長の画面、tall 縦長の画面（釦を置ける場所の 横÷縦 が WIDE_FROM 以上なら wide）
//   cols 横に並べる数／gap 間隔 [横, 奥行き]（1 ならとなり同士がくっつく）／front いちばん手前の列の場所（盤のまん中が 0、手前が正）／stair 奥の列ほど高く積む段数（ひな壇）
export const WIDE_FROM = 1.45;
export const LAYOUTS = {
  wide: { menu: { cols: 6, gap: [2, 3], front: 6, stair: 0 }, pick: { cols: 11, gap: [1, 2], front: 3, stair: 0 } },
  tall: { menu: { cols: 3, gap: [2, 3], front: 6, stair: 0 }, pick: { cols: 4, gap: [1.4, 2], front: 0, stair: 1 } },
};
// 釦と生き物：label 札を付ける所 [高さ, サイコロのまん中から手前へ]／grab 釦の上の端の高さ（ここから札までを押せる）／size 生き物の大きさ
export const MENU_LOOK = { label: [0.05, 0.6], grab: 1.9, size: 1.15 };
export const PICK_LOOK = { label: [0.2, 0.5], grab: 1.9, size: 1 };
export const LABEL_HALF = 15; // 札の高さの半分（ピクセル）
// 視点：pitch 見下ろす角度／side 絵の横に入れる、サイコロの端からの余白／head 頭の上まで入れる高さ／edge 上下の表示とのすき間（ピクセル）／near・far 距離の範囲
export const TITLE_VIEW = { pitch: 0.72, side: 0.75, head: 2.3, edge: 8, near: 6, far: 90 };

export const CHOSEN = { color: 0xffd666, lift: 0.22, rate: 12 }; // 選んでいるサイコロ：色・持ち上がる高さ・変わる速さ
// メニューの生き物が跳び移る動き：secs いちばん短い時間、per 1マスごとに足す時間、max いちばん長い時間／up 跳ぶ高さ／squash 着いた時の縮みと、戻る速さ
export const HOP = { secs: 0.26, per: 0.035, max: 0.5, up: 0.95, squash: 1, back: 6 };
export const SPIN = 0.9; // 選んだ生き物が回って見せる速さ（1秒あたり）
// 後ろの対戦
export const DEMO_REFILL = 1; // 減ったサイコロを足す間隔（秒）
export const DEMO_SPEED = 5; // 対戦する CPU の、歩く・転がす・跳ぶ速さの倍率
