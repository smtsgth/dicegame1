// 盤面の外の景色：風にそよぐ草、細かい葉の木（広葉樹・針葉樹・白樺）、茂み、花、岩、空
import * as THREE from '../vendor/three.module.min.js';
import { SCENERY_LEVELS } from './data/display.js';
import { addWind, batched, chunked } from './gfx/scenery-mesh.js';
import { GROUND_Y, groundTexture, rand } from './gfx/scenery-tex.js';
import { addTrees } from './gfx/scenery-trees.js';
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
  const sky = new THREE.Mesh(new THREE.SphereGeometry(180, 32, 16), new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false,
    uniforms: { top: { value: new THREE.Color(0x4f9be0) }, mid: { value: new THREE.Color(0xa9d6f5) }, bot: { value: new THREE.Color(0xe3f1ea) } },
    vertexShader: 'varying vec3 vP; void main(){ vP = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
    fragmentShader: `uniform vec3 top; uniform vec3 mid; uniform vec3 bot; varying vec3 vP;
      void main(){ float h = normalize(vP).y; vec3 c = h > 0.15 ? mix(mid, top, smoothstep(0.15, 0.7, h)) : mix(bot, mid, smoothstep(-0.05, 0.15, h));
      gl_FragColor = vec4(c, 1.0); }`,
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
  const groundGeo = new THREE.CircleGeometry(170, 64);
  const ground = new THREE.Mesh(groundGeo, new THREE.MeshLambertMaterial({ map: gtex }));
  ground.rotation.x = -Math.PI / 2; ground.position.y = GROUND_Y; ground.receiveShadow = true;
  group.add(ground);
  // 遠くの丘
  // つぶれた球を円く並べる
  const hillMat = new THREE.MeshLambertMaterial({ color: 0x5f8f4a });
  const hills = new THREE.Group();
  for (let i = 0; i < 14; i++) {
    const a = (i / 14) * Math.PI * 2 + rand(-0.1, 0.1), r = rand(110, 140);
    const h = new THREE.Mesh(new THREE.SphereGeometry(rand(20, 38), 24, 12), hillMat);
    h.scale.y = rand(0.25, 0.45);
    h.position.set(Math.cos(a) * r, GROUND_Y - 3, Math.sin(a) * r);
    hills.add(h);
  }
  // 14 個を1つの形にして、1回で描く
  mergeByMaterial(hills);
  group.add(hills);

}
// 草（1本ずつの葉）。映る区画をまとめる関数を返す
function addGrass(S) {
  const { group, uniforms, half, R, Q, outside } = S;
  // 草1本の形（細い板を上へ向けて細くしてある）
  const bladeGeo = new THREE.PlaneGeometry(0.06, 0.5, 1, 2);
  bladeGeo.translate(0, 0.25, 0);
  {
    const pos = bladeGeo.attributes.position, uv = bladeGeo.attributes.uv;
    const cols = [];
    for (let i = 0; i < pos.count; i++) {
      const t = uv.getY(i);
      pos.setX(i, pos.getX(i) * (1 - t * 0.9)); // 先を細く
      pos.setZ(i, t * t * 0.08);                // 少し反らせる
      // 根元は暗く、先は明るい緑
      const cc = new THREE.Color(0x2c4a1c).lerp(new THREE.Color(0x9cc45a), t);
      cols.push(cc.r, cc.g, cc.b);
    }
    bladeGeo.setAttribute('color', new THREE.Float32BufferAttribute(cols, 3));
    bladeGeo.computeVertexNormals();
  }
  const bladeMat = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide });
  // 草は先ほど大きく揺れる
  addWind(bladeMat, uniforms, 0.12, true);
  const BLADES = Q.blades;
  const bladeItems = [];
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), sc = new THREE.Vector3(), p = new THREE.Vector3(), col = new THREE.Color();
  const tilt = new THREE.Euler();
  for (let i = 0; i < BLADES; i++) {
    // 盤面の近くを密に
    // 見える盤面の近くに集中させる
    // （4本に3本は盤のすぐ近くへ）
    const [x, z] = outside(half + 0.1, Math.random() < 0.75 ? half + 10 : R);
    // 傾き・向き・長さ・色を少しずつ変える
    tilt.set(rand(-0.25, 0.25), rand(0, Math.PI * 2), rand(-0.25, 0.25));
    q.setFromEuler(tilt);
    const s = rand(0.6, 1.5);
    sc.set(rand(0.8, 1.4), s, 1);
    p.set(x, GROUND_Y, z);
    m.compose(p, q, sc);
    col.setHSL(rand(0.2, 0.3), rand(0.4, 0.6), rand(0.65, 1.0) * 0.6 + 0.4);
    bladeItems.push({ m: m.clone(), c: col.clone() });
  }
  // 区画に分け、見える分だけを描く
  const bladeChunks = chunked(bladeGeo, bladeMat, bladeItems, R, 6);
  group.add(bladeChunks);
  const updateBlades = batched(bladeChunks);

  return updateBlades;
}
// 花
function addFlowers(S) {
  const { group, uniforms, half, R, Q, outside } = S;
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), sc = new THREE.Vector3(), p = new THREE.Vector3(), tilt = new THREE.Euler();
  // 花：上を向いた六角形。茎は草にまぎれるので描かない
  const flowerGeo = new THREE.CircleGeometry(0.07, 6);
  flowerGeo.rotateX(-Math.PI / 2); flowerGeo.translate(0, 0.42, 0);
  const flowerMat = new THREE.MeshLambertMaterial({ side: THREE.DoubleSide });
  addWind(flowerMat, uniforms, 0.05, false);
  const FLOWERS = Q.flowers;
  const flowerItems = [];
  // 白・黄・ピンク・紫・橙
  const fcols = [0xffffff, 0xfff27a, 0xff9ec4, 0xb9a6ff, 0xffb14d];
  for (let i = 0; i < FLOWERS; i++) {
    const [x, z] = outside(half + 0.3, R * 0.8);
    m.compose(p.set(x, GROUND_Y, z), q.setFromEuler(tilt.set(rand(-0.3, 0.3), rand(0, 6), rand(-0.3, 0.3))), sc.setScalar(rand(0.7, 1.3)));
    flowerItems.push({ m: m.clone(), c: new THREE.Color(fcols[i % fcols.length]) });
  }
  group.add(chunked(flowerGeo, flowerMat, flowerItems, R, 1));

}
// 岩
function addRocks(S) {
  const { group, half, R, Q, outside } = S;
  // 岩：正十二面体の頂点を波で出し入れして、ごつごつさせる
  const rockMat = new THREE.MeshStandardMaterial({ color: 0x8d8a82, roughness: 0.95, flatShading: true });
  const rocks = new THREE.Group();
  for (let i = 0; i < Q.rocks; i++) {
    const geo = new THREE.DodecahedronGeometry(1, 1);
    const pp = geo.attributes.position;
    for (let k = 0; k < pp.count; k++) {
      const v = new THREE.Vector3().fromBufferAttribute(pp, k);
      v.multiplyScalar(1 + (Math.sin(v.x * 5.1 + i) + Math.cos(v.z * 4.3 + i * 2)) * 0.1);
      pp.setXYZ(k, v.x, v.y, v.z);
    }
    geo.computeVertexNormals();
    const r = new THREE.Mesh(geo, rockMat);
    const [x, z] = outside(half + 2, R);
    const s = rand(0.25, 1.1);
    // 少し平たくして、地面に少し埋める
    r.scale.set(s * rand(0.8, 1.5), s * rand(0.5, 0.9), s * rand(0.8, 1.4));
    r.position.set(x, GROUND_Y + s * 0.2, z); r.rotation.y = rand(0, 6);
    r.castShadow = r.receiveShadow = true;
    rocks.add(r);
  }
  mergeByMaterial(rocks);
  group.add(rocks);

}
// 盤の外の景色（空・地面・草・花・岩・木）を、画質に合わせた細かさで作る。戻り値：group（シーンに足す）／update(t)（風の時間）／beforeRender(camera)（映る草の区画だけ描く）
export function buildScenery(renderer, N, quality = 'medium') {
  // 知らない設定なら中くらい
  const Q = SCENERY_LEVELS[quality] || SCENERY_LEVELS.medium;
  const group = new THREE.Group();
  const uniforms = { uTime: { value: 0 } };
  const half = N / 2 + 0.7;       // 盤面の端（台座を含む）
  const R = half + 34;            // 景色の広さ
  const S = { renderer, group, uniforms, half, R, Q, outside: outsidePoint };
  addSky(S); addGround(S);
  const updateBlades = addGrass(S);
  addFlowers(S); addRocks(S); addTrees(S);

  return {
    group,
    update(t) { uniforms.uTime.value = t; },
    // 描く直前（カメラが決まった後）に呼ぶ：映る草の区画をまとめる
    beforeRender(camera) { updateBlades(camera); },
  };
}
