// 視点：毎フレームの追従と、固定・回転・傾き・拡大縮小・盤面全体が収まる距離
import * as THREE from '../../vendor/three.module.min.js';
import { settings } from '../game/settings.js';
import { N, creatures, dice, worldX, worldZ } from '../game/board.js';
import { G } from './state.js';
import { $, cam, camera, saveSettings } from './core.js';
import { toast } from './messages.js';

const _v = new THREE.Vector3();

// 視点固定：盤面の真ん中を見たまま、全体が入る距離にする（回転・傾き・ズームはそのまま使える）
export const fixDist = () => Math.min(Math.max(45, N * 1.5), N * 1.15 + 6);
// 視点固定の切り替え（ゲーム中の 📌・G キー・設定のボタンから）
export function setCamFix(v, quiet = false) {
  settings.camFix = !!v; saveSettings();
  if (G.state !== 'title') cam.dist = settings.camFix ? fixDist() : 13;
  $('camfixbtn').classList.toggle('on', settings.camFix);
  if (!quiet) toast(settings.camFix ? '📌 視点固定' : '🎥 視点：生き物を追う');
  if ($('camfix')) $('camfix').value = settings.camFix ? 'fix' : 'follow';
}
// 視点固定／生き物を追う、の切り替え
export function toggleCamFix() { setCamFix(!settings.camFix); }
// 視点を s×90度 回す（目標の角度 yawTarget を動かし、なめらかな追従は描画側）
export function rotateCam(s) { cam.yawTarget = (Math.round(cam.yawTarget / (Math.PI / 2)) + s) * Math.PI / 2; }
// 視点の見下ろし角を d だけ変える（-0.6〜0.6 に制限）
export function tiltCam(d) { cam.pitchAdj = THREE.MathUtils.clamp(cam.pitchAdj + d, -0.6, 0.6); }
// 拡大・縮小（距離の増減）。盤面が全部収まる距離より遠くへは引かない
export function zoom(d) {
  if (G.state === 'pause') return; // 一時停止中は拡大縮小しない（ホイールで曲名や設定を操作しても視点が動かない）
  if (fitMode()) { cam.dist = THREE.MathUtils.clamp(Math.max(cam.dist, G.fitD) + d, G.fitD, G.fitD + 30); return; } // 全部収まる距離より近づかない
  cam.dist = THREE.MathUtils.clamp(cam.dist + d, 5, Math.max(5, boardDist()));
}
// 盤面全体（四隅）がいまの注視点・向きで画面に入る距離（これより遠くへは引かない）
const camPitchAt = (dist) => THREE.MathUtils.clamp(THREE.MathUtils.mapLinear(THREE.MathUtils.clamp(dist, 5, 30), 5, 30, 0.62, 1.05) + cam.pitchAdj, 0.12, 1.5);
// （上の計算の続き）盤面の四隅が画面に収まる距離を、数回の繰り返しで求める
function boardDist() {
  const h = N / 2 + 0.3, t = settings.camFix ? _fc.set(0, 0, 0) : cam.target;
  const tanV = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)), tanH = tanV * camera.aspect;
  let dist = 30;
  for (let it = 0; it < 3; it++) { // 距離で傾きが変わるので数回くり返して合わせる
    const pitch = camPitchAt(dist), cp = Math.cos(pitch);
    _fb.set(Math.sin(cam.yaw) * cp, Math.sin(pitch), Math.cos(cam.yaw) * cp);
    _fr.crossVectors(_UP, _fb).normalize(); _fu.crossVectors(_fb, _fr);
    let need = 5;
    for (const [x, z] of [[-h, -h], [h, -h], [-h, h], [h, h]]) {
      const rx = x - t.x, ry = -t.y, rz = z - t.z;
      const px = rx * _fr.x + ry * _fr.y + rz * _fr.z, py = rx * _fu.x + ry * _fu.y + rz * _fu.z, pz2 = rx * _fb.x + ry * _fb.y + rz * _fb.z;
      need = Math.max(need, Math.abs(px) / (tanH * 0.96) + pz2, Math.abs(py) / (tanV * 0.9) + pz2);
    }
    dist = need;
  }
  return dist;
}
// ---- 全体が収まる視点（チュートリアル・お題） ----
export const fitMode = () => !!(G.tut || G.pz) && G.state !== 'title';
const _fp = [], _UP = new THREE.Vector3(0, 1, 0), _fb = new THREE.Vector3(), _fr = new THREE.Vector3(), _fu = new THREE.Vector3(), _fc = new THREE.Vector3();
// 盤面の四隅・サイコロ・生き物の点が全部、画面（上のパネルと下の説明を除いた所）に入る中心と距離
export function fitView(yaw, pitch) {
  _fp.length = 0;
  const h = N / 2 + 0.3;
  for (const [x, z] of [[-h, -h], [h, -h], [-h, h], [h, h]]) _fp.push([x, 0, z]);
  for (const d of dice) {
    const x = worldX(d.x), z = worldZ(d.z), top = d.lv + Math.max(0, d.h);
    for (const ox of [-0.5, 0.5]) for (const oz of [-0.5, 0.5]) { _fp.push([x + ox, top, z + oz]); }
  }
  for (const c of creatures) { const p = c.mesh.position; _fp.push([p.x, p.y + 1.4, p.z]); }
  let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity, z0 = Infinity, z1 = -Infinity;
  for (const [x, y, z] of _fp) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); z0 = Math.min(z0, z); z1 = Math.max(z1, z); }
  _fc.set((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2);
  const cp = Math.cos(pitch);
  _fb.set(Math.sin(yaw) * cp, Math.sin(pitch), Math.cos(yaw) * cp); // 中心からカメラへ
  _fr.crossVectors(_UP, _fb).normalize(); _fu.crossVectors(_fb, _fr);
  const tanV = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)), tanH = tanV * camera.aspect;
  // 上のパネルと下の操作説明の分だけ使える高さを減らす
  const H = window.innerHeight;
  const pan = [$('tutpanel'), $('pzpanel')].find((e) => e && !e.classList.contains('hidden'));
  const top = pan ? pan.getBoundingClientRect().bottom + 8 : 10;
  const help = $('help'), bot = help && help.offsetParent ? H - help.getBoundingClientRect().top + 8 : 10; // 画面下の操作説明（3行）の上まで
  const yMax = 1 - 2 * top / H, yMin = -(1 - 2 * bot / H), xm = 0.94;
  // 使える範囲の真ん中（yMid）に中心が来るよう、画面の描く範囲をずらす（render で setViewOffset）
  const yMid = (yMax + yMin) / 2, yHalf = (yMax - yMin) / 2;
  let dist = 4;
  for (const [x, y, z] of _fp) {
    const rx = x - _fc.x, ry = y - _fc.y, rz = z - _fc.z;
    const px = rx * _fr.x + ry * _fr.y + rz * _fr.z, py = rx * _fu.x + ry * _fu.y + rz * _fu.z, pz2 = rx * _fb.x + ry * _fb.y + rz * _fb.z;
    // カメラからの奥行き = dist - pz2。|px| <= tanH*xm*(dist-pz2), |py - yMid*tanV*(dist-pz2)| <= yHalf*tanV*(dist-pz2)
    dist = Math.max(dist, Math.abs(px) / (tanH * xm) + pz2);
    dist = Math.max(dist, Math.abs(py) / (tanV * yHalf) + pz2);
  }
  return { center: _fc, dist, yMid };
}

