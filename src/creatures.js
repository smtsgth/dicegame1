// 生き物のモデル（すべてオリジナルデザイン）。11種類 × 5色。どんな形の部品をどこに付けるかは data/creature-shapes.js の表にあり、ここではそのとおりに組み立てる
import * as THREE from '../vendor/three.module.min.js';
import { BODY, FEET, SHAPES, STRAND } from './data/creature-shapes.js';
import { ABILITY, SPECIES } from './data/species.js';
import { mergeByMaterial } from './merge.js';
export { SPECIES };

// 能力値（1〜10）から、動きの時間の倍率にする（小さいほど速い）：10 → ×0.65 … 5 → ×1.025 … 1 → ×1.325
const abilityMul = (lv) => ABILITY.best + (10 - lv) * ABILITY.per;
// 種類の一覧（data/species.js）に、動きの時間の倍率 roll・walk・jump を足す
for (const sp of SPECIES) [sp.roll, sp.walk, sp.jump] = sp.ab.map(abilityMul);

// 生き物の材質（色・ざらつき）
const mat = (color, rough = 0.8, extra = {}) => new THREE.MeshStandardMaterial({ color, roughness: rough, ...extra });
// 色を白に近づける
const lighten = (c, k) => new THREE.Color(c).lerp(new THREE.Color(0xffffff), k);
// 色を黒に近づける
const darken = (c, k) => new THREE.Color(c).lerp(new THREE.Color(0x000000), k);

// 根元が太く先が細い、曲がった毛束の形。points 通る点、r 根元の太さ
const _v = new THREE.Vector3();
// 毛の1本の形（先が細くなる筒）。全部の毛で同じ形を使い回す
function strandGeometry(points, r) {
  // 点を通るなめらかな曲線に沿って筒を作る
  const curve = new THREE.CatmullRomCurve3(points.map((p) => new THREE.Vector3(...p)));
  const { seg, rad } = STRAND;
  const geo = new THREE.TubeGeometry(curve, seg, r, rad, false);
  const pos = geo.attributes.position;
  for (let i = 0; i <= seg; i++) {
    // 曲線の長さで等分した位置（輪の中心）
    const P = curve.getPointAt(i / seg);
    // 先へ行くほど細く（根元 1 → 先 1−STRAND.thin）
    const k = 1 - (i / seg) * STRAND.thin;
    for (let j = 0; j <= rad; j++) {
      const idx = i * (rad + 1) + j;
      // 輪の点を、中心へ向けて k 倍に縮める
      _v.fromBufferAttribute(pos, idx).sub(P).multiplyScalar(k).add(P);
      pos.setXYZ(idx, _v.x, _v.y, _v.z);
    }
  }
  // 形を変えたので、光の当たり方を決める法線を作り直す
  geo.computeVertexNormals();
  return geo;
}

// 折れ線で囲んだ平たい板の形
function shapeGeometry(points) {
  const shape = new THREE.Shape();
  shape.moveTo(...points[0]); for (const p of points.slice(1)) shape.lineTo(...p);
  return new THREE.ShapeGeometry(shape);
}
// 表の geo（[種類, 大きさ…]）から形を作る
const SPECIAL = { Strand: strandGeometry, Shape: shapeGeometry };
const makeGeometry = ([kind, ...args]) => (SPECIAL[kind] ? SPECIAL[kind](...args) : new THREE[kind + 'Geometry'](...args));

// 選んだ色 c の生き物で使う材質を、表の mat から引く関数を作る。名前で呼ぶもの（毛・目・ほお・足）は1つを使い回す
function materials(c, { fur, rough, feet }) {
  // 表の色：数ならその色、{ light・dark } なら選んだ色を白・黒に近づける
  const colorOf = (v) => (typeof v === 'number' ? v : v.dark !== undefined ? darken(c, v.dark) : lighten(c, v.light));
  const furColor = fur === undefined ? c : colorOf(fur);
  const named = {
    fur: mat(furColor, rough), dark: mat(...BODY.dark), pink: mat(...BODY.pink), white: new THREE.MeshBasicMaterial({ color: 0xffffff }),
    feet: mat(feet === undefined ? darken(furColor, BODY.feet.dark) : colorOf(feet), BODY.feet.rough),
  };
  const made = new Map(); // 表の mat → 作った材質（同じ mat なら使い回す）
  return (m) => {
    if (named[m]) return named[m];
    if (!made.has(m)) made.set(m, mat(colorOf(m.color), m.rough, m.double ? { side: THREE.DoubleSide } : {}));
    return made.get(m);
  };
}

