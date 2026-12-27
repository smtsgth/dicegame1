// 名札（生き物の頭の上の名前）
import * as THREE from '../../vendor/three.module.min.js';

// 名札の絵（文字）を描いたキャンバスを、常にカメラを向く板にして返す。フォントが読み込まれたら描き直す
export function makeLabel(text, color) {
  const c = document.createElement('canvas');
  c.width = 256; c.height = 72;
  const g = c.getContext('2d');
  const font = 'bold 40px "MofuMaru","Hiragino Maru Gothic ProN","Hiragino Sans","Yu Gothic UI",sans-serif';
  // 書体が読み込まれる前と後で同じものを描き直せるよう、関数にしておく
  const draw = () => {
    g.clearRect(0, 0, 256, 72);
    g.font = font;
    // 文字の幅に合わせた角丸の帯（長い名前は 240 まで）
    const w = Math.min(240, g.measureText(text).width + 36);
    g.fillStyle = color;
    g.beginPath(); g.roundRect((256 - w) / 2, 8, w, 54, 27); g.fill();
    // 白い文字に、うすい黒のふち
    g.fillStyle = '#fff'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.lineWidth = 6; g.strokeStyle = 'rgba(0,0,0,.25)';
    g.strokeText(text, 128, 36); g.fillText(text, 128, 36);
  };
  draw();
  const tex = new THREE.CanvasTexture(c);
  // 丸文字の字体の読み込みが終わっていなければ、読み込んでから描き直す
  if (document.fonts && !document.fonts.check(font, text)) document.fonts.load(font, text).then(() => { draw(); tex.needsUpdate = true; }).catch(() => {});
  tex.colorSpace = THREE.SRGBColorSpace;
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, depthTest: false, transparent: true }));
  s.scale.set(1.1, 0.31, 1);
  s.renderOrder = 10;
  return s;
}
