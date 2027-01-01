// 外から来る設定・お題の点検（src/game/sanitize.js）：仕込んだ文字列は捨て、正しい値は変えない
import assert from 'node:assert/strict';
import { validPuzzle } from '../src/game/sanitize.js';
import { normalizeSettings, scrubSettings, scrubSlot } from '../src/game/settings.js';
import { PUZZLES } from '../src/data/puzzles.js';

const bad = '"><img src=x onerror=alert(1)>';
const good = normalizeSettings({});
assert.deepEqual(scrubSettings(good), good, '正しい設定は変わらない');
const dirty = { ...good, players: bad, bgm: bad, extra: { a: [bad] }, aiSlots: good.aiSlots.map((s) => ({ ...s, depth: bad, radius: 'abc', nnw: bad, auto: [bad] })) };
for (const s of [scrubSettings(dirty), normalizeSettings(dirty)]) assert.ok(!JSON.stringify(s).includes('<img'), '仕込んだ文字列は残らない');
assert.equal(normalizeSettings(dirty).players, good.players);
assert.equal(scrubSlot({ radius: 'abc' }).radius, undefined, '数の項目に文字列は入れない');
for (const list of Object.values(PUZZLES)) for (const P of list) assert.ok(validPuzzle(P), JSON.stringify(P));
assert.ok(!validPuzzle({ ...PUZZLES.l1?.[0], m: bad, g: 'all' }));
assert.ok(!validPuzzle({ m: 3, g: `chain${bad}` }));
console.log('sanitize: OK');
