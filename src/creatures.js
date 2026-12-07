// 生き物のモデル（すべてオリジナルデザイン）。11種類 × 5色。
import * as THREE from '../vendor/three.module.min.js';

export const SPECIES = [
  { id: 'mofu', roll: 1.0, walk: 1.0, jump: 1.0, name: 'モフ', colors: [0xfff4dc, 0xffd3e2, 0xd4f5e4, 0xd6e8ff, 0xe6dcff], colorNames: ['クリーム', 'さくら', 'ミント', 'そら', 'ラベンダー'] },
  { id: 'pyon', roll: 1.15, walk: 0.75, jump: 0.8, name: 'ピョン', colors: [0xffffff, 0xc89a72, 0xa9adb8, 0xffc2d6, 0x55505e], colorNames: ['しろ', 'ちゃいろ', 'はいいろ', 'ピンク', 'くろ'] },
  { id: 'nyamo', roll: 0.9, walk: 0.85, jump: 0.9, name: 'ニャモ', colors: [0xf3a65a, 0x9aa0aa, 0x45414c, 0xf7f3ee, 0xe8d2a8], colorNames: ['みかん', 'グレー', 'くろ', 'しろ', 'ベージュ'] },
  { id: 'penta', roll: 0.8, walk: 1.3, jump: 1.2, name: 'ペンタ', colors: [0x2d3e63, 0x2f2f36, 0x5aa7e0, 0xe58fb0, 0x3f9e7d], colorNames: ['こん', 'くろ', 'みずいろ', 'ピンク', 'みどり'] },
  { id: 'piyo', roll: 1.1, walk: 0.8, jump: 1.0, name: 'ピヨ', colors: [0xffe14d, 0xfafafa, 0xffb04d, 0xb6e36a, 0x9fd2ff], colorNames: ['きいろ', 'しろ', 'オレンジ', 'わかば', 'みずいろ'] },
  { id: 'kero', roll: 1.0, walk: 0.95, jump: 0.65, name: 'ケロ', colors: [0x6cc94f, 0xb5e04a, 0x4fa3d9, 0xe2584f, 0xf2cf3a], colorNames: ['みどり', 'きみどり', 'あお', 'あか', 'きいろ'] },
  { id: 'kuma', roll: 0.75, walk: 1.2, jump: 1.2, name: 'クマポン', colors: [0x9a6a45, 0xd9a35c, 0xf2efe8, 0x3e383c, 0xe9a0b4], colorNames: ['ちゃいろ', 'はちみつ', 'しろ', 'くろ', 'ピンク'] },
  { id: 'mochi', roll: 1.25, walk: 1.0, jump: 0.9, name: 'モチ', colors: [0xfafaf5, 0xffc8d8, 0xa8c98a, 0xe8cf8a, 0x6a5a5e], colorNames: ['しろ', 'さくら', 'よもぎ', 'きなこ', 'くろごま'] },
  { id: 'tanu', roll: 0.95, walk: 0.95, jump: 1.0, name: 'タヌポ', colors: [0xa07a52, 0x8a8a8a, 0xd98a43, 0xeee6d6, 0x5a4636], colorNames: ['ちゃいろ', 'グレー', 'きつね', 'しろ', 'こげちゃ'] },
  { id: 'dora', roll: 0.85, walk: 1.1, jump: 0.8, name: 'ドラコ', colors: [0x5fbf72, 0xe45a4a, 0x4f8fe0, 0x9a6ad6, 0xe0b43a], colorNames: ['みどり', 'あか', 'あお', 'むらさき', 'きん'] },
  { id: 'hari', roll: 0.7, walk: 1.3, jump: 1.15, name: 'ハリコ', colors: [0x9b7656, 0x7d7f88, 0xd8bf95, 0xd98fa8, 0x5f7fb0], colorNames: ['ちゃいろ', 'グレー', 'クリーム', 'ピンク', 'あお'] },
];

