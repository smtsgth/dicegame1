// 生き物を1体だけ写す小さな 3D の画面。生き物選び・CPU 設定の見本（app/preview.js）と、顔のアイコン（app/icons.js）で使う
import * as THREE from '../../vendor/three.module.min.js';
import { PORTRAIT_LIGHT } from '../data/display.js';

// 描く道具・置き場・カメラの組 { renderer, scene, cam } を作る。背景は透明で、後ろの窓の色が見える
//   canvas 写す先（省略なら画面に出さない）／size 1辺のピクセル数／ratio 細かさの倍率／sky 空からの光の強さ
//   eye・look カメラの位置と、見る点 [x, y, z]／keep 描いた絵を後から画像として取り出すか
export function createPortrait({ canvas, size, ratio = 1, sky = PORTRAIT_LIGHT.sky, eye, look, keep = false }) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, preserveDrawingBuffer: keep });
  renderer.setPixelRatio(ratio); renderer.setSize(size, size, false); // 見た目の大きさは CSS で決めるので、絵の細かさだけ変える
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  // 空からの光と、斜め前からの光
  const scene = new THREE.Scene(), sun = new THREE.DirectionalLight(0xffffff, PORTRAIT_LIGHT.sun);
  sun.position.set(...PORTRAIT_LIGHT.from);
  scene.add(new THREE.HemisphereLight(PORTRAIT_LIGHT.top, PORTRAIT_LIGHT.ground, sky), sun);
  const cam = new THREE.PerspectiveCamera(30, 1, 0.1, 20);
  cam.position.set(...eye); cam.lookAt(...look);
  return { renderer, scene, cam };
}
