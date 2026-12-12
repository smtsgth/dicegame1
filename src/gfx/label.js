// 名札（生き物の頭の上の名前）
import * as THREE from '../../vendor/three.module.min.js';

export function makeLabel(text, color) {
  const c = document.createElement('canvas');
  c.width = 256; c.height = 72;
  const g = c.getContext('2d');
  g.font = 'bold 40px "Hiragino Maru Gothic ProN","Hiragino Sans","Yu Gothic UI",sans-serif';
  const w = Math.min(240, g.measureText(text).width + 36);
  g.fillStyle = color;
  g.beginPath(); g.roundRect((256 - w) / 2, 8, w, 54, 27); g.fill();
  g.fillStyle = '#fff'; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.lineWidth = 6; g.strokeStyle = 'rgba(0,0,0,.25)';
  g.strokeText(text, 128, 36); g.fillText(text, 128, 36);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, depthTest: false, transparent: true }));
  s.scale.set(1.1, 0.31, 1);
  s.renderOrder = 10;
  return s;
}
