// 景色のテクスチャ（キャンバスで描く）：地面・葉・木の皮。色や数は data/scenery.js。景色の部品が共に使う乱数も持つ
import { BARK, BARK_MARKS, GROUND_TEX, LEAF_TUFT, LEAVES, NEEDLE } from '../data/scenery.js';
import { canvasTexture } from './canvas-texture.js';

export const rand = (a, b) => a + Math.random() * (b - a); // a〜b の乱数（景色は毎回ちがってよいので、試合用の乱数とは別）

// 地面：土と草の色を重ねた絵を、くり返して敷く
export function groundTexture(renderer) {
  const { size, base, spots, strokes, pebbles } = GROUND_TEX;
  const t = canvasTexture(size, size, (g) => {
    g.fillStyle = base; g.fillRect(0, 0, size, size);
    drawSpots(g, size, spots); drawStrokes(g, size, strokes); drawPebbles(g, size, pebbles);
  }, true);
  t.anisotropy = renderer.capabilities.getMaxAnisotropy(); // 斜めから見てもぼやけにくく
  return t;
}
// 土と草のむら：中心から外へ薄くなる丸を散らす。S：絵の大きさ（下の2つも同じ）
function drawSpots(g, S, { count, r: size, alpha, soil, soilRate, grass }) {
  for (let i = 0; i < count; i++) {
    const x = Math.random() * S, y = Math.random() * S, r = rand(...size), grd = g.createRadialGradient(x, y, 0, x, y, r);
    const col = Math.random() < soilRate ? soil : grass[Math.random() < 0.5 ? 0 : 1];
    grd.addColorStop(0, `rgba(${col},${alpha})`); grd.addColorStop(1, `rgba(${col},0)`);
    g.fillStyle = grd; g.fillRect(x - r, y - r, r * 2, r * 2);
  }
}
// 細かい草の筋：ほぼ上向きの短い線
function drawStrokes(g, S, { count, len, width, kinds }) {
  for (let i = 0; i < count; i++) {
    const x = Math.random() * S, y = Math.random() * S, l = rand(...len), a = rand(-0.5, 0.5) - Math.PI / 2;
    const v = Math.random(), { rgb, alpha } = kinds.find((k) => v < k.upTo); // 割合に合わせて色を選ぶ
    g.strokeStyle = `rgba(${rgb},${rand(...alpha)})`; g.lineWidth = rand(...width);
    line(g, x, y, a, l);
  }
}
// 小石：小さな丸
function drawPebbles(g, S, { count, rgb, alpha, r }) {
  for (let i = 0; i < count; i++) {
    g.fillStyle = `rgba(${rgb.map((c) => rand(...c) | 0).join()},${alpha})`;
    g.beginPath(); g.arc(Math.random() * S, Math.random() * S, rand(...r), 0, Math.PI * 2); g.fill();
  }
}
// (x, y) から角度 a の向きに、長さ l の線を引く
function line(g, x, y, a, l) { g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l); g.stroke(); }

const LEAF_SIZE = 256, MID = LEAF_SIZE / 2; // 葉の絵の大きさと、その真ん中
// 葉のかたまりの絵（kind: broad 広葉樹・birch 白樺・needle 針葉樹）
export const leafTexture = (kind) => canvasTexture(LEAF_SIZE, LEAF_SIZE, (g) => (kind === 'needle' ? drawNeedles(g) : drawTuft(g, LEAVES[kind])));
// 針葉樹の小枝：いろいろな向きの枝に、細い葉を左右へたくさん付ける
function drawNeedles(g) {
  const K = NEEDLE;
  for (let b = 0; b < K.twigs; b++) {
    // 枝の向き・長さ・根元
    const a = rand(0, Math.PI * 2), L = rand(...K.len);
    const x0 = MID - Math.cos(a) * L * 0.5 + rand(...K.off), y0 = MID - Math.sin(a) * L * 0.5 + rand(...K.off);
    g.strokeStyle = K.stem; g.lineWidth = 2;
    line(g, x0, y0, a, L);
    for (let i = 0; i < K.leaves; i++) {
      // 枝のどこかから、右か左へ開いて伸びる
      const t = Math.random(), px = x0 + Math.cos(a) * L * t, py = y0 + Math.sin(a) * L * t;
      const na = a + (Math.random() < 0.5 ? 1 : -1) * rand(...K.open), l = rand(...K.leafLen);
      g.strokeStyle = `hsl(${rand(...K.hue)},${rand(...K.sat)}%,${rand(...K.light)}%)`; g.lineWidth = rand(...K.width); g.lineCap = 'round';
      line(g, px, py, na, l);
    }
  }
}
// 広葉樹の葉の房。hue：色合いの幅、scale：葉の大きさの倍率
function drawTuft(g, { hue, scale }) {
  const K = LEAF_TUFT;
  for (let i = 0; i < K.count; i++) {
    // √ を取ると、円の中に偏りなく散らばる
    const r = Math.sqrt(Math.random()) * K.spread, th = Math.random() * Math.PI * 2;
    const x = MID + Math.cos(th) * r, y = MID + Math.sin(th) * r;
    const a = rand(0, Math.PI * 2), w = rand(...K.w) * scale, h = w * rand(...K.h);
    g.save(); g.translate(x, y); g.rotate(a);
    drawLeaf(g, w, h, hue);
    g.restore();
  }
}
// 葉を1枚、真ん中を原点に縦向きで描く。w・h：幅と高さの半分ほど
function drawLeaf(g, w, h, hue) {
  const { light: range, dark, lit, vein } = LEAF_TUFT;
  // 左右で明るさを変えて立体に見せる
  const light = rand(...range), grd = g.createLinearGradient(-w, 0, w, 0);
  [dark, lit].forEach(([sat, shift], side) => grd.addColorStop(side, `hsl(${rand(...hue)},${rand(...sat)}%,${light + shift}%)`));
  g.fillStyle = grd;
  // 先のとがった葉の形
  g.beginPath(); g.moveTo(0, -h); g.quadraticCurveTo(w, 0, 0, h); g.quadraticCurveTo(-w, 0, 0, -h); g.fill();
  // 葉の筋
  g.strokeStyle = vein; g.lineWidth = 1;
  g.beginPath(); g.moveTo(0, -h * 0.9); g.lineTo(0, h); g.stroke();
}

// 木の皮（白樺は白地に黒い横すじ、ほかは茶色に縦すじ）。縦にくり返して幹に巻く
// kind：birch 白樺・pine 針葉樹・broad 広葉樹
export function barkTexture(kind) {
  const W = 128, H = 256, { count, w, h, kinds } = BARK_MARKS[kind === 'birch' ? 'birch' : 'rough'];
  return canvasTexture(W, H, (g) => {
    g.fillStyle = BARK[kind]; g.fillRect(0, 0, W, H);
    for (let i = 0; i < count; i++) {
      if (kind === 'birch') {
        g.fillStyle = `rgba(${kinds[0].rgb},${rand(...kinds[0].alpha)})`;
        g.fillRect(rand(0, W), rand(0, H), rand(...w), rand(...h));
      } else {
        const x = rand(0, W), wide = rand(...w), { rgb, alpha } = kinds[Math.random() < 0.5 ? 0 : 1];
        g.fillStyle = `rgba(${rgb},${rand(...alpha)})`;
        g.fillRect(x, rand(-20, H), wide, rand(...h)); // 上の端からはみ出す所から始めて、つなぎ目を目立たせない
      }
    }
  }, true);
}
