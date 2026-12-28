// 並び順は設定・記録に番号で残るので、足す時は最後に
// 生き物の種類（11種類 × 5色）の一覧。形を作る部分は ../creatures.js
// id 識別名／ab 能力値 [ころがし, あるき, ジャンプ]（1〜10 の10段階。10 がいちばん速い）／name 名前／colors 5色／colorNames 色の名前。roll・walk・jump（時間の倍率）は ../creatures.js が ab から計算して足す
export const SPECIES = [
  { id: 'mofu', ab: [5, 5, 5], name: 'モフ', colors: [0xfff4dc, 0xffd3e2, 0xd4f5e4, 0xd6e8ff, 0xe6dcff], colorNames: ['クリーム', 'さくら', 'ミント', 'そら', 'ラベンダー'] },
  { id: 'pyon', ab: [3, 9, 8], name: 'ピョン', colors: [0xffffff, 0xc89a72, 0xa9adb8, 0xffc2d6, 0x55505e], colorNames: ['しろ', 'ちゃいろ', 'はいいろ', 'ピンク', 'くろ'] },
  { id: 'nyamo', ab: [7, 7, 7], name: 'ニャモ', colors: [0xf3a65a, 0x9aa0aa, 0x45414c, 0xf7f3ee, 0xe8d2a8], colorNames: ['みかん', 'グレー', 'くろ', 'しろ', 'ベージュ'] },
  { id: 'penta', ab: [8, 1, 3], name: 'ペンタ', colors: [0x2d3e63, 0x2f2f36, 0x5aa7e0, 0xe58fb0, 0x3f9e7d], colorNames: ['こん', 'くろ', 'みずいろ', 'ピンク', 'みどり'] },
  { id: 'piyo', ab: [4, 8, 5], name: 'ピヨ', colors: [0xffe14d, 0xfafafa, 0xffb04d, 0xb6e36a, 0x9fd2ff], colorNames: ['きいろ', 'しろ', 'オレンジ', 'わかば', 'みずいろ'] },
  { id: 'kero', ab: [5, 6, 10], name: 'ケロ', colors: [0x6cc94f, 0xb5e04a, 0x4fa3d9, 0xe2584f, 0xf2cf3a], colorNames: ['みどり', 'きみどり', 'あお', 'あか', 'きいろ'] },
  { id: 'kuma', ab: [9, 3, 3], name: 'クマポン', colors: [0x9a6a45, 0xd9a35c, 0xf2efe8, 0x3e383c, 0xe9a0b4], colorNames: ['ちゃいろ', 'はちみつ', 'しろ', 'くろ', 'ピンク'] },
  { id: 'mochi', ab: [2, 5, 7], name: 'モチ', colors: [0xfafaf5, 0xffc8d8, 0xa8c98a, 0xe8cf8a, 0x6a5a5e], colorNames: ['しろ', 'さくら', 'よもぎ', 'きなこ', 'くろごま'] },
  { id: 'tanu', ab: [6, 6, 5], name: 'タヌポ', colors: [0xa07a52, 0x8a8a8a, 0xd98a43, 0xeee6d6, 0x5a4636], colorNames: ['ちゃいろ', 'グレー', 'きつね', 'しろ', 'こげちゃ'] },
  { id: 'dora', ab: [7, 4, 8], name: 'ドラコ', colors: [0x5fbf72, 0xe45a4a, 0x4f8fe0, 0x9a6ad6, 0xe0b43a], colorNames: ['みどり', 'あか', 'あお', 'むらさき', 'きん'] },
  { id: 'hari', ab: [9, 1, 3], name: 'ハリコ', colors: [0x9b7656, 0x7d7f88, 0xd8bf95, 0xd98fa8, 0x5f7fb0], colorNames: ['ちゃいろ', 'グレー', 'クリーム', 'ピンク', 'あお'] },
];
// 能力値（1〜10）から、動きの時間の倍率にする：10 で best 倍、1 下がるごとに per ずつ遅くなる
export const ABILITY = { best: 0.65, per: 0.075 };
