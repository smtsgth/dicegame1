// 生き物選びと CPU 設定の 3D プレビュー（小さな描画窓が 2 つ）。描くのは main.js のループ
import * as THREE from '../../vendor/three.module.min.js';
import { buildCreature } from '../creatures.js';
import { speciesIcon } from './icons.js';
import { $ } from './core.js';

// 生き物を選ぶ欄の、回して見せる小さな画面
const pvCanvas = $('preview');
// 描く道具。背景は透明にして、窓の色を見せる
export const pvRenderer = new THREE.WebGLRenderer({ canvas: pvCanvas, antialias: true, alpha: true });
pvRenderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
pvRenderer.setSize(160, 160, false);
pvRenderer.outputColorSpace = THREE.SRGBColorSpace;
export const pvScene = new THREE.Scene();
// 空からの光と、斜め前からの光
pvScene.add(new THREE.HemisphereLight(0xffffff, 0x8899aa, 1.8));
const pvLight = new THREE.DirectionalLight(0xffffff, 1.6); pvLight.position.set(2, 3, 3); pvScene.add(pvLight);
// 少し上から見下ろす
export const pvCam = new THREE.PerspectiveCamera(30, 1, 0.1, 20);
pvCam.position.set(0, 1.0, 2.6); pvCam.lookAt(0, 0.42, 0);
// いま見せている生き物
export let pvMesh = null;
// 足元の丸い台
const pvPedestal = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.6, 0.08, 40), new THREE.MeshStandardMaterial({ color: 0xffe9a8 }));
pvPedestal.position.y = -0.04; pvScene.add(pvPedestal);

// 選んでいる生き物は選んだ色で、ほかは1番目の色で
export const spIcon = (i, c = 0) => { const u = speciesIcon(i, Math.max(0, c)); return u ? `<img class="ic" src="${u}" alt=""/>` : ''; };

// CPU 設定画面のプレビュー
export const aiPvRenderer = new THREE.WebGLRenderer({ canvas: $('aipreview'), antialias: true, alpha: true });
aiPvRenderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
aiPvRenderer.setSize(120, 120, false);
aiPvRenderer.outputColorSpace = THREE.SRGBColorSpace;
// CPU設定の生き物の画面（描く道具は上と同じものを使い回す）
export const aiPvScene = new THREE.Scene();
aiPvScene.add(new THREE.HemisphereLight(0xffffff, 0x8899aa, 1.8));
// 上の画面と同じ光
const aiPvLight = new THREE.DirectionalLight(0xffffff, 1.6); aiPvLight.position.set(2, 3, 3); aiPvScene.add(aiPvLight);
export let aiPvMesh = null, aiPvQ = null; // 今見せている生き物・「おまかせ」の ? の札
// CPU 設定のプレビューに、種族 sp・色 col の生き物を出す（前のものは外す）
export function aiPreviewSet(sp, col) {
  // 前のものを外してから付け替える
  if (aiPvMesh) aiPvScene.remove(aiPvMesh);
  if (aiPvQ) aiPvScene.remove(aiPvQ);
  aiPvMesh = aiPvQ = null;
  if (sp >= 0) {
    aiPvMesh = buildCreature(sp, col >= 0 ? col : 0);
    aiPvMesh.scale.setScalar(1);
    aiPvScene.add(aiPvMesh);
  } else {
    // おまかせ：? を絵に描いて、カメラの方を向く札にする
    const c = document.createElement('canvas'); c.width = c.height = 128;
    const g = c.getContext('2d'); g.fillStyle = '#ffe27a'; g.font = 'bold 100px "MofuMaru", sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('?', 64, 70);
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
    aiPvQ = new THREE.Sprite(new THREE.SpriteMaterial({ map: t })); aiPvQ.position.y = 0.45; aiPvQ.scale.setScalar(0.8);
    aiPvScene.add(aiPvQ);
  }
}


// 選んでいる生き物のプレビューを入れ替える
export function pickerPreviewSet(species, color) {
  if (pvMesh) pvScene.remove(pvMesh);
  pvMesh = buildCreature(species, color);
  pvMesh.scale.setScalar(1);
  pvScene.add(pvMesh);
}
