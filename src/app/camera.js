// 視点：毎フレームの追従と、固定・回転・傾き・拡大縮小（盤面が収まる距離の計算は camera-fit.js）
import * as THREE from '../../vendor/three.module.min.js';
import { EASE, FIT_PITCH, FIX, FOLLOW_DIST, LOOK_UP, TILT_MAX, ZOOM } from '../data/camera.js';
import { settings } from '../game/settings.js';
import { N, creatures } from '../game/board.js';
import { G } from './state.js';
import { $, cam, camera } from './core.js';
import { boardDist, camPitchAt, fitView } from './camera-fit.js';
import { toast } from './messages.js';
import { change } from './options.js';

const { clamp } = THREE.MathUtils, _v = new THREE.Vector3(); // _v：使い回す計算用の入れ物

// 視点固定：盤面の真ん中を見たまま、全体が入る距離にする（回転・傾き・ズームはそのまま使える）
export const fixDist = () => Math.min(Math.max(FIX.min, N * FIX.wide), N * FIX.per + FIX.add);
// 視点固定の切り替え（ゲーム中の 📌・G キー・設定のボタンから）
export function setCamFix(v, quiet = false) {
  change({ camFix: !!v });
  if (G.state !== 'title') cam.dist = settings.camFix ? fixDist() : FOLLOW_DIST;
  $('camfixbtn').classList.toggle('on', settings.camFix);
  if (!quiet) toast(settings.camFix ? '📌 視点固定' : '🎥 視点：生き物を追う');
}
// 視点固定／生き物を追う、の切り替え
export function toggleCamFix() { setCamFix(!settings.camFix); }
// 視点を s×90度 回す（目標の角度 yawTarget を動かし、なめらかな追従は描画側）
export function rotateCam(s) { cam.yawTarget = (Math.round(cam.yawTarget / (Math.PI / 2)) + s) * Math.PI / 2; }
// 視点の見下ろし角を d だけ変える（TILT_MAX まで）
export function tiltCam(d) { cam.pitchAdj = clamp(cam.pitchAdj + d, -TILT_MAX, TILT_MAX); }
// 拡大・縮小（距離の増減）。盤面が全部収まる距離より遠くへは引かない
export function zoom(d) {
  if (G.pz || !$('pzlist').classList.contains('hidden')) return; // お題解きとお題の一覧では、盤面全体が収まる大きさのまま動かさない
  if (G.state === 'pause') return; // 一時停止中は拡大縮小しない（ホイールで曲名や設定を操作しても視点が動かない）
  if (fitMode()) { cam.dist = clamp(Math.max(cam.dist, G.fitD) + d, G.fitD, G.fitD + ZOOM.fitExtra); return; } // 全部収まる距離より近づかない
  cam.dist = clamp(cam.dist + d, ZOOM.near, Math.max(ZOOM.near, boardDist()));
}
// ---- 全体が収まる視点（チュートリアル・お題） ----
const fitMode = () => !!(G.tut || G.pz);
// 1秒に rate ぶんの速さで近づく時の、この1コマの割合（0〜1）
const step = (dt, rate) => Math.min(1, dt * rate);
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
  const want = Math.max(cam.dist, G.fitD);
  cam.eff = cam.eff ? cam.eff + (want - cam.eff) * step(dt, EASE.dist) : want; // 始めの1コマは、すぐその距離に
  return cam.eff;
}
// 生き物を追う見方・視点固定：盤の真ん中か、選んだ生き物へ、少し遅れて付いていく。見ている距離を返す
function followCreature(dt) {
  cam.eff = 0;
  if (camera.view?.enabled) camera.clearViewOffset(); // 全体を映す見方でずらした分を元に戻す
  const c = creatures[G.followIdx];
  if (settings.camFix || c) cam.target.lerp(settings.camFix ? _v.set(0, 0, 0) : _v.copy(c.mesh.position), step(dt, EASE.target));
  cam.pitch = camPitchAt(cam.dist);
  return cam.dist;
}
// カメラの向き・距離・揺れを進めて置く。見ている距離を返す
export function updateCamera(dt) {
  if (G.state === 'title') return cam.dist; // タイトルの視点は title-stage.js が決めて、動かさない
  const fit = fitMode();
  cam.yaw += (cam.yawTarget - cam.yaw) * step(dt, EASE.yaw);
  const dist = fit ? followFit(dt) : followCreature(dt);
  // 揺れは時間とともに弱まる
  G.shake *= Math.exp(-EASE.shake * dt);
  const sx = (Math.random() - 0.5) * G.shake, sy = (Math.random() - 0.5) * G.shake;
  // 注目点から、向き・角度・距離のぶん離れた所にカメラを置く
  const { x, y, z } = cam.target, cp = Math.cos(cam.pitch), sp = Math.sin(cam.pitch);
  camera.position.set(x + Math.sin(cam.yaw) * cp * dist + sx, y + sp * dist + sy, z + Math.cos(cam.yaw) * cp * dist);
  camera.lookAt(x + sx * 0.5, y + (fit ? 0 : LOOK_UP) + sy * 0.5, z);
  return dist;
}
