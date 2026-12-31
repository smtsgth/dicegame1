// CPU 設定の窓の 3D プレビュー（小さな描画窓）。描くのは main.js のループ
import * as THREE from '../../vendor/three.module.min.js';
import { AI_PREVIEW } from '../data/display.js';
import { buildCreature } from '../creatures.js';
import { canvasTexture } from '../gfx/canvas-texture.js';
import { createPortrait } from '../gfx/portrait.js';
import { speciesIcon } from './icons.js';
import { $ } from './core.js';

const ratio = Math.min(window.devicePixelRatio, 2), { size, eye, look, mark } = AI_PREVIEW;
// 選んでいる生き物は選んだ色で、ほかは1番目の色で
export const spIcon = (i, c = 0) => { const u = speciesIcon(i, Math.max(0, c)); return u ? `<img class="ic" src="${u}" alt=""/>` : ''; };

// CPU 設定の窓の小さな画面
export const { renderer: aiPvRenderer, scene: aiPvScene, cam: aiPvCam } = createPortrait({ canvas: $('aipreview'), size, ratio, eye, look });
export let aiPvMesh = null, aiPvQ = null; // 今見せている生き物・「おまかせ」の ? の札
// 「おまかせ」の時に出す ? の札（いつもカメラの方を向く）。1度だけ作って使い回す
let question = null;
// 「？」を描いた板（中身が分からない時の見本に使う）
function questionSprite() {
  if (question) return question;
  const t = canvasTexture(128, 128, (g) => { g.fillStyle = '#ffe27a'; g.font = 'bold 100px "MofuMaru", sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('?', 64, 70); });
  const q = new THREE.Sprite(new THREE.SpriteMaterial({ map: t })); q.position.y = mark.y; q.scale.setScalar(mark.size);
  return (question = q);
}
// CPU 設定のプレビューに、種族 sp・色 col の生き物を出す（前のものは外す）
export function aiPreviewSet(sp, col) {
  // 前のものを外してから付け替える
  if (aiPvMesh) aiPvScene.remove(aiPvMesh);
  if (aiPvQ) aiPvScene.remove(aiPvQ);
  aiPvMesh = aiPvQ = null;
  if (sp >= 0) {
    aiPvMesh = buildCreature(sp, col >= 0 ? col : 0);
    aiPvMesh.scale.setScalar(1); // 盤の上では少し大きく作られる（BODY.size）ので、等倍に戻す
    aiPvScene.add(aiPvMesh);
  } else {
    aiPvQ = questionSprite();
    aiPvScene.add(aiPvQ);
  }
}
