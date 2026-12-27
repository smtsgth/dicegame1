// 描画：1 コマぶんの流れ（サイコロ → 生き物 → 視点 → 影 → 演出 → 画面の表示）
import * as THREE from '../../vendor/three.module.min.js';
import { creatures, dice } from '../game/board.js';
import { G } from './state.js';
import { TOUCH, cam, camera, fx, renderer, scene, sun } from './core.js';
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
// 影の深さの材質を、物の種類ごとに共有に差し替える（材質の選び直しを減らして軽くする。影の見た目は同じ）
function shareShadowDepth() {
  scene.traverse((o) => {
    if (!o.isMesh || !o.castShadow || _shadowSeen.has(o)) return;
    _shadowSeen.add(o);
    const m = o.material;
    if (o.customDepthMaterial || !m || Array.isArray(m)) return;
    // 透かしのある材質などは three.js が材質ごとに別の深さ材質を作るので、そのままにする
    if ((m.map && m.alphaTest > 0) || (m.alphaMap && m.alphaTest > 0) || (m.displacementMap && m.displacementScale !== 0) || m.clippingPlanes?.length) return;
    const key = `${!!o.isInstancedMesh}|${!!o.instanceColor}|${!!o.isSkinnedMesh}|${!!o.morphTargetInfluences}|${m.side}|${m.shadowSide}`;
    let d = _depthMats.get(key);
    if (!d) { d = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking }); _depthMats.set(key, d); }
    o.customDepthMaterial = d;
  });
}

// 描くたび（結果画面の写真など別のカメラでも）、カメラが決まった後で景色の準備をする
scene.onBeforeRender = (r, sc, camera) => { if (G.scenery && G.scenery.beforeRender) G.scenery.beforeRender(camera); };

let clockT = 0; // 描いた時間の合計（風・息づかいなど、ずっと続く動きに使う）
// 毎フレームの描画：サイコロの位置・向き・色を入れ物に書き込み、生き物・空中技・魂・カメラを動かして、画面を描く
export function render(dt) {
  clockT += dt;
  // サイコロが入れ物より増えたら、2倍の大きさで作り直す
  if (G.diceMesh && dice.size > G.diceMesh.userData.cap) makeDiceMesh(Math.max(dice.size + 64, G.diceMesh.userData.cap * 2));
  updateDiceMesh(dt, clockT);

  for (const c of creatures) poseCreature(c, dt, clockT);

  const camD = updateCamera(dt);

  // 影を描く範囲は、カメラが近いほど狭くして細かく見せる
  const shadowR = THREE.MathUtils.clamp(camD * 1.3, 12, 40);
  const sc = sun.shadow.camera;
  if (sc.right !== shadowR) { sc.left = -shadowR; sc.right = shadowR; sc.top = shadowR; sc.bottom = -shadowR; sc.updateProjectionMatrix(); }
  // 日の光も注目点に付いて動かし、影が切れないようにする
  sun.position.set(cam.target.x + 12, 25, cam.target.z + 8);
  sun.target.position.copy(cam.target);

  fx.update(dt);
  updateMarker();
  if (G.scenery) G.scenery.update(clockT);
  // スマートフォン・タブレットでは影の元になる絵を2コマに1回だけ描き直す（動く物の影が1コマ遅れるだけで、見え方はほぼ同じ）
  if (TOUCH) { renderer.shadowMap.autoUpdate = false; renderer.shadowMap.needsUpdate = (shadowTick & 1) === 0; }
  if ((shadowTick++ % 30) === 0) shareShadowDepth();
  renderer.render(scene, camera);
  updateHUD();
}
