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
// slack 手数に足す余裕／goals お題の種類ごとの出やすさ／maxNodes 探索の上限／ok この難易度に出してよい clearM・chainN の数の範囲（「全部消す」はいつでもよい）／walk true なら探索でなく乱数の道で作る／plan があれば、手数 m・連鎖数 c の条件つきで組み立てる（puzzle-plan-gen.js。お題は「全部消す」）
export const GEN_LEVELS = [
  { key: 'l1', N: 5, dice: [5, 7], moves: 'hop', depth: [3, 3], slack: 0, goals: { clear: 2, all: 3, chain: 3 }, maxNodes: 40000, ok: { clear: [3, 9], chain: [1, 99] } },
  { key: 'l2', N: 5, dice: [6, 7], moves: 'jump', depth: [3, 3], slack: 0, goals: { clear: 1, all: 3, chain: 4 }, maxNodes: 40000, ok: { clear: [4, 9], chain: [1, 99] } },
  { key: 'l3', N: 6, dice: [6, 8], moves: 'jump', depth: [3, 4], slack: 0, goals: { clear: 1, all: 3, chain: 4 }, maxNodes: 40000, ok: { clear: [4, 9], chain: [1, 99] } },
  { key: 'l4', N: 6, dice: [6, 7], moves: 'all', depth: [4, 4], slack: 0, goals: { clear: 1, all: 4, chain: 5 }, maxNodes: 60000, ok: { clear: [5, 9], chain: [1, 99] } },
  { key: 'l5', N: 6, dice: [8, 9], moves: 'all', depth: [4, 4], slack: 0, goals: { clear: 1, all: 4, chain: 5 }, maxNodes: 60000, ok: { clear: [6, 19], chain: [3, 99] } },
  { key: 'l6', N: 6, dice: [8, 10], moves: 'all', depth: [5, 5], walk: true, slack: 0, goals: { clear: 1, all: 4, chain: 5 }, maxNodes: 100000, ok: { clear: [7, 19], chain: [3, 99] } },
  { key: 'l7', N: 8, moves: 'all', depth: [6, 6], slack: 0, plan: { m: 6, c: 3, k: 0 }, maxNodes: 20000 },
  { key: 'l8', N: 8, moves: 'all', depth: [8, 8], slack: 0, plan: { m: 8, c: 4, k: 0 }, maxNodes: 20000 },
  { key: 'l9', N: 8, moves: 'all', depth: [10, 10], slack: 0, plan: { m: 10, c: 5, k: 0 }, maxNodes: 20000 },
  { key: 'l10', N: 8, moves: 'all', depth: [12, 12], slack: 0, plan: { m: 12, c: 6, k: 0 }, maxNodes: 20000 },
];
// 進み方の間（秒）：first お手本が動くまで／dice・walk お手本の1手の後（サイコロを動かした・歩いただけ）／next 解けてから次の問題まで（技の後は afterTrick 秒待つ）／retry 解けずに倒れてからやり直すまで
export const PZ_PACE = { first: 1.0, dice: 0.9, walk: 0.12, next: 3.2, afterTrick: 0.6, retry: 3.0 };
