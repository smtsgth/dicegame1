// お題解きの決まった値と、問題の読み方（お題の文・答えの手順）
export const PZ_LEVELS = [
  ['l1', 'はじめて'], ['l2', 'かんたん'], ['l3', 'かんたん＋'], ['l4', 'ふつう'], ['l5', 'ふつう＋'],
  ['l6', 'ややむず'], ['l7', 'むずかしい'], ['l8', 'むずかしい＋'], ['l9', 'おに'], ['l10', '超おに'],
].map(([k, sub], i) => [k, `Lv.${i + 1}`, sub]);
PZ_LEVELS.push(['cu', '自作', '自動作成']); // 自動で作ったお題（端末に保存。専用ソルバーで答えを確かめてある）
export const PZ_SETTINGS = { spawn: 0, time: 0, endFill: 100, maxStack: 3, climb: 1, pushMax: 1, jump1H: 2, chainRate: 1, oneRange: 'link', countdown: 0, camFix: true };
export const PZ_VANISH = 0.7; // 最後まで沈んで消えるまでの秒数
export const PZ_STORE = 'korokoro-puzzles11'; // 問題を作り直したら番号を上げる（前の問題の「解いた」印を引き継がない）
export const pzGoalText = (P) => P.g === 'all' ? '盤面のサイコロを全部消そう'
  : P.g.startsWith('chain') ? `${P.g.slice(5)}チェインを出そう` : `サイコロを${P.g.slice(5)}個以上沈めよう`;
// 答えの手順を1手ずつに分ける（u↑ r→ d↓ l←、s:Shift j:Space J:Shift+Space x:X X:Shift+X）
const PZ_KEY = { '': ['normal', 2, ''], s: ['special', 2, 'Shift ＋ '], j: ['jump', 2, 'Space ＋ '], J: ['jump', 1, 'Shift ＋ Space ＋ '], x: ['flip', 2, 'X ＋ '], X: ['flip', 1, 'Shift ＋ X ＋ '] };
export const pzSteps = (a) => a.split(' ').filter(Boolean).map((t) => {
  const dir = 'urdl'.indexOf(t[0]), [mode, dist, k] = PZ_KEY[t.slice(1).replace('*', '')];
  return { dir, mode, dist, key: k + '↑→↓←'[dir], dice: t.endsWith('*') };
});
