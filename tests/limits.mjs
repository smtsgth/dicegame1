// 設定の範囲（src/data/limits.js）が、画面のつまみと、保存値の移行（purs/src/Settings.purs）に合っているか
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { SETTING_RANGES } from '../src/data/limits.js';
import { normalizeSettings } from '../src/game/settings.js';

const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
// 設定の項目 → index.html のつまみの id（設定の窓と、一時停止の窓）
const IDS = {
  size: ['size'], dens: ['dens'], endFill: ['endfill'], players: ['players'], time: ['timelimit'], countdown: ['countdown'],
  maxStack: ['maxstack'], climb: ['climb'], pushMax: ['pushmax'], jump1H: ['jump1h'], throwMax: ['throwmax'],
  spawn: ['spawn', 'pspawn'], riseTime: ['riseTime', 'priseTime'], sinkTime: ['sinkTime', 'psinkTime'], chainRate: ['chainrate', 'pchainrate'],
  bgmVol: ['bgmvol', 'pbgmvol'], seVol: ['sevol', 'psevol'],
};
assert.deepEqual(Object.keys(IDS).sort(), Object.keys(SETTING_RANGES).sort());
for (const [key, ids] of Object.entries(IDS)) {
  for (const id of ids) {
    const tag = html.match(new RegExp(`<input id="${id}" type="range"[^>]*>`))?.[0];
    assert.ok(tag, id);
    const attr = (n) => Number(tag.match(new RegExp(` ${n}="([^"]+)"`))[1]);
    assert.deepEqual([attr('min'), attr('max')], SETTING_RANGES[key], `${key}：${id}`);
  }
}
// 移行が範囲に収める項目は、同じ範囲
for (const key of ['maxStack', 'climb', 'pushMax', 'jump1H', 'throwMax', 'riseTime', 'sinkTime', 'chainRate']) {
  const at = (v) => normalizeSettings({ defV2: true, [key]: v })[key];
  assert.deepEqual([at(-1e9), at(1e9)], SETTING_RANGES[key], key);
}
console.log('limits: OK');
