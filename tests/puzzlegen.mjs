// お題の自動作成：Node だけで（ブラウザなしで）各段階の問題を作り、
//   ① 8×8 の盤面に置いて答えが通る問題だけが出ること ② 同じ種なら同じ問題ができること ③ 難しさの手数の範囲に入ること を確かめる
import { LEVELS, generateOne, pad, setAll, setSeed } from '../src/game/puzzle-gen.js';

const PER = 4, KEYS = ['l1', 'l2', 'l3', 'l4', 'l5', 'l6', 'l7'];   // 深い段階は時間がかかるので、速い段階だけ
setAll(false);
let made = 0, fails = 0;
// 難易度 L の問題を、乱数の種 seed で作る
const run = (seed, L) => {
  setSeed(seed); const out = [];
  for (let tries = 0; out.length < PER && tries < 4000; tries++) { const P = generateOne(L); const Q = P && pad(P); if (Q) out.push(Q); }
  return out;
};
for (const k of KEYS) {
  const L = LEVELS.find((l) => l.key === k), a = run(7, L), b = run(7, L);
  const same = JSON.stringify(a) === JSON.stringify(b);
  const inRange = a.every((P) => P.N === 8 && P.m >= L.depth[0] && P.m <= L.depth[1] + L.slack && P.a.length > 0);
  const ok = a.length === PER && same && inRange;
  made += a.length; if (!ok) fails++;
  console.log(`${ok ? 'OK' : 'NG'}  ${k}  ${a.length}問${same ? '' : '　種が同じでも違う問題になった'}${inRange ? '' : '　手数・盤面が範囲外'}`);
}
console.log(JSON.stringify({ test: 'puzzlegen', levels: KEYS.length, made, fails }));
process.exit(fails ? 1 : 0);
