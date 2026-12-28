// 景色の木と茂み（広葉樹・白樺・針葉樹）。高さ・枝の数・葉の枚数は data/scenery.js の TREES
import * as THREE from '../../vendor/three.module.min.js';
import { addWind, batched, chunked } from './scenery-mesh.js';
import { CELLS, GROUND_Y, TREES } from '../data/scenery.js';
import { barkTexture, leafTexture, rand } from './scenery-tex.js';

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
  const { addLimb, cluster } = kit, { height, lean, trunk, crown, branches: br } = TREES.broad;
  const base = new THREE.Vector3(x, GROUND_Y, z);
  const h = rand(...height) * s;
  const top = addLimb('broad', base, new THREE.Vector3(rand(...lean), 1, rand(...lean)), h, trunk * s);
  cluster('broad', top.clone().add(new THREE.Vector3(0, crown.up * s, 0)), crown.r * s, crown.n, crown.size * s);
  const nb = br.min + Math.floor(Math.random() * br.extra);
  for (let i = 0; i < nb; i++) {
    const a = (i / nb) * Math.PI * 2 + rand(...br.turn);
    const from = base.clone().add(new THREE.Vector3(0, h * rand(...br.from), 0));
    // 枝はぐるりと等間隔に、斜め上へ
    const end = addLimb('broad', from, new THREE.Vector3(Math.cos(a), rand(...br.rise), Math.sin(a)), rand(...br.len) * s, br.thick * s);
    cluster('broad', end, rand(...br.leaf.r) * s, br.leaf.n, br.leaf.size * s);
  }
}
// 白樺を立てる
function birchTree(kit, x, z, s) {
  const { addLimb, cluster } = kit, { height, lean: ln, trunk, clumps: cl, crown } = TREES.birch;
  const base = new THREE.Vector3(x, GROUND_Y, z);
  const h = rand(...height) * s;
  const lean = new THREE.Vector3(rand(...ln), 1, rand(...ln));
  const top = addLimb('birch', base, lean, h, trunk * s);
  for (let i = 0; i < cl.count; i++) {
    const t = rand(...cl.at); // 幹のどの高さに付けるか（0 根元〜1 てっぺん）
    const c = base.clone().addScaledVector(lean.clone().normalize(), h * t).add(new THREE.Vector3(rand(...cl.off), 0, rand(...cl.off)).multiplyScalar(s));
    cluster('birch', c, rand(...cl.r) * s, cl.n, cl.size * s);
  }
  cluster('birch', top, crown.r * s, crown.n, crown.size * s);
}
// 針葉樹を立てる
function pineTree(kit, x, z, s) {
  const { addLimb, leafKinds, up } = kit, { height, trunk, trunkTop, tiers, leafSize, tierFrom, spread: [narrow, wide, top], cards, leaf: L, shade } = TREES.pine;
  const base = new THREE.Vector3(x, GROUND_Y, z);
  const h = rand(...height) * s;
  addLimb('pine', base, up, h * trunkTop, trunk * s);
  for (let t = 0; t < tiers; t++) {
    const y = h * (tierFrom + (t / tiers) * (1 - tierFrom));
    // 段の半径（上へ行くほど狭い）と葉の枚数
    const rr = Math.pow(1 - t / tiers, narrow) * wide * s + top * s;
    const n = Math.floor(cards[0] + rr * cards[1]);
    for (let i = 0; i < n; i++) {
      // 幹から離れた所ほど多く
      const a = Math.random() * Math.PI * 2, d = (L.at[0] + L.at[1] * Math.sqrt(Math.random())) * rr;
      // 外向きに垂れ下がる枝葉（横から見ても面が見えるよう立てる）
      const card = new THREE.Object3D();
      card.position.set(x + Math.cos(a) * d * L.reach, GROUND_Y + y - d * L.droop + rand(...L.bumpy), z + Math.sin(a) * d * L.reach);
      // 葉の板を外側の少し下へ向ける
      card.lookAt(x + Math.cos(a) * 10, card.position.y - 3, z + Math.sin(a) * 10);
      card.rotateZ(rand(0, 6.28));
      leafKinds.needle.cards.push({
        p: card.position.clone(), r: card.rotation.clone(),
        s: rand(...leafSize) * s * (L.grow[0] + rr / s * L.grow[1]),
        // 内側と下の段ほど暗く
        shade: shade.base + (d / rr) * shade.outer + (t / tiers) * shade.upper,
      });
    }
  }
}
// 茂みを作る
function bush(kit, x, z, s) { const { up, r, n, size } = TREES.bush; kit.cluster('broad', new THREE.Vector3(x, GROUND_Y + up * s, z), r * s, n, size * s); }
// 木の枝と葉を、種類ごとにまとめた描画物にして、風でそよぐ表現（時間 uTime）を付ける
function addTreeMeshes({ group, uniforms, updates, R }, { limbs, leafKinds }) {
  const q = new THREE.Quaternion(), sc = new THREE.Vector3();
  // 幹は 1×1×1 の円柱1つを、枝ごとの大きさ・向きで使い回す
  const barkMats = Object.fromEntries(['broad', 'birch', 'pine'].map((k) => [k, new THREE.MeshLambertMaterial({ map: barkTexture(k) })]));
  const cyl = new THREE.CylinderGeometry(0.65, 1, 1, TREES.sides, 1, true);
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
    const mat = new THREE.MeshLambertMaterial({ map: L.tex, alphaTest: TREES.leafCut[kind] ?? TREES.leafCut.other, side: THREE.DoubleSide });
    addWind(mat, uniforms, TREES.leafWind, false);
    // 葉ごとの明るさを色として持たせる
    const items = L.cards.map((cd) => ({ m: new THREE.Matrix4().compose(cd.p, q.setFromEuler(cd.r), sc.setScalar(cd.s)), c: new THREE.Color(cd.shade, cd.shade, cd.shade * TREES.leafYellow) }));
    const chunks = chunked(leafGeo, mat, items, R, CELLS.leaves);
    group.add(chunks); updates.push(batched(chunks));
  }
}

// 木と茂みを盤面の周りにぐるりと並べ（手前ほど小さく・まばらに）、幹・枝・葉のメッシュにして足す
export function addTrees(S) {
  const { half, R, Q, outside } = S;
  const kit = treeKit();
  const plant = { broad: broadTree, pine: pineTree, birch: birchTree };
  const { scale, thin, mix } = TREES;
  for (let i = 0; i < Q.trees; i++) {
    const [x, z] = outside(half + 4, R - 2);
    const d = Math.max(Math.abs(x), Math.abs(z)) - half; // 盤の端からの距離
    const s = THREE.MathUtils.clamp(scale.min + d / scale.dist, scale.min, scale.max) * rand(...scale.vary);
    if (s < thin.below && Math.random() < thin.rate) continue; // 小さい木（盤面に近いもの）は間引く
    const r = Math.random();
    plant[mix.find(([upTo]) => r < upTo)[1]](kit, x, z, s);
  }
  for (let i = 0; i < Q.bushes; i++) { const [x, z] = outside(half + 1.5, R - 4); bush(kit, x, z, rand(...TREES.bush.scale)); }
  addTreeMeshes(S, kit);
}
