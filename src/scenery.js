// 盤面の外の景色：風にそよぐ草、細かい葉の木（広葉樹・針葉樹・白樺）、茂み、花、岩、空
import * as THREE from '../vendor/three.module.min.js';
import { SCENERY_LEVELS } from './data/display.js';
import { CELLS, FLOWERS, GRASS, GROUND_DISC, GROUND_Y, HILLS, ROCKS, SCENERY_EDGE, SKY } from './data/scenery.js';
import { addWind, batched, chunked } from './gfx/scenery-mesh.js';
import { groundTexture, rand } from './gfx/scenery-tex.js';
import { addTrees } from './gfx/scenery-trees.js';
import { SKY_FRAG, SKY_VERT } from './gfx/shaders.js';
import { mergeByMaterial } from './merge.js';

// 盤面の外の点を選ぶ（中心から近すぎない）
function outsidePoint(minD, maxD) {
  for (let k = 0; k < 50; k++) {
    const x = rand(-maxD, maxD), z = rand(-maxD, maxD);
    const d = Math.max(Math.abs(x), Math.abs(z));
    if (d > minD && Math.hypot(x, z) < maxD) return [x, z];
  }
  return [maxD, 0];
}
// 空
function addSky(S) {
  const { group } = S;
  const sky = new THREE.Mesh(new THREE.SphereGeometry(SKY.radius, 32, 16), new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false,
    uniforms: Object.fromEntries(['top', 'mid', 'bot'].map((k) => [k, { value: new THREE.Color(SKY[k]) }])), vertexShader: SKY_VERT, fragmentShader: SKY_FRAG,
  }));
  // 空はいつもほかの物より奥にあるので、不透明な物の最後に描く（ほかの物に隠れる所の空を塗らずに済む。見え方は同じ）
  sky.renderOrder = 1;
  group.add(sky);
}
// 地面と遠くの丘
function addGround(S) {
  const { renderer, group, R } = S;
  const gtex = groundTexture(renderer);
  gtex.repeat.set(R / 6, R / 6);
  // 地面の大きな円
  const groundGeo = new THREE.CircleGeometry(GROUND_DISC, 64);
  const ground = new THREE.Mesh(groundGeo, new THREE.MeshLambertMaterial({ map: gtex }));
  ground.rotation.x = -Math.PI / 2; ground.position.y = GROUND_Y; ground.receiveShadow = true;
  group.add(ground);
  // 遠くの丘
  // つぶれた球を円く並べる
  const hillMat = new THREE.MeshLambertMaterial({ color: HILLS.color });
  const hills = new THREE.Group();
  for (let i = 0; i < HILLS.count; i++) {
    const a = (i / HILLS.count) * Math.PI * 2 + rand(-0.1, 0.1), r = rand(...HILLS.dist);
    const h = new THREE.Mesh(new THREE.SphereGeometry(rand(...HILLS.radius), HILLS.round, HILLS.rings, 0, Math.PI * 2, 0, Math.PI / 2), hillMat);
    h.scale.y = rand(...HILLS.flat);
    h.position.set(Math.cos(a) * r, GROUND_Y - HILLS.sink, Math.sin(a) * r);
    hills.add(h);
  }
  // 全部を1つの形にして、1回で描く
  mergeByMaterial(hills);
  group.add(hills);
}
// 草1本の形：根元の四角と先の三角（3枚）。先は細く、少し反る。根元は暗く、先は明るい緑
// 先を1点にして、四角2つより描く三角形を4分の1減らしてある（何万本も描くので効く）
function bladeGeometry() {
  const { width, height, midWidth, bend, root, tip } = GRASS, half = width / 2, geo = new THREE.BufferGeometry();
  // 1つの点 [横, 根元 0〜先 1]
  const points = [[-half, 0], [half, 0], [-half * midWidth, 0.5], [half * midWidth, 0.5], [0, 1]], from = new THREE.Color(root), to = new THREE.Color(tip);
  const attr = (name, size, f) => geo.setAttribute(name, new THREE.Float32BufferAttribute(points.flatMap(f), size));
  attr('position', 3, ([x, t]) => [x, height * t, t * t * bend]);
  attr('uv', 2, ([x, t]) => [x / width + 0.5, t]); // 縦は、風で揺れる量（先ほど大きい）に使う
  attr('color', 3, ([, t]) => from.clone().lerp(to, t).toArray());
  geo.setIndex([0, 1, 2, 2, 1, 3, 2, 3, 4]);
  geo.computeVertexNormals();
  return geo;
}
// 草（1本ずつの葉）
function addGrass(S) {
  const { group, uniforms, updates, half, R, Q, outside } = S;
  const mat = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide }), items = [];
  addWind(mat, uniforms, GRASS.wind, true); // 草は先ほど大きく揺れる
  const q = new THREE.Quaternion(), sc = new THREE.Vector3(), p = new THREE.Vector3(), tilt = new THREE.Euler();
  for (let i = 0; i < Q.blades; i++) {
    // よく見える、盤のすぐ近くを密に
    const [x, z] = outside(half + 0.1, Math.random() < GRASS.near ? half + GRASS.nearDist : R);
    // 傾き・向き・長さ・色を少しずつ変える
    q.setFromEuler(tilt.set(rand(...GRASS.tilt), rand(0, Math.PI * 2), rand(...GRASS.tilt)));
    const tall = rand(...GRASS.tall);
    const m = new THREE.Matrix4().compose(p.set(x, GROUND_Y, z), q, sc.set(rand(...GRASS.wide), tall, 1));
    items.push({ m, c: new THREE.Color().setHSL(rand(...GRASS.h), rand(...GRASS.s), rand(...GRASS.l) * 0.6 + 0.4) });
  }
  // 区画に分け、見える分だけを描く
  const chunks = chunked(bladeGeometry(), mat, items, R, CELLS.grass);
  group.add(chunks); updates.push(batched(chunks));
}
// 花
function addFlowers(S) {
  const { uniforms, half, R, Q, outside } = S;
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), sc = new THREE.Vector3(), p = new THREE.Vector3(), tilt = new THREE.Euler();
  // 花：上を向いた六角形。茎は草にまぎれるので描かない
  const flowerGeo = new THREE.CircleGeometry(FLOWERS.radius, 6);
  flowerGeo.rotateX(-Math.PI / 2); flowerGeo.translate(0, FLOWERS.y, 0);
  const flowerMat = new THREE.MeshLambertMaterial({ side: THREE.DoubleSide });
  addWind(flowerMat, uniforms, FLOWERS.wind, false);
  const flowerItems = [];
  for (let i = 0; i < Q.flowers; i++) {
    const [x, z] = outside(half + 0.3, R * 0.8);
    m.compose(p.set(x, GROUND_Y, z), q.setFromEuler(tilt.set(rand(...FLOWERS.tilt), rand(0, 6), rand(...FLOWERS.tilt))), sc.setScalar(rand(...FLOWERS.size)));
    flowerItems.push({ m: m.clone(), c: new THREE.Color(FLOWERS.colors[i % FLOWERS.colors.length]) });
  }
  const chunks = chunked(flowerGeo, flowerMat, flowerItems, R, CELLS.flowers);
  S.group.add(chunks); S.updates.push(batched(chunks));
}
// 岩
function addRocks(S) {
  const { group, half, R, Q, outside } = S;
  // 岩：正十二面体の頂点を波で出し入れして、ごつごつさせる
  const rockMat = new THREE.MeshStandardMaterial({ color: ROCKS.color, roughness: 0.95, flatShading: true });
  const rocks = new THREE.Group();
  for (let i = 0; i < Q.rocks; i++) {
    const geo = new THREE.DodecahedronGeometry(1, 1);
    const pp = geo.attributes.position;
    // 頂点を中心から少し出し入れする（岩ごとに i で形が変わる。乱数は使わない）
    for (let k = 0; k < pp.count; k++) {
      const v = new THREE.Vector3().fromBufferAttribute(pp, k);
      v.multiplyScalar(1 + (Math.sin(v.x * 5.1 + i) + Math.cos(v.z * 4.3 + i * 2)) * 0.1);
      pp.setXYZ(k, v.x, v.y, v.z);
    }
    geo.computeVertexNormals();
    const r = new THREE.Mesh(geo, rockMat);
    const [x, z] = outside(half + 2, R);
    const s = rand(...ROCKS.size);
    // 少し平たくして、地面に少し埋める
    r.scale.set(s * rand(...ROCKS.sx), s * rand(...ROCKS.sy), s * rand(...ROCKS.sz));
    r.position.set(x, GROUND_Y + s * ROCKS.lift, z); r.rotation.y = rand(0, 6);
    r.castShadow = r.receiveShadow = true;
    rocks.add(r);
  }
  mergeByMaterial(rocks);
  group.add(rocks);
}
// 盤の外の景色（空・地面・草・花・岩・木）を、画質に合わせた細かさで作る。
// run：草木を作る関数を1つずつ渡される（ふつうはその場で作る。最初の題名画面では後に回す）。戻り値：group（シーンに足す）／update(t)（風の時間）／beforeRender(camera)（映る区画だけ描く）
export function buildScenery(renderer, N, quality = 'medium', run = (job) => job()) {
  // 知らない設定なら中くらい
  const Q = SCENERY_LEVELS[quality] || SCENERY_LEVELS.medium;
  const group = new THREE.Group();
  const uniforms = { uTime: { value: 0 } };
  const half = N / 2 + SCENERY_EDGE.board, R = half + SCENERY_EDGE.wide; // 盤面の端（台座を含む）と、景色の広さ
  // updates：カメラが決まった後に、映る区画だけをまとめ直す関数（草・葉・花が、作り終えた時に足す）
  const updates = [], S = { renderer, group, uniforms, updates, half, R, Q, outside: outsidePoint };
  addSky(S); addGround(S);
  run(() => addGrass(S));
  run(() => addTrees(S));
  run(() => { addFlowers(S); addRocks(S); });

  return {
    group,
    update(t) { uniforms.uTime.value = t; },
    // 描く直前（カメラが決まった後）に呼ぶ
    beforeRender(camera) { for (const f of updates) f(camera); },
  };
}
