// アプリケーションの名前がそろっているかと、前の名前で保存した記録を失わずに移せるかを確かめる（Node だけで動く）
import { readFileSync } from 'node:fs';
import { APP_NAME } from '../src/data/texts.js';
import { KEYS, OLD_PREFIX, PREFIX } from '../src/data/storage-keys.js';
import { moveOldKeys } from '../src/game/storage.js';
import { check, finish } from './check.mjs';

const title = readFileSync(new URL('../index.html', import.meta.url), 'utf8').match(/<title>(.*?)<\/title>/)[1];
check('index.html の <title> と APP_NAME が同じ', title === APP_NAME);

const names = Object.values(KEYS), oldOf = (k) => OLD_PREFIX + k.slice(PREFIX.length);
check('保存の名前は、どれも同じ頭で始まり、重ならない', names.every((k) => k.startsWith(PREFIX)) && new Set(names).size === names.length);

// localStorage の代わり。broken：この名前には書けない（容量が足りない時のまね）
function fakeStore(init, broken = '') {
  const m = new Map(Object.entries(init));
  return {
    getItem: (k) => m.get(k) ?? null, removeItem: (k) => { m.delete(k); },
    setItem: (k, v) => { if (k === broken) throw new Error('容量不足'); m.set(k, v); },
    all: () => JSON.stringify([...m].sort()),
  };
}
const entries = (o) => JSON.stringify(Object.entries(o).sort());

const full = fakeStore({ ...Object.fromEntries(names.map((k, i) => [oldOf(k), `値${i}`])), other: 'ほか' });
moveOldKeys(full);
const moved = entries({ ...Object.fromEntries(names.map((k, i) => [k, `値${i}`])), other: 'ほか' });
check('前の名前の記録を、全部そのまま今の名前へ移す（ほかの記録には触らない）', full.all() === moved);
moveOldKeys(full);
check('2回目は何も変えない', full.all() === moved);

const both = { [KEYS.settings]: '新', [oldOf(KEYS.settings)]: '旧' }, s2 = fakeStore(both);
moveOldKeys(s2);
check('今の名前の記録があれば、上書きしない', s2.all() === entries(both));

const old = { [oldOf(KEYS.nn)]: '重み' }, s3 = fakeStore(old, KEYS.nn);
moveOldKeys(s3);
check('書けない時は、前の名前のまま残す', s3.all() === entries(old));

const s4 = { getItem() { throw new Error('使えない'); } };
let ok = true; try { moveOldKeys(s4); moveOldKeys(undefined); } catch (e) { ok = false; }
check('保存場所が使えなくても、例外を出さない', ok);
finish('names');
