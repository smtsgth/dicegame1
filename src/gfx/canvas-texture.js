// キャンバスに描いた絵を、3D の表面に貼るテクスチャにする
import * as THREE from '../../vendor/three.module.min.js';

// 幅 w・高さ h のキャンバスを作り、draw(描く道具, キャンバス) で描いて、テクスチャにして返す。
// 色は画面と同じ見え方（sRGB）として扱う。repeat：端がつながるように、くり返して貼るか
export function canvasTexture(w, h, draw, repeat = false) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  draw(c.getContext('2d'), c);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}
