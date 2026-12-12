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

export function buildBoard(size, density, setups) {
  resetBoard(size);
  // 広い盤面でも端まで見えるように霧と描画距離を広げる
  scene.fog.near = 60 + Math.max(0, N - 30) * 1.2; scene.fog.far = 165 + Math.max(0, N - 30) * 2.5;
  camera.far = Math.max(400, scene.fog.far + 60); camera.updateProjectionMatrix();
  if (G.boardGroup) {
    scene.remove(G.boardGroup);
    // 前の盤面・景色のメモリを解放
    G.boardGroup.traverse((o) => {
      if (o.geometry) o.geometry.dispose();
      for (const mt of [].concat(o.material || [])) { if (mt.map) mt.map.dispose(); mt.dispose(); }
    });
  }
  if (G.diceMesh) { scene.remove(G.diceMesh); G.diceMesh.dispose(); }
  G.boardGroup = new THREE.Group();
  scene.add(G.boardGroup);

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

  const base = new THREE.Mesh(new THREE.BoxGeometry(N + 1.2, 1.2, N + 1.2), new THREE.MeshStandardMaterial({ color: 0x8a6a4a, roughness: 0.9 }));
  base.position.y = -0.61; base.receiveShadow = true;
  G.boardGroup.add(base);
  const rimMat = new THREE.MeshStandardMaterial({ color: 0xb8875a, roughness: 0.7 });
  for (const [w, d, x, z] of [[N + 1.2, 0.6, 0, -N / 2 - 0.3], [N + 1.2, 0.6, 0, N / 2 + 0.3], [0.6, N, -N / 2 - 0.3, 0], [0.6, N, N / 2 + 0.3, 0]]) {
    const rim = new THREE.Mesh(new THREE.BoxGeometry(w, 0.25, d), rimMat);
    rim.position.set(x, 0.12, z); rim.castShadow = rim.receiveShadow = true;
    G.boardGroup.add(rim);
  }
  // 盤面の外の景色（草・木・花・岩・空）
  G.scenery = buildScenery(renderer, N, qcfg().scenery);
  G.boardGroup.add(G.scenery.group);

  // サイコロの入れ物は小さめに用意し、足りなくなったら大きく作り直す（広い盤面・高く積む設定でも重くならないように）
  makeDiceMesh(N * N * Math.min(2, Math.max(1, maxStack())));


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
    const mesh = buildCreature(s.species, s.color);
    scene.add(mesh);
    const label = makeLabel(s.name, SLOT_COLORS[i]);
    label.visible = n > 1 || s.isAI;
    scene.add(label);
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
  // 最初から終了ラインに届かないよう、置く数に上限を設ける
  const maxDice = Math.floor(N * N * (endFill() - 0.04));
  let count = dice.size;
  for (let z = 0; z < N; z++) for (let x = 0; x < N; x++) {
    if (count < maxDice && !at(x, z) && rand() < density) { createDie(x, z); count++; }
  }
}
