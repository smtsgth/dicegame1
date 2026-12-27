// ゴースト：「同じ盤面でもう一度」の時に、前の自分の動きを半透明で見せる
import { buildCreature } from '../creatures.js';
import { settings } from '../game/settings.js';
import { scene } from './core.js';
import { G } from './state.js';
import { rep } from './replay.js';

let gmesh = null, gtrack = null, gscore = null; // 透けて見せる影の体・動いた跡・得点の表示
// 半透明にした材質の写し
function ghostMat(m) {
  // 体の材質を写して薄くする（元の材質を変えると、ほかの生き物まで透ける）
  const c = m.clone(); c.transparent = true; c.opacity = 0.38; c.depthWrite = false;
  return c;
}
// ゴースト（自分の過去の動きを半透明で見せる）を消す
function ghostClear() { if (gmesh) { scene.remove(gmesh); gmesh = null; } gtrack = null; if (gscore) gscore.hidden = true; }
rep.onStart = (seed) => {
  ghostClear();
  if (!seed || !rep.ghost) { rep.ghost = null; return; }
  gtrack = rep.ghost.track; rep.ghost = null;
  gmesh = buildCreature(settings.species, settings.color);
  gmesh.traverse((o) => { if (o.material) o.material = Array.isArray(o.material) && o.material.length > 1 ? o.material.map(ghostMat) : ghostMat([].concat(o.material)[0]); });
  scene.add(gmesh);
  if (!gscore) { gscore = document.createElement('div'); gscore.id = 'ghostscore'; document.body.appendChild(gscore); }
  gscore.hidden = false;
};
// 毎フレーム：ゴーストを、記録した動き（時刻ごとの位置・向き・得点）を補間して動かす
export function ghostTick() {
  if (!gmesh || (G.state !== 'play' && G.state !== 'over')) return;
  const t = G.elapsed, a = gtrack; let i = 0;
  while (i < a.length - 1 && a[i + 1][0] <= t) i++;
  // 前後2つの記録の間を、時間の割合 k でつなぐ
  const p = a[i], q = a[Math.min(i + 1, a.length - 1)], k = q[0] > p[0] ? Math.min(1, Math.max(0, (t - p[0]) / (q[0] - p[0]))) : 0;
  gmesh.position.set(p[1] + (q[1] - p[1]) * k, p[2] + (q[2] - p[2]) * k, p[3] + (q[3] - p[3]) * k);
  gmesh.rotation.y = p[4] + (q[4] - p[4]) * k;
  gscore.textContent = `👻 ゴースト ${p[5].toLocaleString()}`;
}
