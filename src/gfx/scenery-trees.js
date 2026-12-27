// 景色の木と茂み（広葉樹・白樺・針葉樹）
import * as THREE from '../../vendor/three.module.min.js';
import { addWind, chunked } from './scenery-mesh.js';
import { GROUND_Y, barkTexture, leafTexture, rand } from './scenery-tex.js';

// 木の部品：幹と枝（種類ごとに 1 つのインスタンスメッシュにまとめて描く）・葉のカード・それを足す道具
function treeKit() {
  const up = new THREE.Vector3(0, 1, 0);
  // 葉の種類ごとの絵と、置く板（カード）の一覧
  const leafKinds = {
    broad: { tex: leafTexture('broad'), cards: [] },
    birch: { tex: leafTexture('birch'), cards: [] },
    needle: { tex: leafTexture('needle'), cards: [] },
  };
  // 幹・枝の一覧（種類ごとに、最後にまとめて描く）
  const limbs = { broad: [], birch: [], pine: [] };
  // from から dir の向きへ長さ len・太さ rad の枝を足し、枝の先の位置を返す
  const addLimb = (kind, from, dir, len, rad) => {
    const mm = new THREE.Matrix4().compose(from.clone(), new THREE.Quaternion().setFromUnitVectors(up, dir.clone().normalize()), new THREE.Vector3(rad, len, rad));
    limbs[kind].push(mm);
    return from.clone().addScaledVector(dir.clone().normalize(), len);
  };
  // center の周りに葉の板を n 枚散らす
  const cluster = (kind, center, radius, n, size) => {
    for (let i = 0; i < n; i++) {
      // ∛ を取ると、球の中に偏りなく散らばる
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
  // 広葉樹：幹のてっぺんに大きな葉のかたまり、途中から出た 4〜6 本の枝の先にも
  const { addLimb, cluster } = kit;
  const base = new THREE.Vector3(x, GROUND_Y, z);
  const h = rand(2.6, 3.6) * s;
  const top = addLimb('broad', base, new THREE.Vector3(rand(-0.1, 0.1), 1, rand(-0.1, 0.1)), h, 0.22 * s);
  cluster('broad', top.clone().add(new THREE.Vector3(0, 0.6 * s, 0)), 1.5 * s, 70, 1.0 * s);
  const nb = 4 + Math.floor(Math.random() * 3);
  for (let i = 0; i < nb; i++) {
    const a = (i / nb) * Math.PI * 2 + rand(-0.3, 0.3);
    const from = base.clone().add(new THREE.Vector3(0, h * rand(0.5, 0.85), 0));
    // 枝はぐるりと等間隔に、斜め上へ
    const end = addLimb('broad', from, new THREE.Vector3(Math.cos(a), rand(0.5, 1.1), Math.sin(a)), rand(1.2, 1.9) * s, 0.09 * s);
    cluster('broad', end, rand(1.0, 1.4) * s, 45, 0.9 * s);
  }
}
// 白樺を立てる
function birchTree(kit, x, z, s) {
  // 白樺：少し傾いた細い幹に沿って、小さな葉のかたまりを 7 つと、てっぺんに1つ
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
  // 松：まっすぐな幹に、下ほど広い 10 段の葉
  const { addLimb, leafKinds, up } = kit;
  const base = new THREE.Vector3(x, GROUND_Y, z);
  const h = rand(5.5, 7.5) * s;
  addLimb('pine', base, up, h * 0.92, 0.2 * s);
  const tiers = 10;
  for (let t = 0; t < tiers; t++) {
    const y = h * (0.22 + (t / tiers) * 0.78);
    // 段の半径（上へ行くほど狭い）と葉の枚数
    const rr = Math.pow(1 - t / tiers, 1.1) * 2.1 * s + 0.25 * s;
    const n = Math.floor(18 + rr * 16);
    for (let i = 0; i < n; i++) {
      // 幹から離れた所ほど多く
      const a = Math.random() * Math.PI * 2, d = (0.35 + 0.65 * Math.sqrt(Math.random())) * rr;
      // 外向きに垂れ下がる枝葉（横から見ても面が見えるよう立てる）
      const card = new THREE.Object3D();
      card.position.set(x + Math.cos(a) * d * 0.75, GROUND_Y + y - d * 0.3 + rand(-0.2, 0.2), z + Math.sin(a) * d * 0.75);
      // 葉の板を外側の少し下へ向ける
      card.lookAt(x + Math.cos(a) * 10, card.position.y - 3, z + Math.sin(a) * 10);
      card.rotateZ(rand(0, 6.28));
      leafKinds.needle.cards.push({
        p: card.position.clone(), r: card.rotation.clone(),
        s: rand(0.9, 1.3) * s * (0.8 + rr / s * 0.25),
        // 内側と下の段ほど暗く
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
  // 幹は 1×1×1 の円柱1つを、枝ごとの大きさ・向きで使い回す
  const barkMats = Object.fromEntries(['broad', 'birch', 'pine'].map((k) => [k, new THREE.MeshLambertMaterial({ map: barkTexture(k) })]));
  const cyl = new THREE.CylinderGeometry(0.65, 1, 1, 10, 1, true);
  cyl.translate(0, 0.5, 0);
  for (const [kind, list] of Object.entries(limbs)) {
    if (!list.length) continue;
    // 種類ごとに1回で描く
    group.add(chunked(cyl, barkMats[kind], list.map((mm) => ({ m: mm })), R, 1, { castShadow: true }));
  }
  const leafGeo = new THREE.PlaneGeometry(1, 1);
  for (const [kind, L] of Object.entries(leafKinds)) {
    if (!L.cards.length) continue;
    // alphaTest：絵の透けた所は描かない（重なりの順番を気にせずに済む）
    const mat = new THREE.MeshLambertMaterial({ map: L.tex, alphaTest: kind === 'needle' ? 0.3 : 0.45, side: THREE.DoubleSide });
    addWind(mat, uniforms, 0.05, false);
    // 葉ごとの明るさを色として持たせる
    const items = L.cards.map((cd) => ({ m: new THREE.Matrix4().compose(cd.p, q.setFromEuler(cd.r), sc.setScalar(cd.s)), c: new THREE.Color(cd.shade, cd.shade, cd.shade * 0.95) }));
    group.add(chunked(leafGeo, mat, items, R, 1));
  }
}

// 木と茂みを盤面の周りにぐるりと並べ（手前ほど小さく・まばらに）、幹・枝・葉のメッシュにして足す
export function addTrees(S) {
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
