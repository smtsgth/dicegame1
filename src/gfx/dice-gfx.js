// サイコロの見た目：目のテクスチャ（6面を1枚に並べた画像）と、面ごとに目を貼った立方体
import * as THREE from '../../vendor/three.module.min.js';
import { DIE_FACE, PIP_SPOTS } from '../data/display.js';
import { canvasTexture } from './canvas-texture.js';
import { PIP_COLORS } from '../game/constants.js';

// 立方体の面（+x −x +y −y +z −z）に貼る目の順（3・4・1・6・2・5。向い合う面の和が7）
const FACE_ORDER = [3, 4, 1, 6, 2, 5];
const S = DIE_FACE.px; // 1つの目の絵の大きさ（ピクセル）
// 目 v の面を、左上が (ox, oy) の所に描く
function drawFace(g, v, ox, oy) {
  const { inset, round, dim } = DIE_FACE;
  // 角の丸い象牙色の面。すき間の灰色がふちの影になる
  g.fillStyle = DIE_FACE.gap; g.fillRect(ox, oy, S, S);
  g.fillStyle = DIE_FACE.ivory;
  g.beginPath(); g.roundRect(ox + inset, oy + inset, S - inset * 2, S - inset * 2, round); g.fill();
  // ふちへ向けて少し暗くする
  const mx = ox + S / 2, my = oy + S / 2, grd = g.createRadialGradient(mx, my, S * dim[0], mx, my, S * dim[1]);
  DIE_FACE.shade.forEach((col, at) => grd.addColorStop(at, col));
  g.fillStyle = grd; g.fillRect(ox, oy, S, S);
  const pr = S * DIE_FACE.pip[v === 1 ? 'one' : 'other']; // 点の半径。1の目だけ大きく
  for (const [px, py] of PIP_SPOTS[v]) drawPip(g, ox + px * S, oy + py * S, pr, PIP_COLORS[v]);
}
// 点を1つ描き、左上に小さな光を足す
function drawPip(g, x, y, r, color) {
  g.fillStyle = color; g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fill();
  const k = r * DIE_FACE.glint;
  g.fillStyle = DIE_FACE.shine; g.beginPath(); g.arc(x - k, y - k, k, 0, Math.PI * 2); g.fill();
}
// 6つの目を横3×縦2に並べた1枚のテクスチャ（アトラス）を作る。面ごとに別の絵にするより、描く回数が少なくて済む
export function makeDiceAtlas(renderer) {
  const tex = canvasTexture(S * 3, S * 2, (g) => { for (let v = 1; v <= 6; v++) drawFace(g, v, ((v - 1) % 3) * S, Math.floor((v - 1) / 3) * S); });
  tex.anisotropy = renderer.capabilities.getMaxAnisotropy(); // 斜めから見てもぼやけにくく
  return tex;
}
// 角を丸くする：面を 5×5 に分けた立方体の点を、ふちに寄せてから、内側の小さな立方体から半径 r の所へ動かす
function roundBox(size, r) {
  const geo = new THREE.BoxGeometry(size, size, size, 5, 5, 5), pos = geo.attributes.position, nor = geo.attributes.normal, uv = geo.attributes.uv;
  const h = size / 2, core = h - r, step = size / 5;
  const at = [-h, -h + r / 2, -core, core, h - r / 2, h]; // 分け目の新しい場所（丸める帯に点を集める）
  const move = (v) => at[Math.round((v + h) / step)];
  const p = new THREE.Vector3(), c = new THREE.Vector3(), face = new THREE.Vector3();
  for (let i = 0; i < pos.count; i++) {
    p.fromBufferAttribute(pos, i); face.fromBufferAttribute(nor, i);
    const old = [p.x, p.y, p.z];
    p.set(move(p.x), move(p.y), move(p.z));
    // 目の絵がずれないように、UV も同じだけ動かす（面の中で動いた分。向きは元の点との対応で決まる）
    const uAxis = face.x ? 2 : 0, vAxis = face.y ? 2 : 1, was = [uv.getX(i), uv.getY(i)];
    const now = [uAxis, vAxis].map((a, k) => { const dir = Math.sign((was[k] - 0.5) * old[a]) || 1; return 0.5 + dir * p.getComponent(a) / size; });
    uv.setXY(i, Math.abs(old[uAxis]) < 1e-6 ? was[0] : now[0], Math.abs(old[vAxis]) < 1e-6 ? was[1] : now[1]);
    c.copy(p).clampScalar(-core, core);
    p.sub(c).normalize();
    nor.setXYZ(i, p.x, p.y, p.z);
    p.multiplyScalar(r).add(c);
    pos.setXYZ(i, p.x, p.y, p.z);
  }
  return geo;
}
// 立方体の形（少し小さめ）を作り、面ごとに、アトラスの該当する目の UV を割り当てる。round：角を丸くする
export function makeDiceGeometry(round = false) {
  const geo = round ? roundBox(DIE_FACE.size, DIE_FACE.bevel) : new THREE.BoxGeometry(DIE_FACE.size, DIE_FACE.size, DIE_FACE.size);
  const uv = geo.attributes.uv, each = uv.count / 6; // 1面の点の数
  // 立方体の面 f に、目 v のマスの範囲を割り当てる
  for (let f = 0; f < 6; f++) {
    const v = FACE_ORDER[f], col = (v - 1) % 3, row = Math.floor((v - 1) / 3);
    for (let i = 0; i < each; i++) {
      const k = f * each + i;
      // 元の絵の座標（0〜1）を、並べた絵の (col, row) のマスへ縮めて移す
      uv.setXY(k, (col + uv.getX(k)) / 3, (1 - row + uv.getY(k)) / 2);
    }
  }
  return geo;
}
