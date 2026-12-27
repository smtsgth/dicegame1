// 生き物のモデル（すべてオリジナルデザイン）。11種類 × 5色。
import * as THREE from '../vendor/three.module.min.js';
import { SPECIES } from './data/species.js';
import { mergeByMaterial } from './merge.js';
export { SPECIES };

// 能力値（1〜10）から、動きの時間の倍率にする（小さいほど速い）：10 → ×0.65 … 5 → ×1.025 … 1 → ×1.325
const abilityMul = (lv) => 0.65 + (10 - lv) * 0.075;
// 種類の一覧（data/species.js）に、動きの時間の倍率 roll・walk・jump を足す
for (const sp of SPECIES) [sp.roll, sp.walk, sp.jump] = sp.ab.map(abilityMul);

// 生き物の材質（色・ざらつき）
const mat = (color, rough = 0.8, extra = {}) => new THREE.MeshStandardMaterial({ color, roughness: rough, ...extra });
// 色を白に近づける
const lighten = (c, k) => new THREE.Color(c).lerp(new THREE.Color(0xffffff), k);
// 色を黒に近づける
const darken = (c, k) => new THREE.Color(c).lerp(new THREE.Color(0x000000), k);

// 形と材質から、位置つきの物体を作る（影を落とすかも指定）
function mesh(geo, m, x = 0, y = 0, z = 0, shadow = true) {
  const o = new THREE.Mesh(geo, m);
  o.position.set(x, y, z);
  o.castShadow = shadow;
  return o;
}

// 根元が太く先が細い、曲がった毛束
const _v = new THREE.Vector3();
function strand(points, r, m) {
  // 点を通るなめらかな曲線に沿って筒を作る
  const curve = new THREE.CatmullRomCurve3(points.map((p) => new THREE.Vector3(...p)));
  const seg = 12, rad = 6;
  const geo = new THREE.TubeGeometry(curve, seg, r, rad, false);
  const pos = geo.attributes.position;
  for (let i = 0; i <= seg; i++) {
    // 曲線の長さで等分した位置（輪の中心）
    const P = curve.getPointAt(i / seg);
    // 先へ行くほど細く（根元 1 → 先 0.12）
    const k = 1 - (i / seg) * 0.88;
    for (let j = 0; j <= rad; j++) {
      const idx = i * (rad + 1) + j;
      // 輪の点を、中心へ向けて k 倍に縮める
      _v.fromBufferAttribute(pos, idx).sub(P).multiplyScalar(k).add(P);
      pos.setXYZ(idx, _v.x, _v.y, _v.z);
    }
  }
  // 形を変えたので、光の当たり方を決める法線を作り直す
  geo.computeVertexNormals();
  const o = new THREE.Mesh(geo, m);
  o.castShadow = true;
  return o;
}

