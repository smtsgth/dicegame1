// 描画：1 コマぶんの流れ（サイコロ → 生き物 → 視点 → 影 → 演出 → 画面の表示）
import * as THREE from '../../vendor/three.module.min.js';
import { SUN } from '../data/display.js';
import { creatures, dice } from '../game/board.js';
import { G } from './state.js';
import { cam, camera, fx, renderer, scene, sun } from './core.js';
import { TOUCH } from '../gfx/quality.js';
import { makeDiceMesh, updateDiceMesh } from './dice-mesh.js';
import { poseCreature } from './creature-pose.js';
import { updateCamera } from './camera.js';
import { updateMarker } from './pointer.js';
import { updateHUD } from './hud.js';

// 影を落とす物の深さを描く材質を、物の種類（インスタンス描画か・色を持つか・面の向き）ごとに分けて渡す。
// three.js はふつう1つの材質を全部の物に使い回すので、インスタンス描画の物と普通の物が交互に来るたびに
// シェーダーを選び直していた。中身は three.js の既定（RGBA に深さを詰める MeshDepthMaterial）と同じなので、影は変わらない
const _depthMats = new Map(), _shadowSeen = new WeakSet();
let shadowTick = 0; // 影を描き直すまでのコマの数
// three.js が材質ごとに別の深さ材質を作る材質か（透かしのあるものなど）。これは差し替えない
const ownDepth = (m) => ((m.map || m.alphaMap) && m.alphaTest > 0) || (m.displacementMap && m.displacementScale !== 0) || m.clippingPlanes?.length;
// 物 o（材質 m）の種類に合う、共有の深さ材質（無ければ作る）
function depthMatFor(o, m) {
  const key = `${!!o.isInstancedMesh}|${!!o.instanceColor}|${!!o.isSkinnedMesh}|${!!o.morphTargetInfluences}|${m.side}|${m.shadowSide}`;
  let d = _depthMats.get(key);
  if (!d) { d = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking }); _depthMats.set(key, d); }
  return d;
}
// 影の深さの材質を、物の種類ごとに共有に差し替える（材質の選び直しを減らして軽くする。影の見た目は同じ）
function shareShadowDepth() {
  scene.traverse((o) => {
    if (!o.isMesh || !o.castShadow || _shadowSeen.has(o)) return;
    _shadowSeen.add(o);
    const m = o.material;
    if (o.customDepthMaterial || !m || Array.isArray(m)) return;
    if (!ownDepth(m)) o.customDepthMaterial = depthMatFor(o, m);
  });
}

// 描くたび（結果画面の写真など別のカメラでも）、カメラが決まった後で景色の準備をする
scene.onBeforeRender = (r, sc, camera) => { if (G.scenery && G.scenery.beforeRender) G.scenery.beforeRender(camera); };

// 日の光を注目点に付いて動かし、影が切れないようにする。影を描く範囲は、カメラが近い（camD が小さい）ほど狭くして細かく見せる
function aimSun(camD) {
  const { per, min, max } = SUN.shadow, r = THREE.MathUtils.clamp(camD * per, min, max), sc = sun.shadow.camera;
  if (sc.right !== r) { sc.left = -r; sc.right = r; sc.top = r; sc.bottom = -r; sc.updateProjectionMatrix(); }
  sun.position.set(cam.target.x + SUN.from[0], SUN.from[1], cam.target.z + SUN.from[2]);
  sun.target.position.copy(cam.target);
}
// このコマで影を描き直すかを決める。スマートフォン・タブレットでは2コマに1回だけ（動く物の影が1コマ遅れるだけで、見え方はほぼ同じ）
function scheduleShadow() {
  if (TOUCH) { renderer.shadowMap.autoUpdate = false; renderer.shadowMap.needsUpdate = (shadowTick & 1) === 0; }
  if ((shadowTick++ % 30) === 0) shareShadowDepth(); // 新しく増えた物の材質も、時々そろえる
}

let clockT = 0; // 描いた時間の合計（風・息づかいなど、ずっと続く動きに使う）
// 毎フレームの描画：サイコロの位置・向き・色を入れ物に書き込み、生き物・空中技・魂・カメラを動かして、画面を描く
export function render(dt) {
  clockT += dt;
  if (G.titleGroup) G.titleGroup.visible = G.state === 'title'; // メニューと生き物選びのサイコロは、タイトルの間だけ
  // サイコロが入れ物より増えたら、2倍の大きさで作り直す
  if (G.diceMesh && dice.size > G.diceMesh.userData.cap) makeDiceMesh(Math.max(dice.size + 64, G.diceMesh.userData.cap * 2));
  updateDiceMesh(dt, clockT);

  for (const c of creatures) poseCreature(c, dt, clockT);

  const camD = updateCamera(dt);

  aimSun(camD);

  fx.update(dt);
  updateMarker();
  if (G.scenery) G.scenery.update(clockT);
  scheduleShadow();
  renderer.render(scene, camera);
  updateHUD();
}
