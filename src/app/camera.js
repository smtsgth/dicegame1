// 視点：毎フレームの追従と、固定・回転・傾き・拡大縮小（盤面が収まる距離の計算は camera-fit.js）
import * as THREE from '../../vendor/three.module.min.js';
import { EASE, FIT_PITCH, FOLLOW_DIST, FOLLOW_LEAN, LOOK_UP, TILT_MAX, ZOOM } from '../data/camera.js';
import { CAMERA_FAR, WIDE_FOG, WORLD } from '../data/display.js';
import { settings } from '../game/settings.js';
import { N, creatures } from '../game/board.js';
import { G } from './state.js';
import { $, cam, camera, scene } from './core.js';
import { boardDist, camPitchAt, fitView } from './camera-fit.js';
import { toast } from './messages.js';
import { change } from './options.js';

const { clamp } = THREE.MathUtils, _v = new THREE.Vector3(); // _v：使い回す計算用の入れ物

// 試合を始めた時と、見方を変えた時の距離。近づきの制限があれば 0（盤面全体が見える距離に合わせ続ける）、無ければ盤の真ん中からは全体・生き物を追う時は近く
export function startDist() {
  if (G.state === 'title') return; // タイトルの距離は title-stage.js が決める
  const whole = boardDist(_v.set(0, 0, 0));
  cam.dist = settings.camLimit ? 0 : settings.camFix ? whole : Math.min(FOLLOW_DIST, whole);
}
// 近づきの制限（いちばん拡大しても盤面全体が見える）の、あり・なしの切り替え
export function setCamLimit(v) { change({ camLimit: !!v }); startDist(); }
// 視点固定の切り替え（ゲーム中の 📌・G キー・設定のボタンから）
export function setCamFix(v, quiet = false) {
  change({ camFix: !!v }); startDist();
  $('camfixbtn').classList.toggle('on', settings.camFix);
  if (!quiet) toast(settings.camFix ? '📌 視点固定' : '🎥 視点：生き物を追う');
}
// 視点固定／生き物を追う、の切り替え
export function toggleCamFix() { setCamFix(!settings.camFix); }
// 視点を s×90度 回す（目標の角度 yawTarget を動かし、なめらかな追従は描画側）
export function rotateCam(s) { cam.yawTarget = (Math.round(cam.yawTarget / (Math.PI / 2)) + s) * Math.PI / 2; }
// 視点の見下ろし角を d だけ変える（TILT_MAX まで）
export function tiltCam(d) { cam.pitchAdj = clamp(cam.pitchAdj + d, -TILT_MAX, TILT_MAX); }
// 拡大・縮小（距離の増減）。G.fitD より近づかない
export function zoom(d) {
  if (G.pz || !$('pzlist').classList.contains('hidden')) return; // お題解きとお題の一覧では、盤面全体が収まる大きさのまま動かさない
  if (G.state === 'pause') return; // 一時停止中は拡大縮小しない（ホイールで曲名や設定を操作しても視点が動かない）
  const want = Math.max(cam.dist, G.fitD) + d;
  const far = fitMode() ? G.fitD + ZOOM.fitExtra : settings.camLimit ? G.fitD + ZOOM.out : Math.max(ZOOM.near, boardDist()); // 引ける所まで
  cam.dist = want <= G.fitD ? 0 : Math.min(want, far); // 0：いちばん近い所。向きや場所で G.fitD が変わっても、合わせ続ける
}
// ---- 全体が収まる視点（チュートリアル・お題） ----
const fitMode = () => !!(G.tut || G.pz);
// 1秒に rate ぶんの速さで近づく時の、この1コマの割合（0〜1）
const step = (dt, rate) => Math.min(1, dt * rate);
// 見たい距離 cam.dist（G.fitD より近くはならない）へ、なめらかに近づける。見ている距離を返す
function easeDist(dt) {
  const want = Math.max(cam.dist, G.fitD);
  cam.eff = cam.eff ? cam.eff + (want - cam.eff) * step(dt, EASE.dist) : want; // 始めの1コマは、すぐその距離に
  return cam.eff;
}
// 全体を映す見方：盤面が変わるたびに、向き・中心・距離をなめらかに合わせる。見ている距離を返す
function followFit(dt) {
  // 盤面・サイコロ・生き物が全部画面に収まる距離より近づかない（回転・傾き・ズームは自由）
  cam.pitch = clamp(FIT_PITCH.base + cam.pitchAdj, FIT_PITCH.min, FIT_PITCH.max);
  const f = fitView(cam.yaw, cam.pitch);
  cam.target.lerp(f.center, step(dt, EASE.target));
  G.fitD = f.dist;
  // 上の窓のぶんだけ、画面の中心を下へずらす
  const W = window.innerWidth, H = window.innerHeight, oy = Math.round(f.yMid * H / 2), v = camera.view;
  if (!v || !v.enabled || v.offsetY !== oy || v.fullWidth !== W || v.fullHeight !== H) camera.setViewOffset(W, H, 0, oy, W, H);
  return easeDist(dt);
}
// 生き物を追う見方・視点固定：盤の真ん中か、選んだ生き物（近づきの制限があれば、盤の真ん中からその方へ少し寄った所）へ、少し遅れて付いていく。見ている距離を返す
function followCreature(dt) {
  if (camera.view?.enabled) camera.clearViewOffset(); // 全体を映す見方でずらした分を元に戻す
  const c = creatures[G.followIdx];
  if (settings.camFix || c) cam.target.lerp(settings.camFix ? _v.set(0, 0, 0) : _v.copy(c.mesh.position).multiplyScalar(settings.camLimit ? FOLLOW_LEAN : 1), step(dt, EASE.target));
  G.fitD = settings.camLimit ? boardDist() : ZOOM.near;
  const dist = cam.eff = Math.max(G.fitD, easeDist(dt)); // 向きを変えている間も、盤の角が切れないように
  cam.pitch = camPitchAt(dist);
  return dist;
}
// 広い盤面でも、縦長の画面で遠くから見ても、盤の端まで霧に隠れないように、霧と描画距離を遠くする（dist 見ている距離）
function clearFog(dist) {
  const { farAt, near, far, beyond } = WIDE_FOG, over = Math.max(0, N - farAt), [, fogNear, fogFar] = WORLD.fog, start = fogNear + over * near;
  const more = Math.max(0, dist + N / 2 - start); // 盤の奥の端が、霧の始まりより先にある分
  scene.fog.near = start + more; scene.fog.far = fogFar + over * far + more;
  const end = Math.max(CAMERA_FAR, scene.fog.far + beyond);
  if (camera.far !== end) { camera.far = end; camera.updateProjectionMatrix(); }
}
// カメラの向き・距離・揺れを進めて置く。見ている距離を返す
export function updateCamera(dt) {
  if (G.state === 'title') { clearFog(0); return cam.dist; } // タイトルの視点は title-stage.js が決めて、動かさない
  const fit = fitMode();
  cam.yaw += (cam.yawTarget - cam.yaw) * step(dt, EASE.yaw);
  const dist = fit ? followFit(dt) : followCreature(dt);
  clearFog(dist);
  // 揺れは時間とともに弱まる
  G.shake *= Math.exp(-EASE.shake * dt);
  const sx = (Math.random() - 0.5) * G.shake, sy = (Math.random() - 0.5) * G.shake;
  // 注目点から、向き・角度・距離のぶん離れた所にカメラを置く
  const { x, y, z } = cam.target, cp = Math.cos(cam.pitch), sp = Math.sin(cam.pitch);
  camera.position.set(x + Math.sin(cam.yaw) * cp * dist + sx, y + sp * dist + sy, z + Math.cos(cam.yaw) * cp * dist);
  camera.lookAt(x + sx * 0.5, y + (fit ? 0 : LOOK_UP) + sy * 0.5, z);
  return dist;
}
