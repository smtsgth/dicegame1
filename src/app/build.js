// 盤面を作る：床・台・景色・サイコロの入れ物（見た目）を用意し、サイコロと生き物を置く（中身は setup.js）
import * as THREE from '../../vendor/three.module.min.js';
import { maxStack } from '../game/settings.js';
import { N, resetBoard } from '../game/board.js';
import { buildScenery } from '../scenery.js';
import { makeBase, makeFloor } from '../gfx/board-base.js';
import { G } from './state.js';
import { camera, qcfg, renderer, scene } from './core.js';
import { placeCreatures, scatterDice } from './setup.js';
import { dropDiceMesh, makeDiceMesh } from './dice-mesh.js';

// 床・台・盤面の外の景色を作って G.boardGroup に載せる（床と台の形は gfx/board-base.js）
function buildGround() {
  G.boardGroup.add(makeFloor(N, renderer.capabilities.getMaxAnisotropy()), makeBase(N));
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
  dropDiceMesh();
}

// 盤面全体を作る：盤の大きさ・霧・視点の遠さを合わせ、床と景色を作り直し、サイコロの入れ物を用意して、生き物とサイコロを置く（中身は setup.js）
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