// 共通の体（丸い胴体・目・ほっぺ・口・足）
function base(color, opt = {}) {
  const g = new THREE.Group();
  // body は揺れ・つぶれを付ける部分。足は g に直に付けて地面から離さない
  const body = new THREE.Group();
  g.add(body);
  // 材質：毛・黒（目）・白（目の光）・ピンク（ほお・耳の中）・足
  const fur = mat(color, opt.rough ?? 0.85);
  const dark = mat(0x22202a, 0.3);
  const white = new THREE.MeshBasicMaterial({ color: 0xffffff });
  const pink = mat(0xff9fb8, 0.8);
  const footMat = mat(opt.feet ?? darken(color, 0.15), 0.7);

  // 胴：球を縦横に伸び縮みさせ、底が足の高さに来るように置く
  const torso = mesh(new THREE.SphereGeometry(0.3, 32, 24), fur, 0, 0.3, 0);
  torso.scale.set(opt.sx ?? 1, opt.sy ?? 0.92, opt.sz ?? 1);
  torso.position.y = 0.3 * (opt.sy ?? 0.92) + 0.03;
  body.add(torso);
  // おなかの色ちがい（少し前に出した球）
  if (opt.belly) {
    const b = mesh(new THREE.SphereGeometry(0.22, 24, 16), mat(opt.belly, 0.85), 0, 0.26, 0.12);
    b.scale.set(1, 1, 0.75); body.add(b);
  }
  // 目の高さ・前後・左右の開き
  const ey = opt.eyeY ?? 0.37, ez = opt.eyeZ ?? 0.265, ex = opt.eyeX ?? 0.1;
  if (!opt.noEyes) {
    for (const s of [-1, 1]) {
      const eye = mesh(new THREE.SphereGeometry(0.058, 16, 12), dark, s * ex, ey, ez, false);
      eye.scale.set(0.85, 1.1, 0.6); body.add(eye);
      // 目の中の白い光
      body.add(mesh(new THREE.SphereGeometry(0.017, 8, 6), white, s * ex + 0.017, ey + 0.025, ez + 0.03, false));
      if (!opt.noCheeks) {
        // ほお
        const ch = mesh(new THREE.SphereGeometry(0.045, 12, 8), pink, s * (ex + 0.09), ey - 0.07, ez - 0.035, false);
        ch.scale.set(1, 0.6, 0.4); body.add(ch);
      }
    }
  }
  // 口：半分の輪を下向きの弧にする
  if (!opt.noMouth) {
    const mouth = mesh(new THREE.TorusGeometry(0.025, 0.008, 6, 12, Math.PI), dark, 0, ey - 0.06, ez + 0.02, false);
    mouth.rotation.z = Math.PI; body.add(mouth);
  }
  // 両足（前後に長いつぶれた球）
  for (const s of [-1, 1]) {
    const foot = mesh(new THREE.SphereGeometry(0.075, 12, 8), footMat, s * 0.12, 0.03, 0.06);
    foot.scale.set(1, 0.55, 1.3); g.add(foot);
  }
  g.userData.body = body;
  return { g, body, fur, dark, pink, white };
}

