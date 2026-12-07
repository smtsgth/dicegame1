// 描画を速くするため、同じ材質のメッシュを1つにまとめる（描画呼び出しの回数を減らす）
import * as THREE from '../vendor/three.module.min.js';

const ATTRS = ['position', 'normal', 'uv'];

function mergeGeometries(geos) {
  let total = 0;
  for (const g of geos) total += g.attributes.position.count;
  const out = new THREE.BufferGeometry();
  for (const name of ATTRS) {
    const size = name === 'uv' ? 2 : 3;
    const arr = new Float32Array(total * size);
    let off = 0;
    for (const g of geos) {
      const a = g.attributes[name];
      if (a) arr.set(a.array.subarray(0, a.count * size), off);
      off += g.attributes.position.count * size;
    }
    out.setAttribute(name, new THREE.BufferAttribute(arr, size));
  }
  out.computeBoundingSphere();
  return out;
}

// container の子孫のメッシュを材質ごとに1つへまとめる（skip の中には入らない）
export function mergeByMaterial(container, skip = null) {
  container.updateMatrixWorld(true);
  const inv = container.matrixWorld.clone().invert();
  const buckets = new Map();
  const victims = [];
  const visit = (o) => {
    if (o === skip) return;
    if (o.isMesh && !o.isInstancedMesh && o.geometry.attributes.position) {
      const g = o.geometry.index ? o.geometry.toNonIndexed() : o.geometry.clone();
      for (const k of Object.keys(g.attributes)) if (!ATTRS.includes(k)) g.deleteAttribute(k);
      g.applyMatrix4(new THREE.Matrix4().multiplyMatrices(inv, o.matrixWorld));
      const key = o.material;
      if (!buckets.has(key)) buckets.set(key, { geos: [], cast: false, receive: false });
      const b = buckets.get(key);
      b.geos.push(g); b.cast ||= o.castShadow; b.receive ||= o.receiveShadow;
      victims.push(o);
    }
    for (const ch of o.children) visit(ch);
  };
  for (const ch of container.children) visit(ch);
  // 子にメッシュ以外（グループ等）を持つものは残し、メッシュだけ外す
  for (const v of victims) {
    const keep = v.children.filter((ch) => !victims.includes(ch));
    for (const ch of keep) { ch.applyMatrix4(v.matrix); v.parent.add(ch); }
    v.parent.remove(v);
  }
  for (const [mat, b] of buckets) {
    const m = new THREE.Mesh(mergeGeometries(b.geos), mat);
    m.castShadow = b.cast; m.receiveShadow = b.receive;
    container.add(m);
    for (const g of b.geos) g.dispose();
  }
}
