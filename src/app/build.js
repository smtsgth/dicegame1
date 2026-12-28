// 盤面を作る：床・台・景色・サイコロの入れ物（見た目）を用意し、サイコロと生き物を置く（中身は setup.js）
import * as THREE from '../../vendor/three.module.min.js';
import { CAMERA_FAR, KEEP_GROUNDS, WIDE_FOG, WORLD } from '../data/display.js';
import { maxStack } from '../game/settings.js';
import { N, resetBoard } from '../game/board.js';
import { buildScenery } from '../scenery.js';
import { makeBase, makeFloor } from '../gfx/board-base.js';
import { G } from './state.js';
import { later } from './later.js';
import { camera, qcfg, renderer, scene } from './core.js';
import { placeCreatures, scatterDice } from './setup.js';
import { dropDiceMesh, makeDiceMesh } from './dice-mesh.js';

// 作った床・台・景色 { key, group, scenery }。新しく使ったものが後ろ
// 同じ広さ・画質なら使い回す（草や木を何万本も作り直さないので、試合がすぐ始まる）。古いものから捨てる
const grounds = [];
// 床・台・盤面の外の景色を作る（床と台の形は gfx/board-base.js）
function makeGround(key, level) {
  const group = new THREE.Group(), scenery = buildScenery(renderer, N, level, grounds.length ? undefined : later); // いちばん初めの盤面（題名画面）では、草木を後に回して早く出す
  group.add(makeFloor(N, renderer.capabilities.getMaxAnisotropy()), makeBase(N), scenery.group);
  return { key, group, scenery };
}
// 描画物のメモリを空ける
function disposeGround({ group }) {
  group.traverse((o) => {
    o.geometry?.dispose();
    if (o.isInstancedMesh) o.dispose(); // 1つずつの位置と色の記憶
    for (const mt of [].concat(o.material || [])) { if (mt.map) mt.map.dispose(); mt.dispose(); }
  });
}
// 取ってあった床と景色の材質を確かめ直させる（しまっている間に、影の付け方が変わっていることがある）
function recheck(ground) {
  ground.group.traverse((o) => { for (const m of [].concat(o.material || [])) m.needsUpdate = true; });
  return ground;
}
// 今の広さと画質に合う床と景色を、盤に出す
function showGround() {
  const level = qcfg().scenery, key = `${N}|${level}`;
  const at = grounds.findIndex((g) => g.key === key), ground = at >= 0 ? recheck(grounds.splice(at, 1)[0]) : makeGround(key, level);
  grounds.push(ground);
  while (grounds.length > KEEP_GROUNDS) disposeGround(grounds.shift());
  G.boardGroup = ground.group; G.scenery = ground.scenery;
  scene.add(G.boardGroup);
}
// 前の盤面を画面から外す
function hideGround() {
  if (G.boardGroup) scene.remove(G.boardGroup);
  G.boardGroup = G.scenery = null;
}

// 盤面全体を作る：盤の大きさ・霧・視点の遠さを合わせ、床と景色を出し、サイコロの入れ物を用意して、生き物とサイコロを置く（中身は setup.js）
export function buildBoard(size, density, setups) {
  resetBoard(size);
  // 広い盤面でも端まで見えるように霧と描画距離を広げる
  const { farAt, near, far, beyond } = WIDE_FOG, over = Math.max(0, N - farAt), [, fogNear, fogFar] = WORLD.fog;
  scene.fog.near = fogNear + over * near; scene.fog.far = fogFar + over * far;
  camera.far = Math.max(CAMERA_FAR, scene.fog.far + beyond); camera.updateProjectionMatrix();
  hideGround(); dropDiceMesh();
  if (!G.training) showGround(); // 学習中（画面に描かない）は床・台・景色を出さない

  // サイコロの入れ物は小さめに用意し、足りなくなったら大きく作り直す（広い盤面・高く積む設定でも重くならないように）
  makeDiceMesh(N * N * Math.min(2, Math.max(1, maxStack())));

  placeCreatures(setups);
  scatterDice(density);
}
