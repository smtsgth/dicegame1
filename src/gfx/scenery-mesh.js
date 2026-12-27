// 景色のたくさんの小物をまとめて描く道具：風の揺れ・区画ごとのインスタンス・映る区画だけのまとめ描き
import * as THREE from '../../vendor/three.module.min.js';

// 風で揺れるシェーダを差し込む
export function addWind(material, uniforms, strength, heightFromUv) {
  // three.js の標準の頂点シェーダに「風で横へずらす」を差し込む。wpos は植物の生えた場所、hgt は揺れやすさ（草は先ほど大きい）、gust は強弱のうねり、sway は細かい揺れ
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
export function chunked(geo, mat, items, R, cells, { castShadow = false } = {}) {
  const out = new THREE.Group();
  const buckets = Array.from({ length: cells * cells }, () => []);
  const cellOf = (v) => Math.min(cells - 1, Math.max(0, Math.floor(((v + R) / (2 * R)) * cells))); // 座標 → 何番目の区画か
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
export function batched(chunks) {
  // 区画ごとのまとまりを、いっぱいまで入る1つの大きなまとまりへ、見えるものだけ写して描く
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
  // 画面に映る範囲・計算用の入れ物
  const frustum = new THREE.Frustum(), pm = new THREE.Matrix4(), sph = new THREE.Sphere(), v = new THREE.Vector3();
  const vis = [];
  let key = ''; // 前に描いた区画の並び（同じなら写し直さない）
  return function update(camera) {
    // 今のカメラに映る範囲
    pm.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    frustum.setFromProjectionMatrix(pm);
    vis.length = 0;
    for (const p of parts) {
      // 区画を囲む球が映らなければ飛ばす
      sph.copy(p.boundingSphere).applyMatrix4(p.matrixWorld);
      if (!frustum.intersectsSphere(sph)) continue;
      // 奥行き。手前から描くと、隠れる所を塗らずに済む
      p.userData.z = v.copy(p.boundingSphere.center).applyMatrix4(p.matrixWorld).applyMatrix4(pm).z;
      vis.push(p);
    }
    vis.sort((a, b) => (a.userData.z !== b.userData.z ? a.userData.z - b.userData.z : a.id - b.id));
    let k = '';
    for (const p of vis) k += p.id + ',';
    // 見える区画も順番も前と同じなら何もしない
    if (k === key) return;
    key = k;
    // 見える区画の位置と色を、前から詰めて写す
    let n = 0;
    const ma = batch.instanceMatrix.array, ca = withColor ? batch.instanceColor.array : null;
    for (const p of vis) {
      ma.set(p.instanceMatrix.array.subarray(0, p.count * 16), n * 16);
      if (ca) ca.set(p.instanceColor.array.subarray(0, p.count * 3), n * 3);
      n += p.count;
    }
    batch.count = n;
    if (n > 0) {
      // 書いた範囲だけを GPU へ送る
      batch.instanceMatrix.clearUpdateRanges(); batch.instanceMatrix.addUpdateRange(0, n * 16); batch.instanceMatrix.needsUpdate = true;
      if (ca) { batch.instanceColor.clearUpdateRanges(); batch.instanceColor.addUpdateRange(0, n * 3); batch.instanceColor.needsUpdate = true; }
    }
  };
}
