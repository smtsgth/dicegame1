// 盤面の外の景色：風にそよぐ草、細かい葉の木（広葉樹・針葉樹・白樺）、茂み、花、岩、空
import * as THREE from '../vendor/three.module.min.js';
import { mergeByMaterial } from './merge.js';

// 画質ごとの景色の細かさ
const SCENERY_LEVELS = {
  high: { blades: 60000, flowers: 1600, trees: 70, bushes: 40, rocks: 26 },
  medium: { blades: 32000, flowers: 1000, trees: 50, bushes: 28, rocks: 18 },
  low: { blades: 12000, flowers: 500, trees: 30, bushes: 16, rocks: 10 },
};

const rand = (a, b) => a + Math.random() * (b - a);
const GROUND_Y = -1.2;

// ---------------------------------------------------------------------------
// テクスチャ（キャンバスで描く）
// ---------------------------------------------------------------------------
function groundTexture(renderer) {
  const S = 1024;
  const c = document.createElement('canvas'); c.width = c.height = S;
  const g = c.getContext('2d');
  g.fillStyle = '#4f7a35'; g.fillRect(0, 0, S, S);
  // 土と草のむら
  for (let i = 0; i < 260; i++) {
    const x = Math.random() * S, y = Math.random() * S, r = rand(20, 110);
    const grd = g.createRadialGradient(x, y, 0, x, y, r);
    const col = Math.random() < 0.18 ? '120,96,60' : Math.random() < 0.5 ? '70,110,45' : '95,135,55';
    grd.addColorStop(0, `rgba(${col},0.35)`); grd.addColorStop(1, `rgba(${col},0)`);
    g.fillStyle = grd; g.fillRect(x - r, y - r, r * 2, r * 2);
  }
  // 細かい草の筋
  for (let i = 0; i < 26000; i++) {
    const x = Math.random() * S, y = Math.random() * S, l = rand(3, 11), a = rand(-0.5, 0.5) - Math.PI / 2;
    const v = Math.random();
    g.strokeStyle = v < 0.3 ? `rgba(40,70,25,${rand(0.3, 0.7)})` : v < 0.8 ? `rgba(90,140,55,${rand(0.3, 0.7)})` : `rgba(160,190,90,${rand(0.3, 0.6)})`;
    g.lineWidth = rand(0.6, 1.6);
    g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l); g.stroke();
  }
  // 小石
  for (let i = 0; i < 500; i++) {
    g.fillStyle = `rgba(${rand(120, 170) | 0},${rand(110, 150) | 0},${rand(90, 120) | 0},0.6)`;
    g.beginPath(); g.arc(Math.random() * S, Math.random() * S, rand(0.6, 2), 0, Math.PI * 2); g.fill();
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = renderer.capabilities.getMaxAnisotropy();
  return t;
}

