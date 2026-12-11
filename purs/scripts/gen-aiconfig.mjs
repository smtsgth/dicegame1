// src/ai.js の設定データ（項目の定義・プリセット）から purs/src/AIConfig.purs を作る
//   node purs/scripts/gen-aiconfig.mjs
// 関数（表示の書式・吹き出し・resolveAuto）は手で書いた部分をそのまま使い、データの部分だけを書き写す
import fs from 'fs';
import * as J from '../../src/ai.js';

const FMT = {
  '(v) => `${v}手`': 'Plain "" "手"',
  '(v) => `${v}マス`': 'Plain "" "マス"',
  '(v) => `${v.toFixed(2)}秒`': 'Fixed 2 "" "秒"',
  '(v) => `${Math.round(v * 100)}%`': 'Percent',
  '(v) => `Lv.${v}`': 'Plain "Lv." ""',
  '(v) => `×${v.toFixed(1)}`': 'Fixed 1 "×" ""',
};
const str = (s) => JSON.stringify(s);
const num = (v) => (Number.isInteger(v) ? v.toFixed(1) : String(v));
const lit = (v) => (typeof v === 'boolean' ? String(v) : num(v));
const keys = Object.keys(J.AI_LEVELS.easy);
const boolKeys = keys.filter((k) => typeof J.AI_LEVELS.easy[k] === 'boolean');
const numKeys = keys.filter((k) => !boolKeys.includes(k));

const defs = J.AI_PARAM_DEFS.map((d) => {
  const fmt = d.fmt ? FMT[d.fmt.toString()] : null;
  if (d.fmt && !fmt) throw new Error('知らない書式: ' + d.fmt);
  return `{ key: ${str(d.key)}, label: ${str(d.label)}, kind: ${d.type === 'bool' ? 'BoolItem' : 'RangeItem'}` +
    `, min: ${num(d.min ?? 0)}, max: ${num(d.max ?? 0)}, step: ${num(d.step ?? 0)}` +
    `, fmt: ${fmt ? `Just (${fmt})` : 'Nothing'}, tip: ${d.tip ? `Just ${str(d.tip)}` : 'Nothing'}, off: ${!!d.off} }`;
});
const level = (L) => '  { ' + keys.map((k) => `${k}: ${lit(L[k])}`).join(', ') + ' }';
const tmpl = fs.readFileSync(new URL('./AIConfig.template.purs', import.meta.url), 'utf8');
const out = tmpl
  .replace('{{LEVEL_TYPE}}', '  { ' + keys.map((k) => `${k} :: ${boolKeys.includes(k) ? 'Boolean' : 'Number'}`).join('\n  , ') + '\n  }')
  .replace('{{DEFS}}', '[ ' + defs.join('\n  , ') + '\n  ]')
  .replace('{{LEVELS}}', Object.entries(J.AI_LEVELS).map(([n, L]) => `${n}Level :: Level\n${n}Level =\n${level(L)}`).join('\n\n'))
  .replace('{{LEVEL_LIST}}', '[ ' + Object.keys(J.AI_LEVELS).map((n) => `Tuple ${str(n)} ${n}Level`).join(', ') + ' ]')
  .replace('{{LEVEL_NAMES}}', '[ ' + Object.entries(J.AI_LEVEL_NAMES).map(([k, v]) => `Tuple ${str(k)} ${str(v)}`).join(', ') + ' ]')
  .replace('{{SET_ZERO}}', numKeys.map((k) => `  ${str(k)} -> l { ${k} = 0.0 }`).join('\n'))
  .replace('{{GET_NUM}}', numKeys.map((k) => `  ${str(k)} -> Just l.${k}`).join('\n'));
fs.writeFileSync(new URL('../src/AIConfig.purs', import.meta.url), out);
console.log(`AIConfig.purs: ${J.AI_PARAM_DEFS.length} items, ${Object.keys(J.AI_LEVELS).length} levels, ${keys.length} keys`);
