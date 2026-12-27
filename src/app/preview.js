// 生き物選びと CPU 設定の 3D プレビュー（小さな描画窓が 2 つ）。描くのは main.js のループ
import * as THREE from '../../vendor/three.module.min.js';
import { buildCreature } from '../creatures.js';
import { createPortrait } from '../gfx/portrait.js';
import { speciesIcon } from './icons.js';
import { $ } from './core.js';

const ratio = Math.min(window.devicePixelRatio, 2), eye = [0, 1.0, 2.6], look = [0, 0.42, 0]; // 少し上から見下ろす
// 生き物を選ぶ欄の、回して見せる小さな画面
export const { renderer: pvRenderer, scene: pvScene, cam: pvCam } = createPortrait({ canvas: $('preview'), size: 160, ratio, eye, look });
// いま見せている生き物
export let pvMesh = null;
// 足元の丸い台
const pvPedestal = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.6, 0.08, 40), new THREE.MeshStandardMaterial({ color: 0xffe9a8 }));
pvPedestal.position.y = -0.04; pvScene.add(pvPedestal);

// 選んでいる生き物は選んだ色で、ほかは1番目の色で
export const spIcon = (i, c = 0) => { const u = speciesIcon(i, Math.max(0, c)); return u ? `<img class="ic" src="${u}" alt=""/>` : ''; };

// CPU 設定の窓の小さな画面（カメラは上と同じものを使う）
export const { renderer: aiPvRenderer, scene: aiPvScene } = createPortrait({ canvas: $('aipreview'), size: 120, ratio, eye, look });
export let aiPvMesh = null, aiPvQ = null; // 今見せている生き物・「おまかせ」の ? の札
// 「おまかせ」の時に出す ? の札（いつもカメラの方を向く）
function questionSprite() {
  const c = document.createElement('canvas'); c.width = c.height = 128;
  const g = c.getContext('2d'); g.fillStyle = '#ffe27a'; g.font = 'bold 100px "MofuMaru", sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('?', 64, 70);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  const q = new THREE.Sprite(new THREE.SpriteMaterial({ map: t })); q.position.y = 0.45; q.scale.setScalar(0.8);
  return q;
}
// CPU 設定のプレビューに、種族 sp・色 col の生き物を出す（前のものは外す）
export function aiPreviewSet(sp, col) {
  // 前のものを外してから付け替える
  if (aiPvMesh) aiPvScene.remove(aiPvMesh);
  if (aiPvQ) aiPvScene.remove(aiPvQ);
  aiPvMesh = aiPvQ = null;
  if (sp >= 0) {
    aiPvMesh = buildCreature(sp, col >= 0 ? col : 0);
    aiPvMesh.scale.setScalar(1); // 盤の上では 1.15 倍で作られるので、等倍に戻す
    aiPvScene.add(aiPvMesh);
  } else {
    aiPvQ = questionSprite();
    aiPvScene.add(aiPvQ);
  }
}

// 選んでいる生き物のプレビューを入れ替える
export function pickerPreviewSet(species, color) {
  if (pvMesh) pvScene.remove(pvMesh);
  pvMesh = buildCreature(species, color);
  pvMesh.scale.setScalar(1); // 盤の上では 1.15 倍で作られるので、等倍に戻す
  pvScene.add(pvMesh);
}