function leafTexture(kind) {
  const S = 256;
  const c = document.createElement('canvas'); c.width = c.height = S;
  const g = c.getContext('2d');
  if (kind === 'needle') {
    // 針葉樹の小枝
    for (let b = 0; b < 9; b++) {
      const a = rand(0, Math.PI * 2), L = rand(80, 120);
      const x0 = 128 - Math.cos(a) * L * 0.5 + rand(-30, 30), y0 = 128 - Math.sin(a) * L * 0.5 + rand(-30, 30);
      g.strokeStyle = '#3d2a18'; g.lineWidth = 2;
      g.beginPath(); g.moveTo(x0, y0); g.lineTo(x0 + Math.cos(a) * L, y0 + Math.sin(a) * L); g.stroke();
      for (let i = 0; i < 110; i++) {
        const t = Math.random(), px = x0 + Math.cos(a) * L * t, py = y0 + Math.sin(a) * L * t;
        const na = a + (Math.random() < 0.5 ? 1 : -1) * rand(0.4, 1.0);
        const l = rand(14, 26);
        g.strokeStyle = `hsl(${rand(115, 150)},${rand(35, 55)}%,${rand(18, 34)}%)`; g.lineWidth = rand(2.4, 3.6); g.lineCap = 'round';
        g.beginPath(); g.moveTo(px, py); g.lineTo(px + Math.cos(na) * l, py + Math.sin(na) * l); g.stroke();
      }
    }
  } else {
    // 広葉樹の葉の房
    const hue = kind === 'birch' ? [70, 95] : [85, 125];
    for (let i = 0; i < 46; i++) {
      const r = Math.sqrt(Math.random()) * 100;
      const th = Math.random() * Math.PI * 2;
      const x = 128 + Math.cos(th) * r, y = 128 + Math.sin(th) * r;
      const a = rand(0, Math.PI * 2), w = rand(9, 15) * (kind === 'birch' ? 0.8 : 1), h = w * rand(1.7, 2.2);
      g.save(); g.translate(x, y); g.rotate(a);
      const light = rand(22, 46);
      const grd = g.createLinearGradient(-w, 0, w, 0);
      grd.addColorStop(0, `hsl(${rand(...hue)},${rand(40, 60)}%,${light - 8}%)`);
      grd.addColorStop(1, `hsl(${rand(...hue)},${rand(45, 65)}%,${light + 6}%)`);
      g.fillStyle = grd;
      g.beginPath(); g.moveTo(0, -h); g.quadraticCurveTo(w, 0, 0, h); g.quadraticCurveTo(-w, 0, 0, -h); g.fill();
      g.strokeStyle = 'rgba(30,50,20,.5)'; g.lineWidth = 1;
      g.beginPath(); g.moveTo(0, -h * 0.9); g.lineTo(0, h); g.stroke();
      g.restore();
    }
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function barkTexture(kind) {
  const W = 128, H = 256;
  const c = document.createElement('canvas'); c.width = W; c.height = H;
  const g = c.getContext('2d');
  if (kind === 'birch') {
    g.fillStyle = '#e8e4da'; g.fillRect(0, 0, W, H);
    for (let i = 0; i < 70; i++) {
      g.fillStyle = `rgba(30,28,25,${rand(0.5, 0.9)})`;
      g.fillRect(rand(0, W), rand(0, H), rand(6, 30), rand(1.5, 4));
    }
  } else {
    g.fillStyle = kind === 'pine' ? '#5a3e2a' : '#5e4632'; g.fillRect(0, 0, W, H);
    for (let i = 0; i < 160; i++) {
      const x = rand(0, W), w = rand(2, 7);
      g.fillStyle = Math.random() < 0.5 ? `rgba(25,18,12,${rand(0.3, 0.7)})` : `rgba(140,115,85,${rand(0.15, 0.35)})`;
      g.fillRect(x, rand(-20, H), w, rand(30, 120));
    }
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

// 風で揺れるシェーダを差し込む
function addWind(material, uniforms, strength, heightFromUv) {
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = uniforms.uTime;
    shader.vertexShader = 'uniform float uTime;\n' + shader.vertexShader.replace('#include <begin_vertex>', `
      #include <begin_vertex>
      #ifdef USE_INSTANCING
        vec3 wpos = (instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
      #else
        vec3 wpos = vec3(0.0);
      #endif
      float hgt = ${heightFromUv ? 'uv.y * uv.y' : '1.0'};
      float gust = sin(uTime * 0.6 + wpos.x * 0.05) * 0.5 + 0.5;
      float sway = sin(uTime * 1.8 + wpos.x * 0.37 + wpos.z * 0.29) * (0.6 + gust) + sin(uTime * 3.7 + wpos.z * 1.1) * 0.25;
      transformed.x += sway * hgt * ${strength.toFixed(3)};
      transformed.z += sway * hgt * ${(strength * 0.5).toFixed(3)};
    `);
  };
}

// たくさんの小物（草・花・葉・幹）を、地面の区画ごとのインスタンスメッシュに分ける。
// 1つにまとめると画面の外の分も毎回すべて描くが、区画に分けると画面（と影の範囲）に入らない区画は描かずに済む
// items: [{ m: Matrix4, c?: Color }]。R は景色の広さ（-R〜R）、cells は一辺の区画の数
function chunked(geo, mat, items, R, cells, { castShadow = false } = {}) {
  const out = new THREE.Group();
  const buckets = Array.from({ length: cells * cells }, () => []);
  const cellOf = (v) => Math.min(cells - 1, Math.max(0, Math.floor(((v + R) / (2 * R)) * cells)));
  for (const it of items) buckets[cellOf(it.m.elements[14]) * cells + cellOf(it.m.elements[12])].push(it);
  for (const b of buckets) {
    if (!b.length) continue;
    const inst = new THREE.InstancedMesh(geo, mat, b.length);
    b.forEach((it, i) => { inst.setMatrixAt(i, it.m); if (it.c) inst.setColorAt(i, it.c); });
    inst.computeBoundingSphere();
    inst.boundingSphere.radius += 0.5; // 風で揺れる分
    inst.castShadow = castShadow;
    out.add(inst);
  }
  return out;
}

// chunked で分けた区画のうち、カメラに映る区画だけを1つのインスタンスメッシュへ詰めて、1回で描く。
// 映るかどうかは three.js が区画ごとに調べるのと同じ式（区画の包む球と視野）で決め、詰める順も three.js が描く順
// （手前から）にそろえるので、描かれる草は区画ごとに描くときと同じ。映る区画の組が変わったときだけ詰め直す
function batched(chunks) {
  const parts = chunks.children.filter((o) => o.isInstancedMesh);
  const total = parts.reduce((n, p) => n + p.count, 0);
  const batch = new THREE.InstancedMesh(parts[0].geometry, parts[0].material, total);
  batch.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  const withColor = !!parts[0].instanceColor;
  if (withColor) { batch.setColorAt(0, new THREE.Color()); batch.instanceColor.setUsage(THREE.DynamicDrawUsage); }
  batch.frustumCulled = false; // 区画ごとに調べる
  batch.count = 0;
  for (const p of parts) p.visible = false; // 区画は形と位置を持つだけ（描かない）
  chunks.add(batch);
  const frustum = new THREE.Frustum(), pm = new THREE.Matrix4(), sph = new THREE.Sphere(), v = new THREE.Vector3();
  const vis = [];
  let key = '';
  return function update(camera) {
    pm.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    frustum.setFromProjectionMatrix(pm);
    vis.length = 0;
    for (const p of parts) {
      sph.copy(p.boundingSphere).applyMatrix4(p.matrixWorld);
      if (!frustum.intersectsSphere(sph)) continue;
      p.userData.z = v.copy(p.boundingSphere.center).applyMatrix4(p.matrixWorld).applyMatrix4(pm).z;
      vis.push(p);
    }
    vis.sort((a, b) => (a.userData.z !== b.userData.z ? a.userData.z - b.userData.z : a.id - b.id));
    let k = '';
    for (const p of vis) k += p.id + ',';
    if (k === key) return;
    key = k;
    let n = 0;
    const ma = batch.instanceMatrix.array, ca = withColor ? batch.instanceColor.array : null;
    for (const p of vis) {
      ma.set(p.instanceMatrix.array.subarray(0, p.count * 16), n * 16);
      if (ca) ca.set(p.instanceColor.array.subarray(0, p.count * 3), n * 3);
      n += p.count;
    }
    batch.count = n;
    if (n > 0) {
      batch.instanceMatrix.clearUpdateRanges(); batch.instanceMatrix.addUpdateRange(0, n * 16); batch.instanceMatrix.needsUpdate = true;
      if (ca) { batch.instanceColor.clearUpdateRanges(); batch.instanceColor.addUpdateRange(0, n * 3); batch.instanceColor.needsUpdate = true; }
    }
  };
}

// ---------------------------------------------------------------------------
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
  const { renderer, group, uniforms, half, R, Q, outside } = S;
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
  const { renderer, group, uniforms, half, R, Q, outside } = S;
  const gtex = groundTexture(renderer);
  gtex.repeat.set(R / 6, R / 6);
  const groundGeo = new THREE.CircleGeometry(170, 64);
  const ground = new THREE.Mesh(groundGeo, new THREE.MeshLambertMaterial({ map: gtex }));
  ground.rotation.x = -Math.PI / 2; ground.position.y = GROUND_Y; ground.receiveShadow = true;
  group.add(ground);
  // 遠くの丘
  const hillMat = new THREE.MeshLambertMaterial({ color: 0x5f8f4a });
  const hills = new THREE.Group();
  for (let i = 0; i < 14; i++) {
    const a = (i / 14) * Math.PI * 2 + rand(-0.1, 0.1), r = rand(110, 140);
    const h = new THREE.Mesh(new THREE.SphereGeometry(rand(20, 38), 24, 12), hillMat);
    h.scale.y = rand(0.25, 0.45);
    h.position.set(Math.cos(a) * r, GROUND_Y - 3, Math.sin(a) * r);
    hills.add(h);
  }
  mergeByMaterial(hills);
  group.add(hills);

}
// 草（1本ずつの葉）。映る区画をまとめる関数を返す
function addGrass(S) {
  const { renderer, group, uniforms, half, R, Q, outside } = S;
  const bladeGeo = new THREE.PlaneGeometry(0.06, 0.5, 1, 2);
  bladeGeo.translate(0, 0.25, 0);
  {
    const pos = bladeGeo.attributes.position, uv = bladeGeo.attributes.uv;
    const cols = [];
    for (let i = 0; i < pos.count; i++) {
      const t = uv.getY(i);
      pos.setX(i, pos.getX(i) * (1 - t * 0.9)); // 先を細く
      pos.setZ(i, t * t * 0.08);                // 少し反らせる
      const cc = new THREE.Color(0x2c4a1c).lerp(new THREE.Color(0x9cc45a), t);
      cols.push(cc.r, cc.g, cc.b);
    }
    bladeGeo.setAttribute('color', new THREE.Float32BufferAttribute(cols, 3));
    bladeGeo.computeVertexNormals();
  }
  const bladeMat = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide });
  addWind(bladeMat, uniforms, 0.12, true);
  const BLADES = Q.blades;
  const bladeItems = [];
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), sc = new THREE.Vector3(), p = new THREE.Vector3(), col = new THREE.Color();
  const up = new THREE.Vector3(0, 1, 0), tilt = new THREE.Euler();
  for (let i = 0; i < BLADES; i++) {
    // 盤面の近くを密に
    // 見える盤面の近くに集中させる
    const [x, z] = outside(half + 0.1, Math.random() < 0.75 ? half + 10 : R);
    tilt.set(rand(-0.25, 0.25), rand(0, Math.PI * 2), rand(-0.25, 0.25));
    q.setFromEuler(tilt);
    const s = rand(0.6, 1.5);
    sc.set(rand(0.8, 1.4), s, 1);
    p.set(x, GROUND_Y, z);
    m.compose(p, q, sc);
    col.setHSL(rand(0.2, 0.3), rand(0.4, 0.6), rand(0.65, 1.0) * 0.6 + 0.4);
    bladeItems.push({ m: m.clone(), c: col.clone() });
  }
  const bladeChunks = chunked(bladeGeo, bladeMat, bladeItems, R, 6);
  group.add(bladeChunks);
  const updateBlades = batched(bladeChunks);

  return updateBlades;
}
// 花
function addFlowers(S) {
  const { renderer, group, uniforms, half, R, Q, outside } = S;
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), sc = new THREE.Vector3(), p = new THREE.Vector3(), tilt = new THREE.Euler();
  const flowerGeo = new THREE.CircleGeometry(0.07, 6);
  flowerGeo.rotateX(-Math.PI / 2); flowerGeo.translate(0, 0.42, 0);
  const flowerMat = new THREE.MeshLambertMaterial({ side: THREE.DoubleSide });
  addWind(flowerMat, uniforms, 0.05, false);
  const FLOWERS = Q.flowers;
  const flowerItems = [];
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
  const { renderer, group, uniforms, half, R, Q, outside } = S;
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
    r.scale.set(s * rand(0.8, 1.5), s * rand(0.5, 0.9), s * rand(0.8, 1.4));
    r.position.set(x, GROUND_Y + s * 0.2, z); r.rotation.y = rand(0, 6);
    r.castShadow = r.receiveShadow = true;
    rocks.add(r);
  }
  mergeByMaterial(rocks);
  group.add(rocks);

}
// 木と茂み
// 木の部品：幹と枝（種類ごとに 1 つのインスタンスメッシュにまとめて描く）・葉のカード・それを足す道具
function treeKit() {
  const up = new THREE.Vector3(0, 1, 0);
  const leafKinds = {
    broad: { tex: leafTexture('broad'), cards: [] },
    birch: { tex: leafTexture('birch'), cards: [] },
    needle: { tex: leafTexture('needle'), cards: [] },
  };
  const limbs = { broad: [], birch: [], pine: [] };
  const addLimb = (kind, from, dir, len, rad) => {
    const mm = new THREE.Matrix4().compose(from.clone(), new THREE.Quaternion().setFromUnitVectors(up, dir.clone().normalize()), new THREE.Vector3(rad, len, rad));
    limbs[kind].push(mm);
    return from.clone().addScaledVector(dir.clone().normalize(), len);
  };
  const cluster = (kind, center, radius, n, size) => {
    for (let i = 0; i < n; i++) {
      const v = new THREE.Vector3(rand(-1, 1), rand(-0.6, 1), rand(-1, 1)).normalize().multiplyScalar(radius * Math.cbrt(Math.random()));
      leafKinds[kind].cards.push({
        p: center.clone().add(v),
        r: new THREE.Euler(rand(0, 6.28), rand(0, 6.28), rand(0, 6.28)),
        s: size * rand(0.75, 1.25),
        shade: 0.55 + 0.45 * ((v.y / radius) * 0.5 + 0.5), // 下側ほど暗く
      });
    }
  };

  return { up, leafKinds, limbs, addLimb, cluster };
}
// 広葉樹を立てる（幹・枝・葉のかたまり）。s は大きさの倍率
function broadTree(kit, x, z, s) {
  const { addLimb, cluster } = kit;
  const base = new THREE.Vector3(x, GROUND_Y, z);
  const h = rand(2.6, 3.6) * s;
  const top = addLimb('broad', base, new THREE.Vector3(rand(-0.1, 0.1), 1, rand(-0.1, 0.1)), h, 0.22 * s);
  cluster('broad', top.clone().add(new THREE.Vector3(0, 0.6 * s, 0)), 1.5 * s, 70, 1.0 * s);
  const nb = 4 + Math.floor(Math.random() * 3);
  for (let i = 0; i < nb; i++) {
    const a = (i / nb) * Math.PI * 2 + rand(-0.3, 0.3);
    const from = base.clone().add(new THREE.Vector3(0, h * rand(0.5, 0.85), 0));
    const end = addLimb('broad', from, new THREE.Vector3(Math.cos(a), rand(0.5, 1.1), Math.sin(a)), rand(1.2, 1.9) * s, 0.09 * s);
    cluster('broad', end, rand(1.0, 1.4) * s, 45, 0.9 * s);
  }
}
// 白樺を立てる
function birchTree(kit, x, z, s) {
  const { addLimb, cluster } = kit;
  const base = new THREE.Vector3(x, GROUND_Y, z);
  const h = rand(4, 5.5) * s;
  const lean = new THREE.Vector3(rand(-0.15, 0.15), 1, rand(-0.15, 0.15));
  const top = addLimb('birch', base, lean, h, 0.13 * s);
  for (let i = 0; i < 7; i++) {
    const t = rand(0.4, 0.95);
    const c = base.clone().addScaledVector(lean.clone().normalize(), h * t).add(new THREE.Vector3(rand(-0.6, 0.6), 0, rand(-0.6, 0.6)).multiplyScalar(s));
    cluster('birch', c, rand(0.75, 1.05) * s, 44, 0.75 * s);
  }
  cluster('birch', top, 0.9 * s, 40, 0.75 * s);
}
// 針葉樹を立てる
function pineTree(kit, x, z, s) {
  const { addLimb, leafKinds, up } = kit;
  const base = new THREE.Vector3(x, GROUND_Y, z);
  const h = rand(5.5, 7.5) * s;
  addLimb('pine', base, up, h * 0.92, 0.2 * s);
  const tiers = 10;
  for (let t = 0; t < tiers; t++) {
    const y = h * (0.22 + (t / tiers) * 0.78);
    const rr = Math.pow(1 - t / tiers, 1.1) * 2.1 * s + 0.25 * s;
    const n = Math.floor(18 + rr * 16);
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2, d = (0.35 + 0.65 * Math.sqrt(Math.random())) * rr;
      // 外向きに垂れ下がる枝葉（横から見ても面が見えるよう立てる）
      const card = new THREE.Object3D();
      card.position.set(x + Math.cos(a) * d * 0.75, GROUND_Y + y - d * 0.3 + rand(-0.2, 0.2), z + Math.sin(a) * d * 0.75);
      card.lookAt(x + Math.cos(a) * 10, card.position.y - 3, z + Math.sin(a) * 10);
      card.rotateZ(rand(0, 6.28));
      leafKinds.needle.cards.push({
        p: card.position.clone(), r: card.rotation.clone(),
        s: rand(0.9, 1.3) * s * (0.8 + rr / s * 0.25),
        shade: 0.5 + 0.5 * (d / rr) * 0.6 + (t / tiers) * 0.3,
      });
    }
  }
}
// 茂みを作る
function bush(kit, x, z, s) { kit.cluster('broad', new THREE.Vector3(x, GROUND_Y + 0.45 * s, z), 0.8 * s, 34, 0.75 * s); }
// 木の枝と葉を、種類ごとにまとめた描画物にして、風でそよぐ表現（時間 uTime）を付ける
function addTreeMeshes({ group, uniforms, R }, { limbs, leafKinds }) {
  const q = new THREE.Quaternion(), sc = new THREE.Vector3();
  const barkMats = Object.fromEntries(['broad', 'birch', 'pine'].map((k) => [k, new THREE.MeshLambertMaterial({ map: barkTexture(k) })]));
  const cyl = new THREE.CylinderGeometry(0.65, 1, 1, 10, 1, true);
  cyl.translate(0, 0.5, 0);
  for (const [kind, list] of Object.entries(limbs)) {
    if (!list.length) continue;
    group.add(chunked(cyl, barkMats[kind], list.map((mm) => ({ m: mm })), R, 1, { castShadow: true }));
  }
  const leafGeo = new THREE.PlaneGeometry(1, 1);
  for (const [kind, L] of Object.entries(leafKinds)) {
    if (!L.cards.length) continue;
    const mat = new THREE.MeshLambertMaterial({ map: L.tex, alphaTest: kind === 'needle' ? 0.3 : 0.45, side: THREE.DoubleSide });
    addWind(mat, uniforms, 0.05, false);
    const items = L.cards.map((cd) => ({ m: new THREE.Matrix4().compose(cd.p, q.setFromEuler(cd.r), sc.setScalar(cd.s)), c: new THREE.Color(cd.shade, cd.shade, cd.shade * 0.95) }));
    group.add(chunked(leafGeo, mat, items, R, 1));
  }
}

