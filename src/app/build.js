// 盤面を作る：サイコロ・生き物・景色を並べる。サイコロを取り除く
import * as THREE from '../../vendor/three.module.min.js';
import { JUMP_TIME, ROLL_TIME, SLOT_COLORS, WALK_TIME } from '../game/constants.js';
import { rand } from '../game/rng.js';
import { endFill, maxStack } from '../game/settings.js';
import { N, at, createDie, creatures, dice, inBounds, isTop, liftDie, resetBoard, setCreatures } from '../game/board.js';
import { makeLabel } from '../gfx/label.js';
import { SPECIES, buildCreature } from '../creatures.js';
import { buildScenery } from '../scenery.js';
import { G } from './state.js';
import { camera, qcfg, renderer, scene } from './core.js';
import { checkMatch } from './match.js';
import { makeDiceMesh } from './render.js';

export function removeDie(d) {
  const wasTop = isTop(d);
  liftDie(d);
  dice.delete(d);
  // 積んであったサイコロが消えたら、下のサイコロが顔を出す
  if (wasTop && G.state === 'play') { const below = at(d.x, d.z); if (below) checkMatch(below); }
}

function clearCreatures() {
  for (const c of creatures) { scene.remove(c.mesh); scene.remove(c.label); }
  setCreatures([]);
}

// 床・台・盤面の外の景色を作って G.boardGroup に載せる
function buildGround() {
  const tc = document.createElement('canvas');
  tc.width = tc.height = 128;
  const tg = tc.getContext('2d');
  const cols = ['#7cc07a', '#6fb46e'];
  for (let i = 0; i < 2; i++) for (let j = 0; j < 2; j++) { tg.fillStyle = cols[(i + j) % 2]; tg.fillRect(i * 64, j * 64, 64, 64); }
  const floorTex = new THREE.CanvasTexture(tc);
  floorTex.colorSpace = THREE.SRGBColorSpace;
  floorTex.wrapS = floorTex.wrapT = THREE.RepeatWrapping;
  floorTex.repeat.set(N / 2, N / 2);
  floorTex.magFilter = THREE.NearestFilter;
  floorTex.anisotropy = renderer.capabilities.getMaxAnisotropy();
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(N, N), new THREE.MeshStandardMaterial({ map: floorTex, roughness: 0.95 }));
  floor.rotation.x = -Math.PI / 2; floor.receiveShadow = true;
  G.boardGroup.add(floor);

  // 台：角の丸い板。上の面は盤面と同じ高さ・同じ緑の縁で、肩も丸くして横へなめらかにつなげる（横は下へ向けて土の色に）
  const half = (N + 1.2) / 2, bev = 0.22, rad = 0.6 - bev, h0 = half - bev - rad;
  const shp = new THREE.Shape();
  shp.moveTo(-h0, -h0 - rad);
  shp.lineTo(h0, -h0 - rad); shp.absarc(h0, -h0, rad, -Math.PI / 2, 0, false);
  shp.lineTo(h0 + rad, h0); shp.absarc(h0, h0, rad, 0, Math.PI / 2, false);
  shp.lineTo(-h0, h0 + rad); shp.absarc(-h0, h0, rad, Math.PI / 2, Math.PI, false);
  shp.lineTo(-h0 - rad, -h0); shp.absarc(-h0, -h0, rad, Math.PI, Math.PI * 1.5, false);
  const baseGeo = new THREE.ExtrudeGeometry(shp, { depth: 1.0, bevelEnabled: true, bevelThickness: bev, bevelSize: bev, bevelSegments: 5, curveSegments: 10 });
  baseGeo.rotateX(-Math.PI / 2); // 押し出しの向き（z）を上（y）に
  baseGeo.computeBoundingBox();
  baseGeo.translate(0, -0.003 - baseGeo.boundingBox.max.y, 0); // 上の面が盤面のすぐ下（同じ高さに見える）
  {
    const pos = baseGeo.attributes.position, col = new Float32Array(pos.count * 3);
    const top = new THREE.Color(0x74ba72), mid = new THREE.Color(0x5e9a55), bot = new THREE.Color(0x7a5a3c), c = new THREE.Color();
    for (let k = 0; k < pos.count; k++) {
      const d = -0.003 - pos.getY(k); // 上の面からの深さ
      if (d < bev) c.copy(top).lerp(mid, d / bev); else c.copy(mid).lerp(bot, Math.min(1, (d - bev) / 0.6));
      col[k * 3] = c.r; col[k * 3 + 1] = c.g; col[k * 3 + 2] = c.b;
    }
    baseGeo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  }
  const base = new THREE.Mesh(baseGeo, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.92 }));
  base.receiveShadow = true;
  G.boardGroup.add(base);
  // 盤面の外の景色（草・木・花・岩・空）
  G.scenery = buildScenery(renderer, N, qcfg().scenery);
  G.boardGroup.add(G.scenery.group);
}