const builders = {
  // モフ：丸い耳と、丸いしっぽ
  mofu(c) {
    const B = base(c);
    // 丸い耳
    for (const s of [-1, 1]) {
      const ear = mesh(new THREE.SphereGeometry(0.085, 20, 16), B.fur, s * 0.22, 0.56, -0.02);
      ear.scale.set(1, 1, 0.45); ear.rotation.z = -s * 0.3;
      // 耳の中のピンク
      const inner = mesh(new THREE.SphereGeometry(0.055, 16, 12), B.pink, 0, 0, 0.04, false);
      inner.scale.set(1, 1, 0.4); ear.add(inner);
      B.body.add(ear);
    }
    // しっぽ
    B.body.add(mesh(new THREE.SphereGeometry(0.075, 14, 10), B.fur, 0, 0.2, -0.3));
    return B.g;
  },
  // ピョン（うさぎ）：長い耳・白いしっぽ・ピンクの鼻
  pyon(c) {
    const B = base(c, { belly: lighten(c, 0.6) });
    for (const s of [-1, 1]) {
      const ear = mesh(new THREE.CapsuleGeometry(0.06, 0.32, 6, 12), B.fur, s * 0.1, 0.78, -0.03);
      ear.rotation.z = -s * 0.18; ear.rotation.x = -0.15;
      const inner = mesh(new THREE.CapsuleGeometry(0.035, 0.24, 6, 10), B.pink, 0, 0, 0.035, false);
      ear.add(inner); B.body.add(ear);
    }
    // しっぽ
    B.body.add(mesh(new THREE.SphereGeometry(0.09, 14, 10), mat(lighten(c, 0.7)), 0, 0.18, -0.3));
    // 鼻
    B.body.add(mesh(new THREE.SphereGeometry(0.022, 10, 8), B.pink, 0, 0.32, 0.29, false));
    return B.g;
  },
  // ニャモ（ねこ）：三角の耳・ひげ・曲がったしっぽ
  nyamo(c) {
    const B = base(c, { belly: lighten(c, 0.55) });
    for (const s of [-1, 1]) {
      // 四角すいを 45 度回して、面が前を向く三角の耳に
      const ear = mesh(new THREE.ConeGeometry(0.09, 0.17, 4), B.fur, s * 0.16, 0.6, 0);
      ear.rotation.z = -s * 0.3; ear.rotation.y = Math.PI / 4; B.body.add(ear);
      const inner = mesh(new THREE.ConeGeometry(0.05, 0.1, 4), B.pink, s * 0.16, 0.59, 0.03, false);
      inner.rotation.z = -s * 0.3; inner.rotation.y = Math.PI / 4; B.body.add(inner);
      // ひげを片側2本ずつ、少し開いて付ける
      for (const k of [-1, 1]) {
        const w = mesh(new THREE.CylinderGeometry(0.004, 0.004, 0.16), B.dark, s * 0.2, 0.3 + k * 0.02, 0.24, false);
        w.rotation.z = Math.PI / 2 + k * 0.15 * s; B.body.add(w);
      }
    }
    // 先の細いしっぽ
    B.body.add(strand([[0, 0.15, -0.26], [0, 0.2, -0.45], [0.05, 0.45, -0.5], [0.12, 0.55, -0.4]], 0.045, B.fur));
    return B.g;
  },
  // ペンタ（ペンギン）：白いおなか・くちばし・羽
  penta(c) {
    const B = base(c, { belly: 0xffffff, sy: 1.0, feet: 0xf5a54a, noCheeks: false, noMouth: true });
    // くちばし（円すいを前へ倒す）
    const beak = mesh(new THREE.ConeGeometry(0.05, 0.12, 12), mat(0xf5a54a), 0, 0.3, 0.32);
    beak.rotation.x = Math.PI / 2; B.body.add(beak);
    for (const s of [-1, 1]) {
      // 体の横の平たい羽
      const fl = mesh(new THREE.SphereGeometry(0.1, 12, 8), B.fur, s * 0.3, 0.26, 0);
      fl.scale.set(0.3, 1, 0.6); fl.rotation.z = s * 0.4; B.body.add(fl);
    }
    return B.g;
  },
  // ピヨ（ひよこ）：くちばし・小さな羽・頭の3本の毛
  piyo(c) {
    const B = base(c, { feet: 0xf5a54a, noMouth: true });
    const beak = mesh(new THREE.ConeGeometry(0.045, 0.1, 12), mat(0xf59a3a), 0, 0.31, 0.31);
    beak.rotation.x = Math.PI / 2; B.body.add(beak);
    for (const s of [-1, 1]) {
      // 羽
      const w = mesh(new THREE.SphereGeometry(0.1, 12, 8), B.fur, s * 0.29, 0.28, -0.02);
      w.scale.set(0.35, 0.8, 1); w.rotation.z = s * 0.6; B.body.add(w);
    }
    // 頭の毛（左・中・右）
    for (let i = -1; i <= 1; i++) {
      B.body.add(strand([[i * 0.03, 0.56, 0], [i * 0.06, 0.68, 0.02], [i * 0.1, 0.74, 0.07]], 0.03, B.fur));
    }
    return B.g;
  },
  // ケロ（かえる）：頭の上に飛び出た目と、大きな口。目・口・ほおは自前で付ける
  kero(c) {
    const B = base(c, { belly: lighten(c, 0.6), sy: 0.8, noEyes: true, noMouth: true, feet: darken(c, 0.1) });
    for (const s of [-1, 1]) {
      // 目の土台（体と同じ色）→ 白目 → 黒目の順に前へ重ねる
      const bulb = mesh(new THREE.SphereGeometry(0.1, 16, 12), B.fur, s * 0.14, 0.5, 0.12); B.body.add(bulb);
      const eye = mesh(new THREE.SphereGeometry(0.075, 16, 12), new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.3 }), s * 0.14, 0.52, 0.17, false);
      B.body.add(eye);
      B.body.add(mesh(new THREE.SphereGeometry(0.04, 12, 8), B.dark, s * 0.14, 0.53, 0.235, false));
      const ch = mesh(new THREE.SphereGeometry(0.04, 12, 8), B.pink, s * 0.2, 0.3, 0.22, false); ch.scale.set(1, 0.6, 0.4); B.body.add(ch);
    }
    // 横に広い口
    const mouth = mesh(new THREE.TorusGeometry(0.12, 0.01, 6, 24, Math.PI), B.dark, 0, 0.33, 0.24, false);
    mouth.rotation.z = Math.PI; mouth.rotation.x = -0.3; B.body.add(mouth);
    return B.g;
  },
  // クマポン：丸い耳・明るい色の鼻先
  kuma(c) {
    const B = base(c, { noMouth: true });
    for (const s of [-1, 1]) {
      const ear = mesh(new THREE.SphereGeometry(0.09, 16, 12), B.fur, s * 0.2, 0.58, -0.02);
      ear.scale.set(1, 1, 0.6); B.body.add(ear);
      // 耳の中
      const inner = mesh(new THREE.SphereGeometry(0.05, 12, 8), mat(lighten(c, 0.45)), s * 0.2, 0.58, 0.02, false);
      inner.scale.set(1, 1, 0.5); B.body.add(inner);
    }
    // 鼻先と黒い鼻
    const snout = mesh(new THREE.SphereGeometry(0.09, 16, 12), mat(lighten(c, 0.5)), 0, 0.28, 0.25, false);
    snout.scale.set(1.1, 0.8, 0.7); B.body.add(snout);
    B.body.add(mesh(new THREE.SphereGeometry(0.03, 10, 8), B.dark, 0, 0.31, 0.31, false));
    return B.g;
  },
  // モチ：低く平たい体に、葉っぱを1枚のせる
  mochi(c) {
    const B = base(c, { sy: 0.72, sx: 1.1, sz: 1.1, eyeY: 0.28, eyeZ: 0.285, rough: 0.6, feet: lighten(c, 0.2) });
    const leaf = mesh(new THREE.SphereGeometry(0.12, 16, 10), mat(0x5fae4a, 0.6), 0.04, 0.47, -0.02);
    leaf.scale.set(1, 0.2, 0.55); leaf.rotation.y = 0.6; leaf.rotation.z = 0.3; B.body.add(leaf);
    // 葉の茎
    B.body.add(mesh(new THREE.CylinderGeometry(0.01, 0.01, 0.06), mat(0x3d7a32), -0.04, 0.47, -0.02));
    return B.g;
  },
  // タヌポ：目の周りの黒い模様・黒い耳
  tanu(c) {
    const B = base(c, { belly: lighten(c, 0.6) });
    const mask = mat(darken(c, 0.55));
    for (const s of [-1, 1]) {
      // 目の周りの模様（目より後ろに置く）
      const m = mesh(new THREE.SphereGeometry(0.075, 16, 12), mask, s * 0.1, 0.36, 0.235, false);
      m.scale.set(1.2, 0.9, 0.5); B.body.add(m);
      const ear = mesh(new THREE.SphereGeometry(0.075, 16, 12), mask, s * 0.19, 0.57, -0.02);
      ear.scale.set(1, 1, 0.5); B.body.add(ear);
    }
    B.body.add(mesh(new THREE.SphereGeometry(0.03, 10, 8), B.dark, 0, 0.31, 0.3, false));
    // しま模様のしっぽ
    for (let i = 0; i < 4; i++) {
      const t = mesh(new THREE.SphereGeometry(0.1 - i * 0.008, 14, 10), i % 2 ? mask : B.fur, 0, 0.15 + i * 0.07, -0.3 - i * 0.06);
      B.body.add(t);
    }
    return B.g;
  },
  // ドラコ：角・コウモリの羽・背中のとげ・太いしっぽ
  dora(c) {
    const B = base(c, { belly: 0xfff0c8 });
    const hornMat = mat(0xfff0c8, 0.5);
    for (const s of [-1, 1]) {
      const h = mesh(new THREE.ConeGeometry(0.035, 0.16, 10), hornMat, s * 0.12, 0.62, -0.04);
      h.rotation.z = -s * 0.3; h.rotation.x = -0.3; B.body.add(h);
      // 翼
      // 羽の形（折れ線で囲んだ平たい板）
      const shape = new THREE.Shape();
      shape.moveTo(0, 0); shape.lineTo(0.22, 0.12); shape.lineTo(0.2, -0.02); shape.lineTo(0.14, 0.02); shape.lineTo(0.1, -0.06); shape.lineTo(0, 0);
      const w = mesh(new THREE.ShapeGeometry(shape), mat(darken(c, 0.2), 0.6, { side: THREE.DoubleSide }), s * 0.18, 0.38, -0.2);
      // 左右を裏返し、後ろへ少し開く
      w.scale.x = s; w.rotation.y = s * 0.7; B.body.add(w);
    }
    // 背中のとげを頭から順に4本、下へ行くほど後ろへ倒す
    for (let i = 0; i < 4; i++) {
      const sp = mesh(new THREE.ConeGeometry(0.035, 0.08, 6), mat(darken(c, 0.25)), 0, 0.55 - i * 0.12, -0.18 - i * 0.05);
      sp.rotation.x = -0.6 - i * 0.3; B.body.add(sp);
    }
    B.body.add(strand([[0, 0.12, -0.25], [0, 0.08, -0.45], [0.06, 0.12, -0.6]], 0.08, B.fur));
    return B.g;
  },
  // ハリコ（はりねずみ）：背中をおおう色つきの殻と、らせんに並べた 26 本の針
  hari(c) {
    const B = base(lighten(c, 0.55), { noMouth: true });
    const spikeMat = mat(c, 0.7);
    // 殻：球の上側だけを使い、後ろへ倒して顔を空ける
    const cap = mesh(new THREE.SphereGeometry(0.31, 24, 16, 0, Math.PI * 2, 0, Math.PI * 0.6), spikeMat, 0, 0.3, -0.04);
    cap.rotation.x = -0.9; B.body.add(cap);
    for (let i = 0; i < 26; i++) {
      // 横の回り（3.1 周）と、上からの開き
      const th = (i / 26) * Math.PI * 2 * 3.1;
      const ph = 0.25 + (i / 26) * 1.2;
      // 針の向き。z を必ず後ろ向きにして、顔の側には生やさない
      const dir = new THREE.Vector3(Math.sin(ph) * Math.cos(th) * 0.9, Math.cos(ph) * 0.6 + 0.3, -Math.abs(Math.sin(ph) * Math.sin(th)) - 0.3).normalize();
      const sp = mesh(new THREE.ConeGeometry(0.04, 0.16, 6), spikeMat, dir.x * 0.3, 0.3 + dir.y * 0.3, dir.z * 0.3);
      // 上を向いた円すいを、針の向きへ回す
      sp.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir);
      B.body.add(sp);
    }
    // 鼻
    B.body.add(mesh(new THREE.SphereGeometry(0.035, 10, 8), B.dark, 0, 0.3, 0.3, false));
    return B.g;
  },
};

// 種族と色の番号から生き物のモデルを作る。部品は材質ごとにまとめて描画を軽くし、体（弾む）と足は別々にまとめる
export function buildCreature(speciesIdx, colorIdx) {
  // 番号が範囲の外なら最初の生き物にする
  const sp = SPECIES[speciesIdx] || SPECIES[0];
  const g = builders[sp.id](sp.colors[colorIdx % 5]);
  // 部品を材質ごとにまとめて描画を軽く（体は弾むので足とは別にまとめる）
  const body = g.userData.body;
  mergeByMaterial(body, null, { byColor: true });
  mergeByMaterial(g, body, { byColor: true });
  g.scale.setScalar(1.15);
  return g;
}
