// 名札（生き物の頭の上の名前）。大きさ・字体・色は data/display.js の NAME_TAG
import * as THREE from '../../vendor/three.module.min.js';
import { NAME_TAG } from '../data/display.js';
import { canvasTexture } from './canvas-texture.js';

// 名札の絵を描く：文字の幅に合わせた、色 color の角丸の帯に、白い文字
function drawTag(g, text, color) {
  const { size: [W, H], font, band, pad, maxWidth, text: ink, edge } = NAME_TAG;
  g.clearRect(0, 0, W, H);
  g.font = font;
  const w = Math.min(maxWidth, g.measureText(text).width + pad); // 長い名前でも maxWidth まで
  g.fillStyle = color;
  g.beginPath(); g.roundRect((W - w) / 2, 8, w, band, band / 2); g.fill();
  // 白い文字に、うすい黒のふち
  g.fillStyle = ink; g.textAlign = 'center'; g.textBaseline = 'middle';
  [g.strokeStyle, g.lineWidth] = edge;
  g.strokeText(text, W / 2, H / 2); g.fillText(text, W / 2, H / 2);
}
// 名札を、常にカメラを向く板にして返す。字体が読み込まれたら描き直す
export function makeLabel(text, color) {
  const { size, font, scale } = NAME_TAG;
  let draw; // 同じ絵を描き直す関数（字体が読み込まれる前と後で使う）
  const tex = canvasTexture(...size, (g) => { draw = () => drawTag(g, text, color); draw(); });
  if (document.fonts && !document.fonts.check(font, text)) document.fonts.load(font, text).then(() => { draw(); tex.needsUpdate = true; }).catch(() => {});
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, depthTest: false, transparent: true }));
  s.scale.set(...scale, 1);
  s.renderOrder = 10; // ほかの物より後に描いて、いつも手前に見せる
  return s;
}
// 名札を盤から外し、絵のメモリを空ける（画面の無い所の空の入れ物は、外すだけ）
export function dropLabel(s) {
  s.removeFromParent();
  s.material?.map?.dispose(); s.material?.dispose();
}
