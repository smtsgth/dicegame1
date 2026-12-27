// 魂：お題を解けなかった時に、倒れた生き物の体から抜けて昇っていく白いおばけ
import * as THREE from '../../vendor/three.module.min.js';
import { SOUL } from '../data/motion.js';
import { scene } from './core.js';

let soul = null; // 魂の3D（初めて使う時に作り、使い回す）

// しずく形の体と、2つの目
function makeSoul() {
  const g = new THREE.Group();
  // 向こうが透ける、影の付かない材質
  const seeThrough = (color) => new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.8, depthWrite: false });
  const mat = seeThrough(SOUL.color), eyeMat = seeThrough(SOUL.eye);
  // 丸い頭と、下へ細くなる尾
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.2, 16, 12), mat); head.position.y = 0.12; g.add(head);
  const tail = new THREE.Mesh(new THREE.ConeGeometry(0.17, 0.42, 14), mat); tail.rotation.x = Math.PI; tail.position.y = -0.16; g.add(tail);
  for (const sx of [-1, 1]) { const e = new THREE.Mesh(new THREE.SphereGeometry(0.025, 8, 6), eyeMat); e.position.set(sx * 0.07, 0.16, 0.18); g.add(e); }
  // 濃さをまとめて変えられるよう、材質を覚えておく
  g.userData.mats = [mat, eyeMat];
  g.visible = false; scene.add(g);
  return g;
}
// 魂の位置と透明度を、倒れてからの時間 c.faint.t に合わせて決める。p：抜け出す所（体のまん中）
export function poseSoul(c, p) {
  if (!soul) soul = makeSoul();
  const t = c.faint.t - SOUL.wait;
  if (t < 0) { soul.visible = false; return; }
  const k = Math.min(1, t / SOUL.rise);
  soul.visible = k < 1;
  // ゆらゆら揺れながら、少しずつ大きくなって昇る
  soul.position.set(p.x + Math.sin(t * 4) * SOUL.sway * k, p.y + 0.2 + k * SOUL.up, p.z);
  soul.rotation.set(0, c.yawS + Math.sin(t * 3) * 0.3, Math.sin(t * 4) * 0.25);
  soul.scale.setScalar(1 + k * SOUL.grow);
  // すっと現れて、終わりへ向けて薄くなる
  const [shown, fading] = SOUL.fade, op = SOUL.alpha * (k < shown ? k / shown : 1 - Math.max(0, (k - fading) / (1 - fading)));
  for (const m of soul.userData.mats) m.opacity = op;
}
// 魂を隠す（起き上がった時）
export function hideSoul() { if (soul) soul.visible = false; }
