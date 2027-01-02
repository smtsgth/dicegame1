// 外から来る値の決まり（src/game/sanitize.js）：正しい値は変えず、形や範囲の違う値は直すか捨てる
import assert from 'node:assert/strict';
import * as PS from '../src/ps.js';
import { cleanSettings, cleanSlot, cleanText, validPuzzle } from '../src/game/sanitize.js';
import { normalizeSettings } from '../src/game/settings.js';
import { KEYS } from '../src/data/storage-keys.js';
import { PUZZLES } from '../src/data/puzzles.js';

const bad = '"><img src=x onerror=alert(1)>';
const same = (key, v) => { const t = JSON.stringify(v); assert.equal(cleanText(key, t), t, `${key} の正しい値は変わらない`); };
const cleaned = (key, v) => JSON.parse(cleanText(key, JSON.stringify(v)) ?? 'null');

// 正しい値
const good = normalizeSettings({});
assert.deepEqual(cleanSettings(good), good);
for (const { key } of PS.levelsJs) { const s = PS.defaultSlot(key), slot = { preset: s.preset, ...s.level, auto: s.auto, off: s.off, species: -1, color: -1, nn: true, nnw: 'w1abc', nnDepth: 10, nnMix: false, nnv: 0 }; assert.deepEqual(cleanSlot(slot), slot, key); }
for (const list of Object.values(PUZZLES)) for (const P of list) assert.ok(validPuzzle(P), JSON.stringify(P));
same(KEYS.settings, good);
same(KEYS.replays, [{ id: 'abc', t: 1, me: 0, size: 24, time: 60, rows: [{ name: 'あなた', score: 10, maxChain: 2, cleared: 3 }], data: 'H4sI' }, { id: 'old', t: 2, title: '前の版', data: 'x' }]);
same(KEYS.ghosts, { 12: { score: 5, t: 1, track: [[0.1, 1, 2, 3, 0, 5]] } });
same(KEYS.nnSaves, [{ id: 'w1', name: 'a<b', games: 1, updates: 2, phase: 'self', st: 'AAAA' }]);
same(KEYS.nn, { st: 'AAAA', games: 1, updates: 1, phase: 'imitate', hist: [1, 2], evals: [{ u: 1, nn: 2, cpu: 3 }] });
same(KEYS.nnOpp, { level: 'oni', slot: 1, count: 3, seats: [{ level: '', slot: 0, w: 'cur' }] });

// 形や範囲の違う値
const s = normalizeSettings(cleanSettings({ defV2: true, players: 1e9, size: 1e300, spawn: 1e300, species: 99, bgm: '1000', ai: { toString: 1 }, riseSpeed: { valueOf: 1 }, partVol: { melody: {} }, extra: bad, aiSlots: [{ preset: { toString: 1 }, depth: null, radius: bad, nnw: bad }] }));
assert.ok(!JSON.stringify(s).includes('<img'));
assert.deepEqual([s.players, s.size, s.spawn, s.species, s.bgm, s.ai, s.partVol.melody, s.extra], [32, 100, 5000, 10, 'auto', 'normal', 100, undefined]);
assert.equal(typeof s.aiSlots[0].depth, 'number');
assert.equal(cleanText(KEYS.settings, '{"x":' + '['.repeat(20000) + ']'.repeat(20000) + '}'), '{}', '深い入れ子');
assert.deepEqual(cleaned(KEYS.customPuzzles, [{ N: 100000, m: 3, g: 'all', s: [0, 0], d: '0012', a: '' }, { m: 3, g: 'all' }]), []);
assert.deepEqual(cleaned(KEYS.aiSaves, [{ t: 1 }, null]), [null, null]);
assert.deepEqual(cleaned(KEYS.replays, [{ id: 'x', t: 1, me: 0, rows: [{}] }]), []);
assert.deepEqual(cleaned(KEYS.ghosts, { 1: null }), {});
assert.match(cleaned(KEYS.nnSaves, [{ id: bad, name: { toString: 0 }, st: 'A' }])[0].id, /^wfix/);
assert.deepEqual(cleaned(KEYS.nnOpp, { level: { toString: 1 }, slot: { toString: null }, seats: [{ w: { toString: 0 } }] }), { seats: [{}] });
assert.deepEqual(cleaned(KEYS.nnEval, { every: { valueOf: 0 } }), {});
assert.deepEqual(cleaned(KEYS.nn, { st: 'A', evals: 5, hist: 'x' }), { st: 'A', evals: [], hist: [] });
console.log('sanitize: OK');
