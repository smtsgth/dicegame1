// サイコロの見た目：目のテクスチャ（6面を1枚に並べた画像）と、面ごとに目を貼った立方体
import * as THREE from '../../vendor/three.module.min.js';
import { PIP_COLORS } from '../game/constants.js';

// 立方体の面（+x −x +y −y +z −z）に貼る目の順（3・4・1・6・2・5。向い合う面の和が7）
const FACE_ORDER = [3, 4, 1, 6, 2, 5];
// 6つの目を並べた1枚のテクスチャ（アトラス）を、キャンバスに描いて作る
export function makeDiceAtlas(renderer) {
  // 1つの目を 256×256 で描き、横3×縦2に並べる
  const S = 256;
  const c = document.createElement('canvas');
  c.width = S * 3; c.height = S * 2;
  const g = c.getContext('2d');
  // 目ごとの点の位置（0〜1）
  const P = {
    1: [[.5, .5]], 2: [[.27, .27], [.73, .73]], 3: [[.25, .25], [.5, .5], [.75, .75]],
    4: [[.27, .27], [.73, .27], [.27, .73], [.73, .73]],
    5: [[.25, .25], [.75, .25], [.5, .5], [.25, .75], [.75, .75]],
    6: [[.27, .24], [.73, .24], [.27, .5], [.73, .5], [.27, .76], [.73, .76]],
  };
  for (let v = 1; v <= 6; v++) {
    const ox = ((v - 1) % 3) * S, oy = Math.floor((v - 1) / 3) * S;
    // 角の丸い象牙色の面。すき間の灰色がふちの影になる
    g.fillStyle = '#c9c1b2'; g.fillRect(ox, oy, S, S);
    g.fillStyle = '#fbf7ee';
    g.beginPath(); g.roundRect(ox + 8, oy + 8, S - 16, S - 16, 40); g.fill();
    // ふちへ向けて少し暗くする
    const grd = g.createRadialGradient(ox + S / 2, oy + S / 2, S * .2, ox + S / 2, oy + S / 2, S * .7);
    grd.addColorStop(0, 'rgba(255,255,255,0)'); grd.addColorStop(1, 'rgba(160,150,130,.25)');
    g.fillStyle = grd; g.fillRect(ox, oy, S, S);
    // 1の目だけ点を大きく
    const pr = v === 1 ? S * 0.15 : S * 0.085;
    for (const [px, py] of P[v]) {
      g.fillStyle = PIP_COLORS[v];
      g.beginPath(); g.arc(ox + px * S, oy + py * S, pr, 0, Math.PI * 2); g.fill();
      // 点の左上に小さな光
      g.fillStyle = 'rgba(255,255,255,.35)';
      g.beginPath(); g.arc(ox + px * S - pr * .3, oy + py * S - pr * .3, pr * .3, 0, Math.PI * 2); g.fill();
    }
  }
  // 1枚の絵にする。斜めから見てもぼやけないよう、異方性フィルタを最大にする
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = renderer.capabilities.getMaxAnisotropy();
  return tex;
}
// 立方体の形（少し小さめ）を作り、面ごとに、アトラスの該当する目の UV を割り当てる
export function makeDiceGeometry() {
  const geo = new THREE.BoxGeometry(0.96, 0.96, 0.96);
  const uv = geo.attributes.uv;
  // 立方体の面 f に、目 v のマスの範囲を割り当てる
  for (let f = 0; f < 6; f++) {
    const v = FACE_ORDER[f], col = (v - 1) % 3, row = Math.floor((v - 1) / 3);
    for (let i = 0; i < 4; i++) {
      const k = f * 4 + i;
      // 元の絵の座標（0〜1）を、並べた絵の (col, row) のマスへ縮めて移す
      uv.setXY(k, (col + uv.getX(k)) / 3, (1 - row + uv.getY(k)) / 2);
    }
  }
  return geo;
}
