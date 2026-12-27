// 盤面が画面に収まる距離の計算。視点を動かすのは camera.js
import * as THREE from '../../vendor/three.module.min.js';
import { MARGIN, PITCH, ZOOM } from '../data/camera.js';
import { settings } from '../game/settings.js';
import { N, creatures, dice, worldX, worldZ } from '../game/board.js';
import { $, cam, camera } from './core.js';

const { clamp, degToRad, mapLinear } = THREE.MathUtils;
// 使い回す計算用の入れ物。_fb 注視点からカメラへ・_fr 画面の右・_fu 画面の上 の向き、_fc 注視点、_seen 画面から見た位置
const _UP = new THREE.Vector3(0, 1, 0), _fb = new THREE.Vector3(), _fr = new THREE.Vector3(), _fu = new THREE.Vector3(), _fc = new THREE.Vector3(), _seen = new THREE.Vector3();
const _fp = []; // 画面に入れたい点の一覧
// 盤面の四隅 [x, z]（縁のぶん少し外）
const corners = () => { const h = N / 2 + MARGIN.board; return [[-h, -h], [h, -h], [-h, h], [h, h]]; };
// 視点の向き（yaw 横の回転・pitch 見下ろす角度）から、_fb・_fr・_fu を決める
function aim(yaw, pitch) {
  const cp = Math.cos(pitch);
  _fb.set(Math.sin(yaw) * cp, Math.sin(pitch), Math.cos(yaw) * cp);
  _fr.crossVectors(_UP, _fb).normalize(); _fu.crossVectors(_fb, _fr);
}
// 点 (x,y,z) を、注視点 t を原点に、画面の右・上・手前の向きで測った位置（使い回しの入れ物）
function seenFrom(t, x, y, z) {
  const rx = x - t.x, ry = y - t.y, rz = z - t.z;
  return _seen.set(rx * _fr.x + ry * _fr.y + rz * _fr.z, rx * _fu.x + ry * _fu.y + rz * _fu.z, rx * _fb.x + ry * _fb.y + rz * _fb.z);
}
// 画面の半分の幅・高さの、奥行きに対する割合 [横, 縦]
function viewTan() { const v = Math.tan(degToRad(camera.fov / 2)); return [v * camera.aspect, v]; }
// 距離 dist の時に見下ろす角度：近いほど低い所から、遠いほど真上寄りから見る
export const camPitchAt = (dist) => clamp(mapLinear(clamp(dist, PITCH.near, PITCH.far), PITCH.near, PITCH.far, PITCH.low, PITCH.high) + cam.pitchAdj, PITCH.min, PITCH.max);
// 盤面の四隅が、いまの注視点・向きで画面に収まる距離（これより遠くへは引かない）
export function boardDist() {
  const t = settings.camFix ? _fc.set(0, 0, 0) : cam.target, [tanH, tanV] = viewTan();
  let dist = 30;
  for (let it = 0; it < 3; it++) { // 距離で傾きが変わるので数回くり返して合わせる
    aim(cam.yaw, camPitchAt(dist));
    let need = ZOOM.near;
    for (const [x, z] of corners()) {
      const p = seenFrom(t, x, 0, z);
      need = Math.max(need, Math.abs(p.x) / (tanH * MARGIN.boardSide) + p.z, Math.abs(p.y) / (tanV * MARGIN.boardTop) + p.z);
    }
    dist = need;
  }
  return dist;
}

// ---- 全体が収まる視点（チュートリアル・お題） ----
// 画面に入れたい点を _fp に集める：盤の四隅・サイコロの上の面の角・生き物の頭
function collectPoints() {
  _fp.length = 0;
  for (const [x, z] of corners()) _fp.push([x, 0, z]);
  for (const d of dice) {
    const x = worldX(d.x), z = worldZ(d.z), top = d.lv + Math.max(0, d.h);
    for (const ox of [-0.5, 0.5]) for (const oz of [-0.5, 0.5]) _fp.push([x + ox, top, z + oz]);
  }
  for (const c of creatures) { const p = c.mesh.position; _fp.push([p.x, p.y + MARGIN.head, p.z]); }
}
// 集めた点を囲む箱の真ん中を、注視点 _fc にする
function centerPoints() {
  const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
  for (const p of _fp) for (let k = 0; k < 3; k++) { lo[k] = Math.min(lo[k], p[k]); hi[k] = Math.max(hi[k], p[k]); }
  _fc.set((lo[0] + hi[0]) / 2, (lo[1] + hi[1]) / 2, (lo[2] + hi[2]) / 2);
}
// 上の窓と下の操作説明を除いた、縦に使える範囲 { mid 真ん中, half 幅の半分 }。画面の上端を 1、下端を -1 とする
function freeBand() {
  const H = window.innerHeight, { panel, edge } = MARGIN;
  // 上に窓（レッスン・お題）が出ているときは、その下の部分に収める
  const pan = [$('tutpanel'), $('pzpanel')].find((e) => e && !e.classList.contains('hidden'));
  const top = pan ? pan.getBoundingClientRect().bottom + panel : edge;
  const help = $('help'), bot = help && help.offsetParent ? H - help.getBoundingClientRect().top + panel : edge; // 画面下の操作説明（3行）の上まで
  const yMax = 1 - 2 * top / H, yMin = -(1 - 2 * bot / H);
  return { mid: (yMax + yMin) / 2, half: (yMax - yMin) / 2 };
}
// 盤面の四隅・サイコロ・生き物の点が全部、使える範囲に入る中心と距離。yMid：画面の中心をずらす量（camera.js が setViewOffset でずらす）
export function fitView(yaw, pitch) {
  collectPoints(); centerPoints();
  aim(yaw, pitch);
  const [tanH, tanV] = viewTan(), { mid: yMid, half: yHalf } = freeBand();
  // 全部の点が入る、いちばん近い距離
  let dist = 4;
  for (const [x, y, z] of _fp) {
    const p = seenFrom(_fc, x, y, z);
    // カメラからの奥行き = dist - p.z。|p.x| <= tanH*side*(dist-p.z), |p.y - yMid*tanV*(dist-p.z)| <= yHalf*tanV*(dist-p.z)
    dist = Math.max(dist, Math.abs(p.x) / (tanH * MARGIN.side) + p.z, Math.abs(p.y) / (tanV * yHalf) + p.z);
  }
  return { center: _fc, dist, yMid };
}
