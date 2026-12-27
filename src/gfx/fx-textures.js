// 演出で使う光の絵（丸い光・光の柱・十字のきらめき）を、キャンバスに描いて作る。形の数値は data/effects.js
import { BEAM_TEX, GLOW_STOPS, STAR_TEX } from '../data/effects.js';
import { canvasTexture } from './canvas-texture.js';

const SIZE = 128, MID = SIZE / 2; // 絵の大きさ（ピクセル）と、その真ん中
// グラデーション grad に、白の濃さの変わり方 stops（[割合, 不透明度] の並び）を付けて返す
function whiteStops(grad, stops) {
  for (const [at, alpha] of stops) grad.addColorStop(at, `rgba(255,255,255,${alpha})`);
  return grad;
}
// 丸い光：真ん中が明るく、外へ薄くなる
const drawGlow = (g) => { g.fillStyle = whiteStops(g.createRadialGradient(MID, MID, 0, MID, MID, MID), GLOW_STOPS); g.fillRect(0, 0, SIZE, SIZE); };
// 光の柱：下が明るく、上へ薄くなる。縦の筋を重ねて、光が立ちのぼる感じを出す
const drawBeam = (g) => {
  const { stops, lines: { count, alpha, width } } = BEAM_TEX;
  g.fillStyle = whiteStops(g.createLinearGradient(0, SIZE, 0, 0), stops); g.fillRect(0, 0, SIZE, SIZE);
  for (let i = 0; i < count; i++) {
    g.fillStyle = `rgba(255,255,255,${alpha[0] + Math.random() * alpha[1]})`;
    g.fillRect(Math.random() * SIZE, 0, width[0] + Math.random() * width[1], SIZE);
  }
};
// 十字のきらめき
const drawStar = (g) => {
  const { core, rays } = STAR_TEX, all = 7; // all：円を1周描ききる角度（2π より少し大きい値）
  // 真ん中の光の玉
  g.translate(MID, MID);
  g.fillStyle = whiteStops(g.createRadialGradient(0, 0, 0, 0, 0, core), [[0, 1], [1, 0]]);
  g.beginPath(); g.arc(0, 0, core, 0, all); g.fill();
  // 細長い光を4本（縦横は長く、斜めは短く）重ねて星形にする
  for (const [w, l, a] of rays) {
    g.save(); g.rotate(a);
    g.fillStyle = whiteStops(g.createLinearGradient(-l, 0, l, 0), [[0, 0], [0.5, 1], [1, 0]]);
    g.beginPath(); g.ellipse(0, 0, l, w, 0, 0, all); g.fill(); g.restore();
  }
};
export const glowTexture = () => canvasTexture(SIZE, SIZE, drawGlow); // 地面に広がる丸い光
export const beamTexture = () => canvasTexture(SIZE, SIZE, drawBeam); // 光の柱
export const starTexture = () => canvasTexture(SIZE, SIZE, drawStar); // 星形の光
