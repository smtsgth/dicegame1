// お題解きの決まった値：難易度の一覧・お題の間の設定・答えの文字の読み方・自動作成の難易度。問題そのものは puzzles.js

// 難易度の一覧 [キー, 表示名, 副題]。Lv.1〜10 の10段と「自作」（自動で作ったお題）
export const PZ_LEVELS = [
  ['l1', 'はじめて'], ['l2', 'かんたん'], ['l3', 'かんたん＋'], ['l4', 'ふつう'], ['l5', 'ふつう＋'],
  ['l6', 'ややむず'], ['l7', 'むずかしい'], ['l8', 'むずかしい＋'], ['l9', 'おに'], ['l10', '超おに'],
].map(([k, sub], i) => [k, `Lv.${i + 1}`, sub]);
PZ_LEVELS.push(['cu', '自作', '自動作成']); // 自動で作ったお題（端末に保存。専用ソルバーで答えを確かめてある）
// お題の間だけ使う設定（時間・湧き上がり・カウントダウンなし、積み上げは3段まで、など）。終わると遊ぶ前の設定に戻る
export const PZ_SETTINGS = { spawn: 0, time: 0, endFill: 100, maxStack: 3, climb: 1, pushMax: 1, jump1H: 2, chainRate: 1, oneRange: 'link', countdown: 0, camFix: true };
export const PZ_VANISH = 0.7; // 最後まで沈んで消えるまでの秒数
// 答えの文字（方向に続く字）→ [やり方, 距離, 押すキーの表示]（s:Shift j:Space J:Shift+Space x:X X:Shift+X）
export const PZ_KEY = { '': ['normal', 2, ''], s: ['special', 2, 'Shift ＋ '], j: ['jump', 2, 'Space ＋ '], J: ['jump', 1, 'Shift ＋ Space ＋ '], x: ['flip', 2, 'X ＋ '], X: ['flip', 1, 'Shift ＋ X ＋ '] };

// ---- 自動作成 ----
// 難易度の定義。N 盤の広さ／dice サイコロの数の範囲／moves 使える手（basic・hop・jump・all）／depth 答えの手数の範囲／
// slack 手数に足す余裕／goals お題の種類ごとの出やすさ／maxNodes 探索の上限／ok この難易度に出してよい clearM・chainN の数の範囲（「全部消す」はいつでもよい）／walk true なら探索でなく乱数の道で作る
export const GEN_LEVELS = [
  { key: 'l1', N: 4, dice: [3, 4], moves: 'basic', depth: [1, 1], slack: 1, goals: { clear: 3, all: 2, chain: 1 }, maxNodes: 20000, ok: { clear: [2, 9], chain: null } },
  { key: 'l2', N: 4, dice: [4, 5], moves: 'basic', depth: [2, 2], slack: 1, goals: { clear: 3, all: 2, chain: 2 }, maxNodes: 20000, ok: { clear: [2, 9], chain: [2, 2] } },
  { key: 'l3', N: 5, dice: [4, 6], moves: 'basic', depth: [2, 2], slack: 0, goals: { clear: 2, all: 3, chain: 2 }, maxNodes: 30000, ok: { clear: [3, 9], chain: [1, 99] } },
  { key: 'l4', N: 5, dice: [5, 6], moves: 'hop', depth: [2, 2], slack: 0, goals: { clear: 2, all: 3, chain: 3 }, maxNodes: 40000, ok: { clear: [3, 9], chain: [1, 99] } },
  { key: 'l5', N: 5, dice: [5, 7], moves: 'hop', depth: [3, 3], slack: 0, goals: { clear: 2, all: 3, chain: 3 }, maxNodes: 40000, ok: { clear: [3, 9], chain: [1, 99] } },
  { key: 'l6', N: 5, dice: [6, 7], moves: 'jump', depth: [3, 3], slack: 0, goals: { clear: 1, all: 3, chain: 4 }, maxNodes: 40000, ok: { clear: [4, 9], chain: [1, 99] } },
  { key: 'l7', N: 6, dice: [6, 8], moves: 'jump', depth: [3, 4], slack: 0, goals: { clear: 1, all: 3, chain: 4 }, maxNodes: 40000, ok: { clear: [4, 9], chain: [1, 99] } },
  { key: 'l8', N: 6, dice: [6, 7], moves: 'all', depth: [4, 4], slack: 0, goals: { clear: 1, all: 4, chain: 5 }, maxNodes: 60000, ok: { clear: [5, 9], chain: [1, 99] } },
  { key: 'l9', N: 6, dice: [8, 9], moves: 'all', depth: [4, 4], slack: 0, goals: { clear: 1, all: 4, chain: 5 }, maxNodes: 60000, ok: { clear: [6, 19], chain: [3, 99] } },
  { key: 'l10', N: 6, dice: [8, 10], moves: 'all', depth: [5, 5], walk: true, slack: 0, goals: { clear: 1, all: 4, chain: 5 }, maxNodes: 100000, ok: { clear: [7, 19], chain: [3, 99] } },
];
// 進み方の間（秒）：first お手本が動くまで／dice・walk お手本の1手の後（サイコロを動かした・歩いただけ）／next 解けてから次の問題まで（技の後は afterTrick 秒待つ）／retry 解けずに倒れてからやり直すまで
export const PZ_PACE = { first: 1.0, dice: 0.9, walk: 0.12, next: 3.2, afterTrick: 0.6, retry: 3.0 };
