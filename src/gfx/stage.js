// タイトル画面の小さな盤面を描く画面：描く道具・光と影・床と台・横幅いっぱいに収まるカメラ。サイコロや生き物を置くのは app/dice-stage.js
import * as THREE from '../../vendor/three.module.min.js';
import { PORTRAIT_LIGHT } from '../data/display.js';
import { STAGE_SHADOW, VIEW_HALF } from '../data/title-stage.js';
import { makeBase, makeFloor } from './board-base.js';

const NEAR = 1, FAR = 400; // カメラに映る奥行きの範囲
// 斜め前からの光。盤の広さ（半分の長さ reach）を覆う影を落とす
function makeSun() {
  const sun = new THREE.DirectionalLight(0xffffff, PORTRAIT_LIGHT.sun);
  sun.castShadow = true;
  sun.shadow.mapSize.set(STAGE_SHADOW.size, STAGE_SHADOW.size);
  sun.shadow.bias = STAGE_SHADOW.bias; sun.shadow.normalBias = STAGE_SHADOW.normalBias;
  return sun;
}
// 画面を作る。canvas：写す先、ratio：絵の細かさの倍率、pitch：見下ろす角度
// 戻り値：scene 置き場／setBoard(w, d) 床の広さを決める／fit(W, points) 幅 W ピクセルに points が全部入るように合わせて高さを返す／
//        project(x, y, z) 盤の上の点が、絵の左上から何ピクセルの所に写るか／render() 描く
export function createStage({ canvas, ratio, pitch }) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true }); // 背景は透明で、後ろの窓の色が見える
  renderer.setPixelRatio(ratio); renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.shadowMap.enabled = true;
  const scene = new THREE.Scene(), sun = makeSun(), cam = new THREE.Camera(), at = new THREE.Vector3();
  scene.add(new THREE.HemisphereLight(PORTRAIT_LIGHT.top, PORTRAIT_LIGHT.ground, PORTRAIT_LIGHT.sky), sun, sun.target);
  const sin = Math.sin(pitch), cos = Math.cos(pitch), tan = Math.tan(VIEW_HALF);
  let ground = null, size = [1, 1]; // 今の床と台／絵の大きさ [幅, 高さ]
  // 床と台を、横 w × 奥行き d マスで作り直す
  function setBoard(w, d) {
    if (ground) { scene.remove(ground); ground.traverse((o) => { o.geometry?.dispose(); o.material?.map?.dispose(); o.material?.dispose(); }); }
    ground = new THREE.Group().add(makeFloor(w, renderer.capabilities.getMaxAnisotropy(), d), makeBase(w, d));
    scene.add(ground);
    // 光は盤から十分離して置き、盤がまるごと影の範囲に入るようにする
    const reach = Math.hypot(w, d) / 2 + 1.5, s = sun.shadow.camera;
    sun.position.set(...PORTRAIT_LIGHT.from).setLength(reach + 6);
    Object.assign(s, { left: -reach, right: reach, top: reach, bottom: -reach, near: 1, far: reach * 2 + 8 }); s.updateProjectionMatrix();
  }
  // 横は points が端までちょうど入る距離に置き、縦は必要なぶんだけの高さの絵にする（上下が余らず、切れない）
  function fit(W, points) {
    // カメラから見た位置：y 上へ、z 手前へ（横の x は盤と同じ）
    const seen = points.map(([x, y, z]) => ({ x, y: y * cos - z * sin, z: y * sin + z * cos }));
    const dist = Math.max(...seen.map((p) => Math.abs(p.x) / tan + p.z));
    const ys = seen.map((p) => p.y / (dist - p.z)), top = Math.max(...ys), low = Math.min(...ys);
    cam.position.set(0, sin * dist, cos * dist);
    // 盤のまん中を、傾き pitch で見下ろす
    cam.rotation.set(-pitch, 0, 0); cam.updateMatrixWorld();
    cam.projectionMatrix.makePerspective(-tan * NEAR, tan * NEAR, top * NEAR, low * NEAR, NEAR, FAR);
    cam.projectionMatrixInverse.copy(cam.projectionMatrix).invert();
    size = [W, Math.round(W * (top - low) / (2 * tan))];
    renderer.setSize(...size, false);
    return size[1];
  }
  function project(x, y, z) {
    at.set(x, y, z).project(cam);
    return [(at.x + 1) / 2 * size[0], (1 - at.y) / 2 * size[1]];
  }
  return { scene, setBoard, fit, project, render: () => renderer.render(scene, cam) };
}