// 表の部品 part（と、その子）を作って parent に付ける
const UP = new THREE.Vector3(0, 1, 0);
// 体の部品（形 geo・色の材質 mat）を group に足し、位置などを決めて返す
function addPart(parent, part, matOf) {
  // at 位置・scale 伸び縮み・rot 回転・dir 向ける方向・shadow 影を落とすか・parts この部品に付く子の部品
  const { at = [0, 0, 0], scale, rot, dir, shadow = true, parts = [] } = part;
  const o = new THREE.Mesh(makeGeometry(part.geo), matOf(part.mat));
  o.position.set(...at); o.castShadow = shadow;
  if (scale) o.scale.set(...scale);
  if (rot) o.rotation.set(...rot);
  if (dir) o.quaternion.setFromUnitVectors(UP, new THREE.Vector3(...dir)); // 上を向いた円すいを、dir の向きへ回す
  // 子は親の中の位置で置かれ、親と一緒に動く
  for (const child of parts) addPart(o, child, matOf);
  parent.add(o);
}

// 種族と色ごとの、まとめ終えた部品 { body, feet }（それぞれ [形, 材質, 影を落とすか, 影を受けるか] の並び）。1度だけ作り、同じ見た目の生き物で使い回す
// （毎回作ると、試合のたびに GPU の記憶に形が増えていくうえ、始まる時に待たされる）。形も材質も書き換えないこと（変えたい時は写しを使う）
const models = new Map();
// container の直下のメッシュを、使い回せる部品の並びにする
const partsOf = (container) => container.children.filter((o) => o.isMesh).map((o) => [o.geometry, o.material, o.castShadow, o.receiveShadow]);
// 部品を材質ごとにまとめて描画を軽くする。体（弾む）と足は別々にまとめる
function makeModel(sp, colorIdx) {
  const shape = SHAPES[sp.id], matOf = materials(sp.colors[colorIdx], shape), body = new THREE.Group(), feet = new THREE.Group();
  for (const part of shape.parts) addPart(body, part, matOf);
  for (const part of FEET) addPart(feet, part, matOf);
  mergeByMaterial(body, { byColor: true }); mergeByMaterial(feet, { byColor: true });
  return { body: partsOf(body), feet: partsOf(feet) };
}
// 使い回している材質全部（影の有無を切り替えた時に、盤に出ていない生き物の分も作り直すため。gfx/quality.js）
export const creatureMaterials = () => [...models.values()].flatMap((m) => [...m.body, ...m.feet].map(([, material]) => material));
// 部品の並びからメッシュを作って parent に付ける
function addMeshes(parent, parts) {
  for (const [geo, material, cast, receive] of parts) {
    const o = new THREE.Mesh(geo, material);
    o.castShadow = cast; o.receiveShadow = receive;
    parent.add(o);
  }
}
// 種族と色の番号から生き物のモデルを作る。userData.body は揺れ・つぶれを付ける部分で、足は g に直に付けて地面から離さない
export function buildCreature(speciesIdx, colorIdx) {
  // 番号が範囲の外なら最初の生き物にする
  const sp = SPECIES[speciesIdx] || SPECIES[0], c = colorIdx % 5, key = `${sp.id}|${c}`;
  if (!models.has(key)) models.set(key, makeModel(sp, c));
  const { body, feet } = models.get(key), g = new THREE.Group(), b = new THREE.Group();
  g.add(b); g.userData.body = b;
  addMeshes(b, body); addMeshes(g, feet);
  g.scale.setScalar(BODY.size);
  return g;
}
