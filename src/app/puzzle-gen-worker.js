// お題を自動で作る Web Worker：難しさ・問題数・条件（plan：手数 m・連鎖数 c・本数 k。0 は無効）を受け取り、専用ソルバーで解けることを確かめた問題を 1 問ずつ返す
import { pad } from '../game/puzzle-check.js';
import { LEVELS, generateOne, setAll } from '../game/puzzle-gen.js';
import { setSeed } from '../game/puzzle-rand.js';
import { generatePlanned, hasPlan } from '../game/puzzle-plan-gen.js';

onmessage = (e) => {
  // 頼まれた数だけ作る。all は「全部消す」だけ、plan は手数・連鎖・本数の条件
  const { id, level, count, seed, all, plan } = e.data;
  setAll(all); setSeed(seed);
  // keys：同じ問題を2度出さないための覚え
  const L = LEVELS.find((l) => l.key === level), keys = new Set(), t0 = Date.now();
  let made = 0, tries = 0;
  while (made < count && Date.now() - t0 < 25000) {
    tries++;
    const P = hasPlan(plan) ? generatePlanned(L, plan) : generateOne(L); if (!P) continue;
    const key = P.N + P.s.join(',') + P.d.split(' ').sort().join('|'); if (keys.has(key)) continue;
    const Q = pad(P); if (!Q) continue;   // 8×8 の盤面の中に置いても答えが通るものだけ
    keys.add(key); made++;
    postMessage({ id, puzzle: Q, made, tries });
  }
  postMessage({ id, done: true, made, tries });
};
