// 復元保存（保存・復元で、端末の記録を合わせる）の決まりを確かめる。Node だけで動く
import { applyBundle, makeBundle, readBundle } from '../src/app/transfer.js';
import { KEYS } from '../src/data/storage-keys.js';
import { check, finish } from './check.mjs';

// localStorage の代わり。limit を超える大きさは書けない
const store = (init = {}, limit = Infinity) => {
  const m = new Map(Object.entries(init).map(([k, v]) => [k, typeof v === 'string' ? v : JSON.stringify(v)]));
  return {
    getItem: (k) => m.get(k) ?? null, removeItem: (k) => m.delete(k),
    setItem: (k, v) => { if ([...m].reduce((n, [a, b]) => n + (a === k ? 0 : b.length), v.length) > limit) throw new Error('full'); m.set(k, v); },
    get: (k) => JSON.parse(m.get(k) ?? 'null'),
  };
};
const puz = (m) => ({ N: 5, s: [0, 0], d: '1123', g: 'all', m, a: 'r' }); // 自作のお題
const rec = (id, score) => ({ id, t: score, me: 0, rows: [{ score, maxChain: 2 }] });
const stats = (games, best) => ({ games, wins: 0, total: best, best, bestChain: 2 });
const ALL = ['settings', 'records', 'weights'];
const move = (from, to, groups = ALL) => applyBundle(to, readBundle(makeBundle(from, ALL)), groups);

// a：送る側の端末（新しい版の重み）、b：受け取る側の端末（同じ名前の古い重みと、別の成績・お題を持つ）
const a = store({
  [KEYS.settings]: { size: 30, quality: 'high', aiSlots: [{ nn: true, nnw: 'wA' }] },
  [KEYS.replays]: [rec('a1', 500)], [KEYS.recordStats]: stats(1, 500),
  [KEYS.customPuzzles]: [puz(1)], [KEYS.puzzles]: { cu: [0], e: [2] },
  [KEYS.nnSaves]: [{ id: 'wA', name: '甲', st: 'new' }], [KEYS.nnBest]: { score: 5, st: 'x' }, [KEYS.nn]: { st: 'cur-a' },
});
const b = store({
  [KEYS.settings]: { size: 10, quality: 'low' },
  [KEYS.replays]: [rec('b1', 900)], [KEYS.recordStats]: stats(1, 900),
  [KEYS.customPuzzles]: [puz(2)], [KEYS.puzzles]: { e: [1] },
  [KEYS.nnSaves]: [{ id: 'wB', name: '甲', st: 'old' }], [KEYS.nnBest]: { score: 9, st: 'y' },
});
check('読み込める', move(a, b).ok);
check('設定はファイルの値、画質はその端末のまま', b.get(KEYS.settings).size === 30 && b.get(KEYS.settings).quality === 'low');
check('保存した重みは同じ名前を上書きし、番号は端末のまま。CPU設定の指す番号も直る', b.get(KEYS.nnSaves).length === 1 && b.get(KEYS.nnSaves)[0].st === 'new' && b.get(KEYS.nnSaves)[0].id === 'wB' && b.get(KEYS.settings).aiSlots[0].nnw === 'wB');
check('いまの重みはファイルの値、ベストは得点の高い方', b.get(KEYS.nn).st === 'cur-a' && b.get(KEYS.nnBest).st === 'y');
check('成績は両方が残り、通算は足される', b.get(KEYS.replays).map((r) => r.id).join() === 'b1,a1' && b.get(KEYS.recordStats).games === 2 && b.get(KEYS.recordStats).best === 900);
check('自作のお題は両方。解いた印は新しい番号に付く', b.get(KEYS.customPuzzles).length === 2 && b.get(KEYS.puzzles).cu.join() === '1' && b.get(KEYS.puzzles).e.join() === '1,2');
move(a, b); move(b, a);
check('何度やり取りしても通算は増えない', b.get(KEYS.recordStats).games === 2 && a.get(KEYS.recordStats).games === 2 && a.get(KEYS.customPuzzles).length === 2);
// c は容量が 40 しかない端末（書き込みに失敗した時は、全部元に戻ることを見る）
const c = store({}, 40);
check('入りきらなければ、何も変えない', !move(a, c).ok && c.getItem(KEYS.settings) === null && c.getItem(KEYS.nn) === null);
const d = store();
move(a, d, ['records']);
check('選んだ区分だけを読み込む', d.getItem(KEYS.settings) === null && d.get(KEYS.replays).length >= 1);
let bad = false; try { readBundle('{"x":1}'); } catch (e) { bad = true; }
check('別のファイルは断る', bad);
finish('transfer');
