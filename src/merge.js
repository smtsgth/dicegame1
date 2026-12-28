// 描画を速くするため、同じ材質のメッシュを1つにまとめる（描画呼び出しの回数を減らす）
import * as THREE from '../vendor/three.module.min.js';

const ATTRS = ['position', 'normal', 'uv']; // まとめた形に残す頂点の情報（位置・法線・絵の座標）

const vertsOf = (g) => g.attributes.position.count; // 形の頂点の数
const sum = (list, f) => list.reduce((n, x) => n + f(x), 0);
// 頂点の情報 name を、全部の形ぶん1本の配列へ順につなぐ。total：頂点の数の合計
function joinAttr(geos, name, total) {
  const size = name === 'uv' ? 2 : 3, arr = new Float32Array(total * size);
  let off = 0;
  for (const g of geos) {
    const a = g.attributes[name];
    if (a) arr.set(a.array.subarray(0, a.count * size), off); // その情報を持たない形の分は 0 のまま
    off += vertsOf(g) * size;
  }
  return new THREE.BufferAttribute(arr, size);
}
// 三角形を指す頂点の番号も1本につなぐ。後ろの形は、前までの頂点の数だけ番号をずらす
// （元の形が頂点を共有していればそのまま使うので、頂点の計算が1つの頂点につき1回で済む）
function joinIndex(geos, total) {
  const n = sum(geos, (g) => (g.index ? g.index.count : vertsOf(g)));
  const idx = total > 65535 ? new Uint32Array(n) : new Uint16Array(n); // 頂点が 65535 を超えたら 32 ビットの番号がいる
  let at = 0, base = 0;
  for (const g of geos) {
    const count = g.index ? g.index.count : vertsOf(g);
    for (let i = 0; i < count; i++) idx[at++] = (g.index ? g.index.array[i] : i) + base; // 番号を持たない形は、頂点が並んだ順の三角形
    base += vertsOf(g);
  }
  return new THREE.BufferAttribute(idx, 1);
}
// 同じ材質の形（ジオメトリ）をひとつにまとめる。位置・法線・UV（あれば色）を連結する
function mergeGeometries(geos) {
  const total = sum(geos, vertsOf), out = new THREE.BufferGeometry();
  for (const name of geos[0].attributes.color ? [...ATTRS, 'color'] : ATTRS) out.setAttribute(name, joinAttr(geos, name, total));
  out.setIndex(joinIndex(geos, total));
  out.computeBoundingSphere();
  return out;
}

// 色だけが違う材質を見分ける鍵（模様の画像を使うもの・特別な材質は、その材質だけで1つ）
function lookKey(m) {
  if (!(m.isMeshStandardMaterial || m.isMeshBasicMaterial) || m.map || m.transparent || m.vertexColors) return m;
  return [m.type, m.roughness, m.metalness, m.side, m.emissive ? m.emissive.getHex() : 0, m.flatShading].join('|');
}

// メッシュ o の形の写しを、行列 inv を掛けた位置に直して返す。使わない情報は落とす（形ごとに持ち物がちがうと、つなげない）
function placedCopy(o, inv) {
  const g = o.geometry.clone();
  for (const k of Object.keys(g.attributes)) if (!ATTRS.includes(k)) g.deleteAttribute(k);
  g.applyMatrix4(new THREE.Matrix4().multiplyMatrices(inv, o.matrixWorld));
  g.userData.mat = o.material;
  return g;
}
// container の子孫のメッシュを順にたどり、材質ごとの組にする。戻り値：[組の一覧, まとめ終わったら外す元のメッシュ]
function collect(container, byColor) {
  // container から見た位置に直すため、その逆の行列を使う
  container.updateMatrixWorld(true);
  const inv = container.matrixWorld.clone().invert(), buckets = new Map(), victims = [];
  const visit = (o) => {
    if (o.isMesh && !o.isInstancedMesh && o.geometry.attributes.position) {
      // 同じ材質（byColor なら、色だけがちがう材質も）を1つの組に
      const key = byColor ? lookKey(o.material) : o.material;
      if (!buckets.has(key)) buckets.set(key, { geos: [], mats: new Set(), cast: false, receive: false });
      const b = buckets.get(key);
      // 影を落とす・受けるは、組の中に1つでもあればそうする
      b.geos.push(placedCopy(o, inv)); b.mats.add(o.material); b.cast ||= o.castShadow; b.receive ||= o.receiveShadow;
      victims.push(o);
    }
    for (const ch of o.children) visit(ch);
  };
  for (const ch of container.children) visit(ch);
  return [[...buckets.values()], victims];
}
// 元のメッシュだけを外す。子にメッシュ以外（グループ等）を持つものは、その子を親へ移して残す
function detach(victims) {
  for (const v of victims) {
    const keep = v.children.filter((ch) => !victims.includes(ch));
    for (const ch of keep) { ch.applyMatrix4(v.matrix); v.parent.add(ch); }
    v.parent.remove(v);
  }
}
// 色の違う材質の組を、白い材質1つで描けるようにする：もとの色を頂点の色として持たせる
function paintVertices({ geos, mats }) {
  for (const g of geos) {
    const c = g.userData.mat.color, n = vertsOf(g), arr = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) { arr[i * 3] = c.r; arr[i * 3 + 1] = c.g; arr[i * 3 + 2] = c.b; }
    g.setAttribute('color', new THREE.BufferAttribute(arr, 3));
  }
  const mat = [...mats][0].clone();
  mat.color.setRGB(1, 1, 1); mat.vertexColors = true;
  return mat;
}
// container の子孫のメッシュを材質ごとに1つへまとめる
// byColor：色だけが違う材質もまとめ、色は頂点の色として持つ（描画の回数がさらに減る）
export function mergeByMaterial(container, { byColor = false } = {}) {
  const [buckets, victims] = collect(container, byColor);
  detach(victims);
  // 組ごとに1つのメッシュにして、container に戻す
  for (const b of buckets) {
    const mat = b.mats.size > 1 ? paintVertices(b) : [...b.mats][0], m = new THREE.Mesh(mergeGeometries(b.geos), mat);
    m.castShadow = b.cast; m.receiveShadow = b.receive;
    container.add(m);
    for (const g of b.geos) g.dispose(); // もとの形の写しは、つなぎ終わったので GPU の記憶から外す
  }
}
