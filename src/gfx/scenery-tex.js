// 景色のテクスチャ（キャンバスで描く）：地面・葉・木の皮。色や数は data/scenery.js。景色の部品が共に使う乱数も持つ
import * as THREE from '../../vendor/three.module.min.js';
import { BARK, GROUND_TEX, LEAVES } from '../data/scenery.js';

export const rand = (a, b) => a + Math.random() * (b - a); // a〜b の乱数（景色は毎回ちがってよいので、試合用の乱数とは別）

// 地面：土と草の色を重ねた絵を、くり返して敷く
export function groundTexture(renderer) {
  const { size: S, base, spots, strokes, pebbles } = GROUND_TEX;
  const c = document.createElement('canvas'); c.width = c.height = S;
  const g = c.getContext('2d');
  g.fillStyle = base; g.fillRect(0, 0, S, S);
  // 土と草のむら
  for (let i = 0; i < spots.count; i++) {
    const x = Math.random() * S, y = Math.random() * S, r = rand(...spots.r);
    const grd = g.createRadialGradient(x, y, 0, x, y, r);
    const col = Math.random() < spots.soilRate ? spots.soil : spots.grass[Math.random() < 0.5 ? 0 : 1];
    grd.addColorStop(0, `rgba(${col},${spots.alpha})`); grd.addColorStop(1, `rgba(${col},0)`);
    g.fillStyle = grd; g.fillRect(x - r, y - r, r * 2, r * 2);
  }
  // 細かい草の筋
  for (let i = 0; i < strokes.count; i++) {
    const x = Math.random() * S, y = Math.random() * S, l = rand(...strokes.len), a = rand(-0.5, 0.5) - Math.PI / 2;
    const v = Math.random(), { rgb, alpha } = strokes.kinds.find((k) => v < k.upTo);
    g.strokeStyle = `rgba(${rgb},${rand(...alpha)})`;
    g.lineWidth = rand(...strokes.width);
    g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l); g.stroke();
  }
  // 小石
  for (let i = 0; i < pebbles.count; i++) {
    g.fillStyle = `rgba(${pebbles.rgb.map((c) => rand(...c) | 0).join()},${pebbles.alpha})`;
    g.beginPath(); g.arc(Math.random() * S, Math.random() * S, rand(...pebbles.r), 0, Math.PI * 2); g.fill();
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  // くり返して敷けるように
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = renderer.capabilities.getMaxAnisotropy();
  return t;
}

// 葉のかたまりの絵（kind: broad 広葉樹・birch 白樺・needle 針葉樹）
export function leafTexture(kind) {
  const S = 256;
  const c = document.createElement('canvas'); c.width = c.height = S;
  const g = c.getContext('2d');
  const look = LEAVES[kind];
  if (kind === 'needle') {
    // 針葉樹の小枝
    for (let b = 0; b < 9; b++) {
      // 枝の向き・長さ・根元
      const a = rand(0, Math.PI * 2), L = rand(80, 120);
      const x0 = 128 - Math.cos(a) * L * 0.5 + rand(-30, 30), y0 = 128 - Math.sin(a) * L * 0.5 + rand(-30, 30);
      g.strokeStyle = look.stem; g.lineWidth = 2;
      g.beginPath(); g.moveTo(x0, y0); g.lineTo(x0 + Math.cos(a) * L, y0 + Math.sin(a) * L); g.stroke();
      // 枝の左右に細い葉をたくさん
      for (let i = 0; i < 110; i++) {
        const t = Math.random(), px = x0 + Math.cos(a) * L * t, py = y0 + Math.sin(a) * L * t;
        const na = a + (Math.random() < 0.5 ? 1 : -1) * rand(0.4, 1.0);
        const l = rand(14, 26);
        g.strokeStyle = `hsl(${rand(...look.hue)},${rand(...look.sat)}%,${rand(...look.light)}%)`; g.lineWidth = rand(2.4, 3.6); g.lineCap = 'round';
        g.beginPath(); g.moveTo(px, py); g.lineTo(px + Math.cos(na) * l, py + Math.sin(na) * l); g.stroke();
      }
    }
  } else {
    // 広葉樹の葉の房
    const { hue, scale } = look;
    for (let i = 0; i < 46; i++) {
      // √ を取ると、円の中に偏りなく散らばる
      const r = Math.sqrt(Math.random()) * 100;
      const th = Math.random() * Math.PI * 2;
      const x = 128 + Math.cos(th) * r, y = 128 + Math.sin(th) * r;
      const a = rand(0, Math.PI * 2), w = rand(9, 15) * scale, h = w * rand(1.7, 2.2);
      g.save(); g.translate(x, y); g.rotate(a);
      // 1枚の葉：左右で明るさを変えて立体に見せる
      const light = rand(22, 46);
      const grd = g.createLinearGradient(-w, 0, w, 0);
      grd.addColorStop(0, `hsl(${rand(...hue)},${rand(40, 60)}%,${light - 8}%)`);
      grd.addColorStop(1, `hsl(${rand(...hue)},${rand(45, 65)}%,${light + 6}%)`);
      g.fillStyle = grd;
      // 先のとがった葉の形
      g.beginPath(); g.moveTo(0, -h); g.quadraticCurveTo(w, 0, 0, h); g.quadraticCurveTo(-w, 0, 0, -h); g.fill();
      // 葉の筋
      g.strokeStyle = 'rgba(30,50,20,.5)'; g.lineWidth = 1;
      g.beginPath(); g.moveTo(0, -h * 0.9); g.lineTo(0, h); g.stroke();
      g.restore();
    }
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

// 木の皮（白樺は白地に黒い横すじ、ほかは茶色に縦すじ）
// kind：birch 白樺・pine 針葉樹・broad 広葉樹。縦にくり返して幹に巻く
export function barkTexture(kind) {
  const W = 128, H = 256;
  const c = document.createElement('canvas'); c.width = W; c.height = H;
  const g = c.getContext('2d');
  g.fillStyle = BARK[kind]; g.fillRect(0, 0, W, H);
  if (kind === 'birch') {
    // 黒い横すじ
    for (let i = 0; i < 70; i++) {
      g.fillStyle = `rgba(30,28,25,${rand(0.5, 0.9)})`;
      g.fillRect(rand(0, W), rand(0, H), rand(6, 30), rand(1.5, 4));
    }
  } else {
    // 暗い溝と明るいすじを、半分ずつ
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