const mat = (color, rough = 0.8, extra = {}) => new THREE.MeshStandardMaterial({ color, roughness: rough, ...extra });
const lighten = (c, k) => new THREE.Color(c).lerp(new THREE.Color(0xffffff), k);
const darken = (c, k) => new THREE.Color(c).lerp(new THREE.Color(0x000000), k);

function mesh(geo, m, x = 0, y = 0, z = 0, shadow = true) {
  const o = new THREE.Mesh(geo, m);
  o.position.set(x, y, z);
  o.castShadow = shadow;
  return o;
}

// 根元が太く先が細い、曲がった毛束
const _v = new THREE.Vector3();
function strand(points, r, m) {
  const curve = new THREE.CatmullRomCurve3(points.map((p) => new THREE.Vector3(...p)));
  const seg = 12, rad = 6;
  const geo = new THREE.TubeGeometry(curve, seg, r, rad, false);
  const pos = geo.attributes.position;
  for (let i = 0; i <= seg; i++) {
    const P = curve.getPointAt(i / seg);
    const k = 1 - (i / seg) * 0.88;
    for (let j = 0; j <= rad; j++) {
      const idx = i * (rad + 1) + j;
      _v.fromBufferAttribute(pos, idx).sub(P).multiplyScalar(k).add(P);
      pos.setXYZ(idx, _v.x, _v.y, _v.z);
    }
  }
  geo.computeVertexNormals();
  const o = new THREE.Mesh(geo, m);
  o.castShadow = true;
  return o;
}

// 共通の体（丸い胴体・目・ほっぺ・口・足）
function base(color, opt = {}) {
  const g = new THREE.Group();
  const body = new THREE.Group();
  g.add(body);
  const fur = mat(color, opt.rough ?? 0.85);
  const dark = mat(0x22202a, 0.3);
  const white = new THREE.MeshBasicMaterial({ color: 0xffffff });
  const pink = mat(0xff9fb8, 0.8);
  const footMat = mat(opt.feet ?? darken(color, 0.15), 0.7);

  const torso = mesh(new THREE.SphereGeometry(0.3, 32, 24), fur, 0, 0.3, 0);
  torso.scale.set(opt.sx ?? 1, opt.sy ?? 0.92, opt.sz ?? 1);
  torso.position.y = 0.3 * (opt.sy ?? 0.92) + 0.03;
  body.add(torso);
  if (opt.belly) {
    const b = mesh(new THREE.SphereGeometry(0.22, 24, 16), mat(opt.belly, 0.85), 0, 0.26, 0.12);
    b.scale.set(1, 1, 0.75); body.add(b);
  }
  const ey = opt.eyeY ?? 0.37, ez = opt.eyeZ ?? 0.265, ex = opt.eyeX ?? 0.1;
  if (!opt.noEyes) {
    for (const s of [-1, 1]) {
      const eye = mesh(new THREE.SphereGeometry(0.058, 16, 12), dark, s * ex, ey, ez, false);
      eye.scale.set(0.85, 1.1, 0.6); body.add(eye);
      body.add(mesh(new THREE.SphereGeometry(0.017, 8, 6), white, s * ex + 0.017, ey + 0.025, ez + 0.03, false));
      if (!opt.noCheeks) {
        const ch = mesh(new THREE.SphereGeometry(0.045, 12, 8), pink, s * (ex + 0.09), ey - 0.07, ez - 0.035, false);
        ch.scale.set(1, 0.6, 0.4); body.add(ch);
      }
    }
  }
  if (!opt.noMouth) {
    const mouth = mesh(new THREE.TorusGeometry(0.025, 0.008, 6, 12, Math.PI), dark, 0, ey - 0.06, ez + 0.02, false);
    mouth.rotation.z = Math.PI; body.add(mouth);
  }
  for (const s of [-1, 1]) {
    const foot = mesh(new THREE.SphereGeometry(0.075, 12, 8), footMat, s * 0.12, 0.03, 0.06);
    foot.scale.set(1, 0.55, 1.3); g.add(foot);
  }
  g.userData.body = body;
  return { g, body, fur, dark, pink, white };
}