// 前の盤面・景色のメモリを解放
function disposeBoard() {
  if (G.boardGroup) {
    scene.remove(G.boardGroup);
    // 前の盤面・景色のメモリを解放
    G.boardGroup.traverse((o) => {
      if (o.geometry) o.geometry.dispose();
      for (const mt of [].concat(o.material || [])) { if (mt.map) mt.map.dispose(); mt.dispose(); }
    });
  }
  if (G.diceMesh) { scene.remove(G.diceMesh); G.diceMesh.dispose(); }
}

// 生き物を輪の形に並べる（他と重ならない空きマスへ）。足元に何もなければサイコロを 1 つ置く
function placeCreatures(setups) {
  clearCreatures();
  const n = setups.length;
  const taken = new Set();
  // 他の生き物と重ならない近くの空きマス
  const freeNear = (x0, z0) => {
    for (let r = 0; r < N; r++) for (let dz = -r; dz <= r; dz++) for (let dx = -r; dx <= r; dx++) {
      if (Math.max(Math.abs(dx), Math.abs(dz)) !== r) continue;
      const x = x0 + dx, z = z0 + dz;
      if (inBounds(x, z) && !taken.has(x + ',' + z)) return [x, z];
    }
    return [x0, z0];
  };
  setups.forEach((s, i) => {
    let x, z;
    if (n === 1) { x = Math.floor(N / 2); z = Math.floor(N / 2); }
    else {
      // 人数が多いときは外側と内側の輪（17人以上は3つの輪）に並べる
      const ring = n > 16 ? [0.34, 0.22, 0.1][i % 3] : n > 8 && i % 2 ? 0.16 : 0.3;
      const a = (i / n) * Math.PI * 2 + Math.PI / 2, r = N * ring;
      x = Math.round(N / 2 - 0.5 + Math.cos(a) * r); z = Math.round(N / 2 - 0.5 + Math.sin(a) * r);
    }
    [x, z] = freeNear(Math.max(0, Math.min(N - 1, x)), Math.max(0, Math.min(N - 1, z)));
    taken.add(x + ',' + z);
    // 学習中（画面に描かない）は、見た目のない空の入れ物にする（生き物のモデルや名札の絵を毎試合作らない）
    const mesh = G.training ? new THREE.Object3D() : buildCreature(s.species, s.color);
    const label = G.training ? new THREE.Object3D() : makeLabel(s.name, SLOT_COLORS[i]);
    label.visible = n > 1 || s.isAI;
    scene.add(mesh); scene.add(label);
    const c = {
      id: i, name: s.name, slotColor: SLOT_COLORS[i], isAI: s.isAI, species: s.species, color: s.color,
      x, z, facing: 2, anim: null, mesh, label, score: 0, maxChain: 0, cleared: 0, cheer: 0,
      thinkT: 0.5 + rand() * 0.5, yaw: 0, ai: s.ai, aiName: s.aiName,
      rollT: ROLL_TIME * SPECIES[s.species].roll / (s.isAI ? (s.ai?.rollSpeed || 1) : 1), walkT: WALK_TIME * SPECIES[s.species].walk / (s.isAI ? (s.ai?.walkSpeed || 1) : 1), jumpT: JUMP_TIME * SPECIES[s.species].jump / (s.isAI ? (s.ai?.jumpSpeed || 1) : 1),
      jumpSpd: s.isAI ? (s.ai?.jumpSpeed || 1) : 1,
      jumpArc: s.isAI ? (s.ai?.jumpArc || 1) : 1, flipArc: s.isAI ? (s.ai?.flipArc || 1) : 1,
    };
    creatures.push(c);
    if (!at(x, z)) createDie(x, z);
  });
}

// 残りのマスに、密度に応じてサイコロをばらまく
function scatterDice(density) {
  // 最初から終了ラインに届かないよう、置く数に上限を設ける
  const maxDice = Math.floor(N * N * (endFill() - 0.04));
  let count = dice.size;
  for (let z = 0; z < N; z++) for (let x = 0; x < N; x++) {
    if (count < maxDice && !at(x, z) && rand() < density) { createDie(x, z); count++; }
  }
}

export function buildBoard(size, density, setups) {
  resetBoard(size);
  // 広い盤面でも端まで見えるように霧と描画距離を広げる
  scene.fog.near = 60 + Math.max(0, N - 30) * 1.2; scene.fog.far = 165 + Math.max(0, N - 30) * 2.5;
  camera.far = Math.max(400, scene.fog.far + 60); camera.updateProjectionMatrix();
  disposeBoard();
  G.boardGroup = new THREE.Group();
  scene.add(G.boardGroup);

  // 学習中（画面に描かない）は床・台・景色を作らない
  if (!G.training) buildGround(); else G.scenery = null;

  // サイコロの入れ物は小さめに用意し、足りなくなったら大きく作り直す（広い盤面・高く積む設定でも重くならないように）
  makeDiceMesh(N * N * Math.min(2, Math.max(1, maxStack())));


  placeCreatures(setups);
  scatterDice(density);
}
