// お題の自動作成：Node だけで（ブラウザなしで）各段階の問題を作り、
//   ① 8×8 の盤面に置いて答えが通る問題だけが出ること ② 同じ種なら同じ問題ができること ③ 難しさの手数の範囲に入ること を確かめる
//   ④ 条件つき（手数・連鎖数・本数）は、決めた手数ちょうどで、条件も満たして解けること
import { pad } from '../src/game/puzzle-check.js';
import { LEVELS, generateOne, setAll } from '../src/game/puzzle-gen.js';
import { setSeed } from '../src/game/puzzle-rand.js';
import { generateLevel, generatePlanned, planMin } from '../src/game/puzzle-plan-gen.js';

const PER = 4, KEYS = ['l1', 'l2', 'l3', 'l4'];   // 探索で作る段階のうち、速いものだけ
setAll(false);
let made = 0, fails = 0; // 作れた問題の数・違反の数
// 難易度 L の問題を、乱数の種 seed で作る
const run = (seed, L) => { // 種を決めて PER 問作る
  setSeed(seed); const out = [];
  for (let tries = 0; out.length < PER && tries < 4000; tries++) { const P = generateOne(L); const Q = P && pad(P); if (Q) out.push(Q); }
  return out;
};
for (const k of KEYS) {
  // 2回作って、同じ種なら同じ問題になるかを見る
  const L = LEVELS.find((l) => l.key === k), a = run(7, L), b = run(7, L);
  const same = JSON.stringify(a) === JSON.stringify(b);
  const inRange = a.every((P) => P.N === 8 && P.m >= L.depth[0] && P.m <= L.depth[1] + L.slack && P.a.length > 0);
  const ok = a.length === PER && same && inRange;
  made += a.length; if (!ok) fails++;
  console.log(`${ok ? 'OK' : 'NG'}  ${k}  ${a.length}問${same ? '' : '　種が同じでも違う問題になった'}${inRange ? '' : '　手数・盤面が範囲外'}`);
}
// 条件 [手数, 連鎖数, 本数]（0 は無効）。solves（pad の中）が、答えで全部消えて連鎖数・本数も足りるかを見る
for (const [m, c, k] of [[1, 0, 0], [30, 0, 0], [0, 10, 0], [0, 0, 10], [30, 10, 0], [30, 0, 10], [30, 10, 10], [8, 3, 2], [0, 10, 10]]) {
  // やさしい・中くらい・難しい段階で、それぞれ試す
  for (const L of [LEVELS[0], LEVELS[4], LEVELS[9]]) {
    const gen = () => { setSeed(11); for (let t = 0; t < 60; t++) { const P = generatePlanned(L, { m, c, k }); if (P) return P; } return null; };
    const P = gen(), ok = !!P && !!pad(P) && (m ? P.m === m : P.m >= planMin({ c, k })) && (P.c || 0) === c && (P.k || 0) === k && JSON.stringify(P) === JSON.stringify(gen());
    if (P) made++; if (!ok) fails++;
    console.log(`${ok ? 'OK' : 'NG'}  条件 手数${m}・連鎖数${c}・本数${k}  ${L.key}  ${P ? `${P.m}手・${P.N}×${P.N}` : '作れない'}`);
  }
}
// 条件を決めていない上の段階（L.plan で組み立てる）：決めた手数と連鎖数の問題が作れること
for (const L of LEVELS.filter((l) => l.plan)) {
  const gen = () => { setSeed(5); for (let t = 0; t < 60; t++) { const P = generateLevel(L); if (P) return P; } return null; };
  const P = gen(), ok = !!P && !!pad(P) && P.m === L.plan.m && P.c === L.plan.c && JSON.stringify(P) === JSON.stringify(gen());
  if (P) made++; if (!ok) fails++;
  console.log(`${ok ? 'OK' : 'NG'}  ${L.key}  ${P ? `${P.m}手・${P.c}チェイン` : '作れない'}`);
}
// 5手では4連鎖・3本は組めないので、作れないのが正しい
if (generatePlanned(LEVELS[4], { m: 5, c: 4, k: 3 })) { fails++; console.log('NG  手数が足りない条件で問題ができた'); }
console.log(JSON.stringify({ test: 'puzzlegen', levels: KEYS.length, made, fails }));
process.exit(fails ? 1 : 0);
