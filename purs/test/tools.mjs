// もとの JavaScript（見本）と PureScript の答えを比べるテストの共通の道具
import { ri } from './world.mjs';

// ゲームと同じ xorshift32 の乱数。rng.s が今の状態（始めに種を入れ、終わりに読んで比べる）
export const rng = { s: 1 };
export const rand = () => { let s = rng.s; s ^= s << 13; s ^= s >>> 17; s ^= s << 5; rng.s = s; return (s >>> 0) / 4294967296; };
// 0 以上 1 未満の、テストの入力を作るための乱数（見本の乱数とは別）
export const rnd = () => ri(1 << 30) / (1 << 30);

// キーの並びをそろえる（並びの違いは数えない）
const canon = (v) => (Array.isArray(v) ? v.map(canon) : v && typeof v === 'object' ? Object.fromEntries(Object.keys(v).sort().map((k) => [k, canon(v[k])])) : v);
const n = { checks: 0, fails: 0 }; // 比べた数・違った数
// 見本の値 want と PureScript の値 got が同じか確かめる。違いは最初の8個だけ表示する
export const same = (name, want, got) => {
  n.checks++;
  const a = JSON.stringify(canon(want)), b = JSON.stringify(canon(got));
  if (a !== b && n.fails++ < 8) console.log('NG', name, '\n  もと', a, '\n  今  ', b);
};
// 結果をまとめて出し、違いがあれば失敗で終わる
export function finish(test, info = {}) {
  console.log(JSON.stringify({ test, checks: n.checks, ...info, fails: n.fails }));
  process.exit(n.fails ? 1 : 0);
}
