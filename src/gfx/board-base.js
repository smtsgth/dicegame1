// 盤面の床（市松模様）と、その下の角の丸い台を作る。色は data/display.js
import * as THREE from '../../vendor/three.module.min.js';
import { BASE_COLORS, GROUND } from '../data/display.js';

// 床：2×2 マスの市松模様の絵を、n マスぶんくり返して敷く。anisotropy：斜めから見た時のぼやけにくさ
export function makeFloor(n, anisotropy) {
  const c = document.createElement('canvas'); c.width = c.height = 128;
  const g = c.getContext('2d');
  for (let i = 0; i < 2; i++) for (let j = 0; j < 2; j++) { g.fillStyle = GROUND[(i + j) % 2]; g.fillRect(i * 64, j * 64, 64, 64); }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping; tex.repeat.set(n / 2, n / 2);
  tex.magFilter = THREE.NearestFilter; // 近くで見てもマスの境目をくっきりさせる
  tex.anisotropy = anisotropy;
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(n, n), new THREE.MeshStandardMaterial({ map: tex, roughness: 0.95 }));
  floor.rotation.x = -Math.PI / 2; floor.receiveShadow = true;
  return floor;
}

const BEVEL = 0.22; // 台の肩の丸み
const TOP_Y = -0.003; // 台の上の面の高さ（床のすぐ下。同じ高さに見えて、重なってちらつかない）
// 角の丸い四角の輪郭。h0：まっすぐな辺の半分の長さ、rad：角の丸みの半径
function roundedSquare(h0, rad) {
  const { PI } = Math, s = new THREE.Shape();
  s.moveTo(-h0, -h0 - rad);
  // 手前の辺から左回りに、辺と角を順に
  s.lineTo(h0, -h0 - rad); s.absarc(h0, -h0, rad, -PI / 2, 0, false);
  s.lineTo(h0 + rad, h0); s.absarc(h0, h0, rad, 0, PI / 2, false);
  s.lineTo(-h0, h0 + rad); s.absarc(-h0, h0, rad, PI / 2, PI, false);
  s.lineTo(-h0 - rad, -h0); s.absarc(-h0, -h0, rad, PI, PI * 1.5, false);
  return s;
}
// 台の色を頂点に付ける：上の面は床と同じ緑、肩で濃い緑へ、横は下へ向けて土の色へ
function paintBase(geo) {
  const pos = geo.attributes.position, col = new Float32Array(pos.count * 3);
  const [top, mid, bot] = BASE_COLORS.map((v) => new THREE.Color(v)), c = new THREE.Color();
  for (let k = 0; k < pos.count; k++) {
    const d = TOP_Y - pos.getY(k); // 上の面からの深さ
    if (d < BEVEL) c.copy(top).lerp(mid, d / BEVEL); else c.copy(mid).lerp(bot, Math.min(1, (d - BEVEL) / 0.6));
    c.toArray(col, k * 3);
  }
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
}
// 台：床より 0.6 ずつ広い板。肩も丸くして、横へなめらかにつなげる
export function makeBase(n) {
  const rad = 0.6 - BEVEL, shape = roundedSquare((n + 1.2) / 2 - BEVEL - rad, rad);
  const geo = new THREE.ExtrudeGeometry(shape, { depth: 1.0, bevelEnabled: true, bevelThickness: BEVEL, bevelSize: BEVEL, bevelSegments: 5, curveSegments: 10 });
  geo.rotateX(-Math.PI / 2); // 押し出しの向き（z）を上（y）に
  geo.computeBoundingBox();
  geo.translate(0, TOP_Y - geo.boundingBox.max.y, 0);
  paintBase(geo);
  const base = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.92 }));
  base.receiveShadow = true;
  return base;
}
