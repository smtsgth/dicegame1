// 演出で使う光の絵（丸い光・光の柱・十字のきらめき）を、キャンバスに描いて作る
import * as THREE from '../../vendor/three.module.min.js';

const SIZE = 128;
// 描く関数 draw から、テクスチャを作る
function makeTexture(draw) {
  const c = document.createElement('canvas'); c.width = c.height = SIZE; draw(c.getContext('2d'));
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}
// 丸い光
const drawGlow = (g) => {
  const gr = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.25, 'rgba(255,255,255,.55)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = gr; g.fillRect(0, 0, 128, 128);
};
// 光の柱
const drawBeam = (g) => {
  const gr = g.createLinearGradient(0, 128, 0, 0);
  gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.5, 'rgba(255,255,255,.35)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = gr; g.fillRect(0, 0, 128, 128);
  // 縦の筋
  for (let i = 0; i < 14; i++) { g.fillStyle = `rgba(255,255,255,${0.15 + Math.random() * 0.25})`; g.fillRect(Math.random() * 128, 0, 2 + Math.random() * 4, 128); }
};
// 十字のきらめき
const drawStar = (g) => {
  g.translate(64, 64);
  const gr = g.createRadialGradient(0, 0, 0, 0, 0, 22);
  gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = gr; g.beginPath(); g.arc(0, 0, 22, 0, 7); g.fill();
  for (const [w, l, a] of [[5, 62, 0], [5, 62, Math.PI / 2], [3, 36, Math.PI / 4], [3, 36, -Math.PI / 4]]) {
    g.save(); g.rotate(a);
    const lg = g.createLinearGradient(-l, 0, l, 0);
    lg.addColorStop(0, 'rgba(255,255,255,0)'); lg.addColorStop(0.5, 'rgba(255,255,255,1)'); lg.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = lg; g.beginPath(); g.ellipse(0, 0, l, w, 0, 0, 7); g.fill(); g.restore();
  }
};
export const glowTexture = () => makeTexture(drawGlow);
export const beamTexture = () => makeTexture(drawBeam);
export const starTexture = () => makeTexture(drawStar);
