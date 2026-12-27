// 得点の成績の決まり（残す件・リプレイを残す件・通算）を確かめる。Node だけで動く
import { KEEP_BEST, KEEP_RECENT, MAX_RECORDS, addStats, placeOf, prune, ranked, shrink } from '../src/app/records.js';
import { check, finish } from './check.mjs';

const rec = (i, me, ...scores) => ({ id: String(i), t: i, me, data: 'x', rows: scores.map((score) => ({ score, maxChain: 2 })) }); // 成績1件の見本

check('順位は自分より高い人数＋1', placeOf(rec(0, 1, 500, 300, 100)) === 2 && placeOf(rec(0, -1, 5)) === 0);
// 通算 s に4試合を足す：1位・2位・同点の1位・観戦
let s = addStats(null, rec(1, 0, 900, 100));
s = addStats(s, rec(2, 0, 100, 900)); s = addStats(s, rec(3, 0, 500, 500)); s = addStats(s, rec(4, -1, 9999, 1));
check('通算は自分の試合だけ。同点は1位に数えない', s.games === 3 && s.wins === 1 && s.total === 1500 && s.best === 900 && s.bestChain === 2);
// 新しい順の一覧（古いほど後ろ）。得点は古いほど高くする
const list = prune(Array.from({ length: 150 }, (_, i) => rec(150 - i, 0, 10 + i, 1)));
check('古くても得点の高い件は残る', list.length === MAX_RECORDS + KEEP_BEST && ranked(list, true)[0].t === 1);
check('リプレイは新しい件と得点の高い件だけ', list.filter((r) => r.data).length === KEEP_RECENT + KEEP_BEST && list[0].data && list[KEEP_RECENT].data === undefined);
// 容量が足りない時に1段ずつ減らす shrink を、減らせなくなるまで呼ぶ
let steps = 0; const small = list.slice(0, 3);
while (shrink(small)) steps++;
check('容量を減らす時は、いちばん新しいリプレイを最後まで残す', small.length === 1 && !!small[0].data && steps === 4);
finish('records');