// カメラの向き・距離・揺れを進めて置く。見ている距離を返す
export function updateCamera(dt) {
  const fc = creatures[G.followIdx];
  const fit = fitMode();
  cam.yaw += (cam.yawTarget - cam.yaw) * Math.min(1, dt * 10);
  let camD = cam.dist;
  if (fit) {
    // チュートリアル・お題：盤面・サイコロ・生き物が全部画面に収まる距離より近づかない（回転・傾き・ズームは自由）
    cam.pitch = THREE.MathUtils.clamp(0.95 + cam.pitchAdj, 0.3, 1.5);
    const f = fitView(cam.yaw, cam.pitch);
    cam.target.lerp(f.center, Math.min(1, dt * 6));
    G.fitD = f.dist;
    const W = window.innerWidth, H = window.innerHeight, oy = Math.round(f.yMid * H / 2);
    const v = camera.view;
    if (!v || !v.enabled || v.offsetY !== oy || v.fullWidth !== W || v.fullHeight !== H) camera.setViewOffset(W, H, 0, oy, W, H);
    cam.eff = cam.eff ? cam.eff + (Math.max(cam.dist, G.fitD) - cam.eff) * Math.min(1, dt * 5) : Math.max(cam.dist, G.fitD);
    camD = cam.eff;
  } else {
    cam.eff = 0;
    if (camera.view?.enabled) camera.clearViewOffset();
    if (G.state !== 'title') {
      if (settings.camFix) cam.target.lerp(_v.set(0, 0, 0), Math.min(1, dt * 6));
      else if (fc) cam.target.lerp(_v.copy(fc.mesh.position), Math.min(1, dt * 6));
    }
    cam.pitch = THREE.MathUtils.clamp(THREE.MathUtils.mapLinear(THREE.MathUtils.clamp(cam.dist, 5, 30), 5, 30, 0.62, 1.05) + cam.pitchAdj, 0.12, 1.5);
  }
  const cp = Math.cos(cam.pitch), sp = Math.sin(cam.pitch);
  G.shake *= Math.exp(-6 * dt);
  const sx = (Math.random() - 0.5) * G.shake, sy = (Math.random() - 0.5) * G.shake;
  camera.position.set(
    cam.target.x + Math.sin(cam.yaw) * cp * camD + sx,
    cam.target.y + sp * camD + sy,
    cam.target.z + Math.cos(cam.yaw) * cp * camD,
  );
  camera.lookAt(cam.target.x + sx * 0.5, cam.target.y + (fit ? 0 : 0.3) + sy * 0.5, cam.target.z);
  return camD;
}
