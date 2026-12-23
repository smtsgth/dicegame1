// 生き物のアイコン（種類と色ごとに1度だけ小さく描いて画像にしておく）。生き物選びのボタンと点数の表で使う
import * as THREE from '../../vendor/three.module.min.js';
import { buildCreature } from '../creatures.js';

// アイコンの画像（種族,色 ごとに1度だけ描いて、データ URL を覚えておく）
const iconCache = new Map();
let iconR = null, iconScene = null, iconCam = null;
// 種族 i・色 c の顔の小さな画像（データ URL）。専用の小さな 3D 描画で1度だけ撮る。描けなければ空の文字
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

// 声部ごとの音量の小窓の、声部のアイコン（音の提供元の小窓と同じ絵柄）
export const PART_ICONS = {
  melody: '<svg viewBox="0 0 24 24" width="20" height="20"><path d="M10.6 3v11.5a3.7 3.7 0 1 0 2 3.3V7.4c2 .4 4.5 1.6 5.8 3.8-.2-4.2-3.3-6.3-5.8-8.2z" fill="#e5484d"/></svg>',
  piano: '<svg viewBox="0 0 24 24" width="20" height="20"><rect x="1.5" y="3" width="21" height="18" rx="2" fill="#3a3f4b"/><rect x="2.8" y="4.3" width="18.4" height="4" rx="1" fill="#5b6273"/><g fill="#fff" stroke="#9aa1b0" stroke-width=".5"><rect x="2.8" y="9.5" width="3.68" height="10.2" rx=".6"/><rect x="6.48" y="9.5" width="3.68" height="10.2" rx=".6"/><rect x="10.16" y="9.5" width="3.68" height="10.2" rx=".6"/><rect x="13.84" y="9.5" width="3.68" height="10.2" rx=".6"/><rect x="17.52" y="9.5" width="3.68" height="10.2" rx=".6"/></g><g fill="#1f232b"><rect x="5.3" y="9.5" width="2.2" height="6" rx=".4"/><rect x="9" y="9.5" width="2.2" height="6" rx=".4"/><rect x="16.4" y="9.5" width="2.2" height="6" rx=".4"/></g></svg>',
  chords: '<svg viewBox="0 0 24 24" width="20" height="20"><g fill="#3d6bd1"><ellipse cx="9.5" cy="18.4" rx="3.3" ry="2.4" transform="rotate(-22 9.5 18.4)"/><ellipse cx="9.5" cy="12.8" rx="3.3" ry="2.4" transform="rotate(-22 9.5 12.8)"/><ellipse cx="9.5" cy="7.2" rx="3.3" ry="2.4" transform="rotate(-22 9.5 7.2)"/><rect x="12.1" y="2" width="1.6" height="16.4" rx=".6"/></g><path d="M3 4h18M3 10h18M3 16h18" stroke="#3d6bd1" stroke-width=".6" opacity=".35"/></svg>',
  bass: '<svg viewBox="0 0 24 24" width="20" height="20"><g transform="rotate(45 12 12)"><rect x="11" y="-1.5" width="2" height="14" fill="#c8955a"/><rect x="10.3" y="-3.2" width="3.4" height="3" rx=".8" fill="#3a3f4b"/><path d="M12 10.5c-2.6 0-4.6 1.2-4.6 3.4 0 1.3.9 1.9.9 2.9S7 18.6 7 20.3C7 23 9.3 24.6 12 24.6s5-1.6 5-4.3c0-1.7-1.3-2.5-1.3-3.5s.9-1.6.9-2.9c0-2.2-2-3.4-4.6-3.4z" fill="#e5484d" stroke="#a52a2e" stroke-width=".6"/><path d="M10 14.2h4v6.2h-4z" fill="#f4f1ea"/><rect x="10.4" y="15.3" width="3.2" height="1" fill="#3a3f4b"/><rect x="10.4" y="18" width="3.2" height="1" fill="#3a3f4b"/><path d="M11.6-1.5v20.8M12.4-1.5v20.8" stroke="#eee" stroke-width=".25"/></g></svg>',
  drums: '<svg viewBox="0 0 24 24" width="20" height="20"><path d="M3.5 3 12.5 10M20.5 3 11.5 10" stroke="#a5743f" stroke-width="1.3" stroke-linecap="round"/><circle cx="3.4" cy="2.9" r="1.1" fill="#e9d2a8"/><circle cx="20.6" cy="2.9" r="1.1" fill="#e9d2a8"/><path d="M3.5 11v7.5c0 1.8 3.8 3.3 8.5 3.3s8.5-1.5 8.5-3.3V11z" fill="#e5484d" stroke="#a52a2e" stroke-width=".6"/><path d="M3.5 13.2 7 19.8 10.5 13.6 14 20.2 17.5 13.6 20.5 19" stroke="#fff" stroke-width=".8" fill="none"/><path d="M3.5 18.3c0 1.8 3.8 3.3 8.5 3.3s8.5-1.5 8.5-3.3" stroke="#c9ced8" stroke-width="1.2" fill="none"/><ellipse cx="12" cy="11" rx="8.5" ry="3.2" fill="#f4f1ea" stroke="#c9ced8" stroke-width="1"/></svg>',
};