const builders = {
  mofu(c) {
    const B = base(c);
    const hairMat = mat(darken(c, 0.06), 0.9);
    // 後ろ髪：頭に沿ってふわっと流れる毛束（2層）
    const cy = 0.31;
    for (const [layer, count, R, th1, rr] of [[0, 15, 0.325, 2.15, 0.07], [1, 11, 0.36, 1.75, 0.06]]) {
      for (let i = 0; i < count; i++) {
        const phi = (i / (count - 1) - 0.5) * 2.6 + (layer ? 0.12 : 0);
        const len = th1 + Math.sin(i * 2.7 + layer) * 0.12;
        const pts = [0.12, len * 0.38, len * 0.72, len].map((th, k) => {
          const r = R + k * 0.012 + (k === 3 ? 0.03 : 0);
          return [r * Math.sin(th) * Math.sin(phi), cy + r * Math.cos(th), -r * Math.sin(th) * Math.cos(phi)];
        });
        B.body.add(strand(pts, rr, hairMat));
      }
    }
    // 前髪
    for (let i = 0; i < 5; i++) {
      const sx = (i / 4 - 0.5) * 0.3;
      B.body.add(strand([[sx * 0.5, 0.6, -0.02], [sx * 0.9, 0.62, 0.14], [sx * 1.1, 0.53, 0.25]], 0.04, hairMat));
    }
    // 頭頂のアホ毛
    B.body.add(strand([[0, 0.58, 0], [0.03, 0.72, 0.02], [0.1, 0.76, 0.08]], 0.025, hairMat));
    // 丸い耳
    for (const s of [-1, 1]) {
      const ear = mesh(new THREE.SphereGeometry(0.085, 20, 16), B.fur, s * 0.22, 0.56, -0.02);
      ear.scale.set(1, 1, 0.45); ear.rotation.z = -s * 0.3;
      const inner = mesh(new THREE.SphereGeometry(0.055, 16, 12), B.pink, 0, 0, 0.04, false);
      inner.scale.set(1, 1, 0.4); ear.add(inner);
      B.body.add(ear);
    }
    return B.g;
  },
  pyon(c) {
    const B = base(c, { belly: lighten(c, 0.6) });
    for (const s of [-1, 1]) {
      const ear = mesh(new THREE.CapsuleGeometry(0.06, 0.32, 6, 12), B.fur, s * 0.1, 0.78, -0.03);
      ear.rotation.z = -s * 0.18; ear.rotation.x = -0.15;
      const inner = mesh(new THREE.CapsuleGeometry(0.035, 0.24, 6, 10), B.pink, 0, 0, 0.035, false);
      ear.add(inner); B.body.add(ear);
    }
    B.body.add(mesh(new THREE.SphereGeometry(0.09, 14, 10), mat(lighten(c, 0.7)), 0, 0.18, -0.3));
    B.body.add(mesh(new THREE.SphereGeometry(0.022, 10, 8), B.pink, 0, 0.32, 0.29, false));
    return B.g;
  },
  nyamo(c) {
    const B = base(c, { belly: lighten(c, 0.55) });
    for (const s of [-1, 1]) {
      const ear = mesh(new THREE.ConeGeometry(0.09, 0.17, 4), B.fur, s * 0.16, 0.6, 0);
      ear.rotation.z = -s * 0.3; ear.rotation.y = Math.PI / 4; B.body.add(ear);
      const inner = mesh(new THREE.ConeGeometry(0.05, 0.1, 4), B.pink, s * 0.16, 0.59, 0.03, false);
      inner.rotation.z = -s * 0.3; inner.rotation.y = Math.PI / 4; B.body.add(inner);
      for (const k of [-1, 1]) {
        const w = mesh(new THREE.CylinderGeometry(0.004, 0.004, 0.16), B.dark, s * 0.2, 0.3 + k * 0.02, 0.24, false);
        w.rotation.z = Math.PI / 2 + k * 0.15 * s; B.body.add(w);
      }
    }
    B.body.add(strand([[0, 0.15, -0.26], [0, 0.2, -0.45], [0.05, 0.45, -0.5], [0.12, 0.55, -0.4]], 0.045, B.fur));
    return B.g;
  },
  penta(c) {
    const B = base(c, { belly: 0xffffff, sy: 1.0, feet: 0xf5a54a, noCheeks: false, noMouth: true });
    const beak = mesh(new THREE.ConeGeometry(0.05, 0.12, 12), mat(0xf5a54a), 0, 0.3, 0.32);
    beak.rotation.x = Math.PI / 2; B.body.add(beak);
    for (const s of [-1, 1]) {
      const fl = mesh(new THREE.SphereGeometry(0.1, 12, 8), B.fur, s * 0.3, 0.26, 0);
      fl.scale.set(0.3, 1, 0.6); fl.rotation.z = s * 0.4; B.body.add(fl);
    }
    return B.g;
  },
  piyo(c) {
    const B = base(c, { feet: 0xf5a54a, noMouth: true });
    const beak = mesh(new THREE.ConeGeometry(0.045, 0.1, 12), mat(0xf59a3a), 0, 0.31, 0.31);
    beak.rotation.x = Math.PI / 2; B.body.add(beak);
    for (const s of [-1, 1]) {
      const w = mesh(new THREE.SphereGeometry(0.1, 12, 8), B.fur, s * 0.29, 0.28, -0.02);
      w.scale.set(0.35, 0.8, 1); w.rotation.z = s * 0.6; B.body.add(w);
    }
    for (let i = -1; i <= 1; i++) {
      B.body.add(strand([[i * 0.03, 0.56, 0], [i * 0.06, 0.68, 0.02], [i * 0.1, 0.74, 0.07]], 0.03, B.fur));
    }
    return B.g;
  },
  kero(c) {
    const B = base(c, { belly: lighten(c, 0.6), sy: 0.8, noEyes: true, noMouth: true, feet: darken(c, 0.1) });
    for (const s of [-1, 1]) {
      const bulb = mesh(new THREE.SphereGeometry(0.1, 16, 12), B.fur, s * 0.14, 0.5, 0.12); B.body.add(bulb);
      const eye = mesh(new THREE.SphereGeometry(0.075, 16, 12), new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.3 }), s * 0.14, 0.52, 0.17, false);
      B.body.add(eye);
      B.body.add(mesh(new THREE.SphereGeometry(0.04, 12, 8), B.dark, s * 0.14, 0.53, 0.235, false));
      const ch = mesh(new THREE.SphereGeometry(0.04, 12, 8), B.pink, s * 0.2, 0.3, 0.22, false); ch.scale.set(1, 0.6, 0.4); B.body.add(ch);
    }
    const mouth = mesh(new THREE.TorusGeometry(0.12, 0.01, 6, 24, Math.PI), B.dark, 0, 0.33, 0.24, false);
    mouth.rotation.z = Math.PI; mouth.rotation.x = -0.3; B.body.add(mouth);
    return B.g;
  },
  kuma(c) {
    const B = base(c, { noMouth: true });
    for (const s of [-1, 1]) {
      const ear = mesh(new THREE.SphereGeometry(0.09, 16, 12), B.fur, s * 0.2, 0.58, -0.02);
      ear.scale.set(1, 1, 0.6); B.body.add(ear);
      const inner = mesh(new THREE.SphereGeometry(0.05, 12, 8), mat(lighten(c, 0.45)), s * 0.2, 0.58, 0.02, false);
      inner.scale.set(1, 1, 0.5); B.body.add(inner);
    }
    const snout = mesh(new THREE.SphereGeometry(0.09, 16, 12), mat(lighten(c, 0.5)), 0, 0.28, 0.25, false);
    snout.scale.set(1.1, 0.8, 0.7); B.body.add(snout);
    B.body.add(mesh(new THREE.SphereGeometry(0.03, 10, 8), B.dark, 0, 0.31, 0.31, false));
    return B.g;
  },
  mochi(c) {
    const B = base(c, { sy: 0.72, sx: 1.1, sz: 1.1, eyeY: 0.28, eyeZ: 0.285, rough: 0.6, feet: lighten(c, 0.2) });
    const leaf = mesh(new THREE.SphereGeometry(0.12, 16, 10), mat(0x5fae4a, 0.6), 0.04, 0.47, -0.02);
    leaf.scale.set(1, 0.2, 0.55); leaf.rotation.y = 0.6; leaf.rotation.z = 0.3; B.body.add(leaf);
    B.body.add(mesh(new THREE.CylinderGeometry(0.01, 0.01, 0.06), mat(0x3d7a32), -0.04, 0.47, -0.02));
    return B.g;
  },
  tanu(c) {
    const B = base(c, { belly: lighten(c, 0.6) });
    const mask = mat(darken(c, 0.55));
    for (const s of [-1, 1]) {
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
  dora(c) {
    const B = base(c, { belly: 0xfff0c8 });
    const hornMat = mat(0xfff0c8, 0.5);
    for (const s of [-1, 1]) {
      const h = mesh(new THREE.ConeGeometry(0.035, 0.16, 10), hornMat, s * 0.12, 0.62, -0.04);
      h.rotation.z = -s * 0.3; h.rotation.x = -0.3; B.body.add(h);
      // 翼
      const shape = new THREE.Shape();
      shape.moveTo(0, 0); shape.lineTo(0.22, 0.12); shape.lineTo(0.2, -0.02); shape.lineTo(0.14, 0.02); shape.lineTo(0.1, -0.06); shape.lineTo(0, 0);
      const w = mesh(new THREE.ShapeGeometry(shape), mat(darken(c, 0.2), 0.6, { side: THREE.DoubleSide }), s * 0.18, 0.38, -0.2);
      w.scale.x = s; w.rotation.y = s * 0.7; B.body.add(w);
    }
    for (let i = 0; i < 4; i++) {
      const sp = mesh(new THREE.ConeGeometry(0.035, 0.08, 6), mat(darken(c, 0.25)), 0, 0.55 - i * 0.12, -0.18 - i * 0.05);
      sp.rotation.x = -0.6 - i * 0.3; B.body.add(sp);
    }
    B.body.add(strand([[0, 0.12, -0.25], [0, 0.08, -0.45], [0.06, 0.12, -0.6]], 0.08, B.fur));
    return B.g;
  },
  hari(c) {
    const B = base(lighten(c, 0.55), { noMouth: true });
    const spikeMat = mat(c, 0.7);
    const cap = mesh(new THREE.SphereGeometry(0.31, 24, 16, 0, Math.PI * 2, 0, Math.PI * 0.6), spikeMat, 0, 0.3, -0.04);
    cap.rotation.x = -0.9; B.body.add(cap);
    for (let i = 0; i < 26; i++) {
      const th = (i / 26) * Math.PI * 2 * 3.1;
      const ph = 0.25 + (i / 26) * 1.2;
      const dir = new THREE.Vector3(Math.sin(ph) * Math.cos(th) * 0.9, Math.cos(ph) * 0.6 + 0.3, -Math.abs(Math.sin(ph) * Math.sin(th)) - 0.3).normalize();
      const sp = mesh(new THREE.ConeGeometry(0.04, 0.16, 6), spikeMat, dir.x * 0.3, 0.3 + dir.y * 0.3, dir.z * 0.3);
      sp.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir);
      B.body.add(sp);
    }
    B.body.add(mesh(new THREE.SphereGeometry(0.035, 10, 8), B.dark, 0, 0.3, 0.3, false));
    return B.g;
  },
};

export function buildCreature(speciesIdx, colorIdx) {
  const sp = SPECIES[speciesIdx] || SPECIES[0];
  const g = builders[sp.id](sp.colors[colorIdx % 5]);
  g.scale.setScalar(1.15);
  return g;
}
