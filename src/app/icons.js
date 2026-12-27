// 生き物のアイコン（種類と色ごとに1度だけ小さく描いて画像にしておく）。生き物選びのボタンと点数の表で使う
import * as THREE from '../../vendor/three.module.min.js';
import { buildCreature } from '../creatures.js';

// アイコンの画像（種族,色 ごとに1度だけ描いて、データ URL を覚えておく）
const iconCache = new Map();
let iconR = null, iconScene = null, iconCam = null; // 絵を撮るための描く道具（最初に使うときに1つだけ作る）
// 種族 i・色 c の顔の小さな画像（データ URL）。専用の小さな 3D 描画で1度だけ撮る。描けなければ空の文字
export function speciesIcon(i, c = 0) {
  const key = i + ',' + c;
  if (iconCache.has(key)) return iconCache.get(key);
  let url = '';
  try {
    if (!iconR) {
      iconR = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
      // 小さな画面・光・カメラの用意
      iconR.setPixelRatio(1); iconR.setSize(96, 96, false); iconR.outputColorSpace = THREE.SRGBColorSpace;
      iconScene = new THREE.Scene();
      iconScene.add(new THREE.HemisphereLight(0xffffff, 0x8899aa, 1.9));
      const l = new THREE.DirectionalLight(0xffffff, 1.6); l.position.set(2, 3, 3); iconScene.add(l);
      iconCam = new THREE.PerspectiveCamera(30, 1, 0.1, 20);
      iconCam.position.set(0.3, 0.85, 1.85); iconCam.lookAt(0, 0.45, 0);
    }
    // 少し横を向かせて1枚撮り、画像の文字列にする
    const m = buildCreature(i, c);
    m.rotation.y = 0.35;
    iconScene.add(m); iconR.render(iconScene, iconCam);
    url = iconR.domElement.toDataURL('image/png');
    iconScene.remove(m);
  // 作れない端末では絵なしで続ける
  } catch (e) { url = ''; }
  iconCache.set(key, url);
  return url;
}

// 色つきの絵（assets/icons/ の SVG）を、size ピクセル四方の画像の HTML にする
export const iconImg = (name, size) => `<img class="ico" src="assets/icons/${name}.svg" width="${size}" height="${size}" alt="" />`;
// 声部（melody・piano・chords・bass・drums）のアイコン。音の提供元の小窓と同じ絵柄
export const partIcon = (part) => iconImg(part, 20);
