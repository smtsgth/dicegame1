// 魂：お題を解けなかった時に、倒れた生き物の体から抜けて昇っていく白いおばけ
import * as THREE from '../../vendor/three.module.min.js';
import { scene } from './core.js';

const WAIT = 0.45, RISE = 2.2; // 倒れてから抜け出すまで・昇りきるまで（秒）
let soul = null; // 魂の3D（初めて使う時に作り、使い回す）

// しずく形の体と、2つの目
function makeSoul() {
  const g = new THREE.Group();
  const seeThrough = (color) => new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.8, depthWrite: false });
  const mat = seeThrough(0xffffff), eyeMat = seeThrough(0x5a6a90);
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.2, 16, 12), mat); head.position.y = 0.12; g.add(head);
  const tail = new THREE.Mesh(new THREE.ConeGeometry(0.17, 0.42, 14), mat); tail.rotation.x = Math.PI; tail.position.y = -0.16; g.add(tail);
  for (const sx of [-1, 1]) { const e = new THREE.Mesh(new THREE.SphereGeometry(0.025, 8, 6), eyeMat); e.position.set(sx * 0.07, 0.16, 0.18); g.add(e); }
  g.userData.mats = [mat, eyeMat];
  g.visible = false; scene.add(g);
  return g;
}
// 魂の位置と透明度を、倒れてからの時間 c.faint.t に合わせて決める。p：抜け出す所（体のまん中）
export function poseSoul(c, p) {
  if (!soul) soul = makeSoul();
  const t = c.faint.t - WAIT;
  if (t < 0) { soul.visible = false; return; }
  const k = Math.min(1, t / RISE);
  soul.visible = k < 1;
  // ゆらゆら揺れながら、少しずつ大きくなって昇る
  soul.position.set(p.x + Math.sin(t * 4) * 0.2 * k, p.y + 0.2 + k * 2.0, p.z);
  soul.rotation.set(0, c.yawS + Math.sin(t * 3) * 0.3, Math.sin(t * 4) * 0.25);
  soul.scale.setScalar(1.0 + k * 0.7);
  // すっと現れて、終わりへ向けて薄くなる
  const op = 0.92 * (k < 0.12 ? k / 0.12 : 1 - Math.max(0, (k - 0.65) / 0.35));
  for (const m of soul.userData.mats) m.opacity = op;
}
// 魂を隠す（起き上がった時）
export function hideSoul() { if (soul) soul.visible = false; }
