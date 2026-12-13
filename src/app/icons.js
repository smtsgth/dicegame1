// 生き物のアイコン（種類と色ごとに1度だけ小さく描いて画像にしておく）。生き物選びのボタンと点数の表で使う
import * as THREE from '../../vendor/three.module.min.js';
import { buildCreature } from '../creatures.js';

const iconCache = new Map();
let iconR = null, iconScene = null, iconCam = null;
export function speciesIcon(i, c = 0) {
  const key = i + ',' + c;
  if (iconCache.has(key)) return iconCache.get(key);
  let url = '';
  try {
    if (!iconR) {
      iconR = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
      iconR.setPixelRatio(1); iconR.setSize(96, 96, false); iconR.outputColorSpace = THREE.SRGBColorSpace;
      iconScene = new THREE.Scene();
      iconScene.add(new THREE.HemisphereLight(0xffffff, 0x8899aa, 1.9));
      const l = new THREE.DirectionalLight(0xffffff, 1.6); l.position.set(2, 3, 3); iconScene.add(l);
      iconCam = new THREE.PerspectiveCamera(30, 1, 0.1, 20);
      iconCam.position.set(0.3, 0.85, 1.85); iconCam.lookAt(0, 0.45, 0);
    }
    const m = buildCreature(i, c);
    m.rotation.y = 0.35;
    iconScene.add(m); iconR.render(iconScene, iconCam);
    url = iconR.domElement.toDataURL('image/png');
    iconScene.remove(m);
  } catch (e) { url = ''; }
  iconCache.set(key, url);
  return url;
}
