// 景色のテクスチャ（キャンバスで描く）：地面・葉・木の皮。景色の部品が共に使う乱数と地面の高さも持つ
import * as THREE from '../../vendor/three.module.min.js';

export const rand = (a, b) => a + Math.random() * (b - a); // a〜b の乱数（景色は毎回ちがってよいので、試合用の乱数とは別）
export const GROUND_Y = -1.2; // 地面の高さ

// 地面：土と草の色を重ねた 1024 の絵を、くり返して敷く
export function groundTexture(renderer) {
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
  if (kind === 'needle') {
    // 針葉樹の小枝
    for (let b = 0; b < 9; b++) {
      // 枝の向き・長さ・根元
      const a = rand(0, Math.PI * 2), L = rand(80, 120);
      const x0 = 128 - Math.cos(a) * L * 0.5 + rand(-30, 30), y0 = 128 - Math.sin(a) * L * 0.5 + rand(-30, 30);
      g.strokeStyle = '#3d2a18'; g.lineWidth = 2;
      g.beginPath(); g.moveTo(x0, y0); g.lineTo(x0 + Math.cos(a) * L, y0 + Math.sin(a) * L); g.stroke();
      // 枝の左右に細い葉をたくさん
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
    // 白樺は黄緑寄りの色
    const hue = kind === 'birch' ? [70, 95] : [85, 125];
    for (let i = 0; i < 46; i++) {
      // √ を取ると、円の中に偏りなく散らばる
      const r = Math.sqrt(Math.random()) * 100;
      const th = Math.random() * Math.PI * 2;
      const x = 128 + Math.cos(th) * r, y = 128 + Math.sin(th) * r;
      const a = rand(0, Math.PI * 2), w = rand(9, 15) * (kind === 'birch' ? 0.8 : 1), h = w * rand(1.7, 2.2);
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
export function barkTexture(kind) {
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