// 木と茂みを盤面の周りにぐるりと並べ（手前ほど小さく・まばらに）、幹・枝・葉のメッシュにして足す
function addTrees(S) {
  const { half, R, Q, outside } = S;
  const kit = treeKit();
  // 盤面の周りにぐるりと並べる（手前ほど小さく・まばらに）
  const TREES = Q.trees;
  for (let i = 0; i < TREES; i++) {
    const [x, z] = outside(half + 4, R - 2);
    const d = Math.max(Math.abs(x), Math.abs(z)) - half;
    const s = THREE.MathUtils.clamp(0.7 + d / 30, 0.7, 1.4) * rand(0.85, 1.15);
    if (s < 0.95 && Math.random() < 0.75) continue; // 小さい木（盤面に近いもの）は間引く
    const r = Math.random();
    if (r < 0.45) broadTree(kit, x, z, s); else if (r < 0.75) pineTree(kit, x, z, s); else birchTree(kit, x, z, s);
  }
  for (let i = 0; i < Q.bushes; i++) { const [x, z] = outside(half + 1.5, R - 4); bush(kit, x, z, rand(0.7, 1.3)); }
  addTreeMeshes(S, kit);
}
// 盤の外の景色（空・地面・草・花・岩・木）を、画質に合わせた細かさで作る。戻り値：group（シーンに足す）／update(t)（風の時間）／beforeRender(camera)（映る草の区画だけ描く）
export function buildScenery(renderer, N, quality = 'medium') {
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
