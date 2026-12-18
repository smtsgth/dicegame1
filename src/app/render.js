// 描画：サイコロ・生き物・空中技・魂の位置と向きを決めて描く
import * as THREE from '../../vendor/three.module.min.js';
import { DIRS, PIP_COLORS } from '../game/constants.js';
import { rand } from '../game/rng.js';
import { settings } from '../game/settings.js';
import { at, creatures, dice, surfaceY, worldX, worldZ } from '../game/board.js';
import { startTricks } from '../game/tricks.js';
import { G } from './state.js';
import { TOUCH, audio, cam, camera, diceGeo, diceMat, fx, renderer, scene, sun } from './core.js';
import { HOLD_Y } from './actions.js';
import { fitMode, fitView, updateMarker } from './input.js';
import { ease } from './update.js';
import { popup, updateHUD } from './hud.js';
import { ghostY } from './puzzle-mode.js';

const _v = new THREE.Vector3();
const _pos = new THREE.Vector3(), _quat = new THREE.Quaternion();
const _col = new THREE.Color(), _v2 = new THREE.Vector3(), _qr = new THREE.Quaternion(), _qt = new THREE.Quaternion(), _white = new THREE.Color(1, 1, 1);
const _pipCols = Object.fromEntries(Object.entries(PIP_COLORS).map(([k, v]) => [k, new THREE.Color(v)]));

// 位置と向きを求め、拡大率を返す
export function diePose(d, pos, quat) {
  const a = d.anim;
  if (a && a.type === 'held') {
    // 持ち上げる途中は隣のマスから頭の上へ、その後は生き物の頭の上
    const m = a.by.mesh.position, k = ease(Math.min(a.t, 1));
    _v2.set(m.x, m.y + HOLD_Y + 0.35, m.z);
    pos.lerpVectors(a.p0, _v2, k);
    pos.y += Math.sin(Math.PI * k) * 0.3;
    quat.copy(d.q);
    return 1 - 0.2 * k;
  }
  if (a && a.type === 'flip') {
    const k = Math.min(a.t, 1);
    _qr.setFromAxisAngle(a.axis, ease(k) * a.angle);
    if (a.twist) _qr.multiply(_qt.setFromAxisAngle(a.twAxis, ease(k) * a.twist));
    quat.copy(_qr).multiply(a.q0);
    pos.lerpVectors(a.p0, a.p1, k);
    pos.y += Math.sin(Math.PI * k) * a.arc;
    return 1;
  }
  if (a && a.type === 'fall') {
    const k = Math.min(a.t, 1);
    quat.copy(d.q);
    pos.set(worldX(d.x), THREE.MathUtils.lerp(a.y0, d.lv + 0.5, k * k), worldZ(d.z));
    return 1;
  }
  if (d.lv > 0 && d.state === 'sinking') {
    // 積んだ上のサイコロは縮みながら消える
    const sc = Math.max(0.02, d.h);
    quat.copy(d.q);
    pos.set(worldX(d.x), d.lv + sc * 0.5, worldZ(d.z));
    return sc;
  }
  if (a && a.type === 'roll') {
    _qr.setFromAxisAngle(a.axis, ease(Math.min(a.t, 1)) * Math.PI / 2);
    quat.copy(_qr).multiply(a.q0);
    pos.copy(a.off).applyQuaternion(_qr).add(a.pivot);
    return 1;
  } else if (a && a.type === 'slide') {
    const k = Math.min(a.t, 1), t = a.dist > 1 ? 1 - Math.pow(1 - k, 2) : ease(k);
    quat.copy(d.q);
    pos.set(THREE.MathUtils.lerp(worldX(a.fx), worldX(d.x), t), d.lv + 0.5, THREE.MathUtils.lerp(worldZ(a.fz), worldZ(d.z), t));
    if (a.dist > 1 && k < 1 && Math.random() < 0.25) fx.spark(pos.x, 0.05, pos.z, 0, 0.6, 0, 0xf2ead8, 0.3, 0.4, 0);
  } else {
    quat.copy(d.q);
    pos.set(worldX(d.x), d.lv + d.h - 0.5, worldZ(d.z));
  }
  return 1;
}
const visY = (x, z) => (at(x, z) ? surfaceY(x, z) : ghostY(x, z)); // 見た目の足元（お題の消えかけのサイコロも含む）

export function makeDiceMesh(cap) {
  if (G.diceMesh) { scene.remove(G.diceMesh); G.diceMesh.dispose(); }
  G.diceMesh = new THREE.InstancedMesh(diceGeo, diceMat, cap);
  G.diceMesh.castShadow = true; G.diceMesh.receiveShadow = true;
  G.diceMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  G.diceMesh.setColorAt(0, new THREE.Color(1, 1, 1));
  G.diceMesh.instanceColor.setUsage(THREE.DynamicDrawUsage);
  G.diceMesh.frustumCulled = false;
  G.diceMesh.userData.cap = cap;
  scene.add(G.diceMesh);
}

// 影を落とす物の深さを描く材質を、物の種類（インスタンス描画か・色を持つか・面の向き）ごとに分けて渡す。
// three.js はふつう1つの材質を全部の物に使い回すので、インスタンス描画の物と普通の物が交互に来るたびに
// シェーダーを選び直していた。中身は three.js の既定（RGBA に深さを詰める MeshDepthMaterial）と同じなので、影は変わらない
const _depthMats = new Map(), _shadowSeen = new WeakSet();
let shadowTick = 0;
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

let clockT = 0;
// サイコロ全部を 1 つの InstancedMesh に書き出す（変わった所だけ GPU へ送る）
function updateDiceMesh(dt) {
  if (G.diceMesh) {
    let i = 0;
    // 行列と色は配列へ直接書く（Matrix4.compose と同じ式。大きさは3方向とも同じ）
    // 前のフレームと位置・向き・大きさ・色が同じサイコロは書かず、変わった所だけを GPU へ送る
    const mesh = G.diceMesh, ud = mesh.userData;
    const ma = mesh.instanceMatrix.array, ca = mesh.instanceColor.array;
    if (!ud.prev || ud.prev.length < ud.cap * 11) ud.prev = new Float64Array(ud.cap * 11).fill(NaN);
    const pv = ud.prev;
    const im = mesh.instanceMatrix, ic = mesh.instanceColor;
    im.clearUpdateRanges(); ic.clearUpdateRanges();
    let runS = -1, runE = -1; // 送る範囲（変わったサイコロの番号。近いものはまとめる）
    const flush = () => { if (runS >= 0) { im.addUpdateRange(runS * 16, (runE - runS + 1) * 16); ic.addUpdateRange(runS * 3, (runE - runS + 1) * 3); } };
    for (const d of dice) {
      let s, x, y, z, w, px, py, pz, cr, cg, cb;
      if (!d.anim && d.state !== 'sinking') {
        // 止まっているサイコロ（ほとんどがこれ）：diePose の最後の場合と同じ式で、関数を通さずに求める
        const q = d.q;
        x = q.x; y = q.y; z = q.z; w = q.w; s = 1;
        px = worldX(d.x); py = d.lv + d.h - 0.5; pz = worldZ(d.z);
        if (d.state === 'rising') { cr = 0.7; cg = 0.72; cb = 0.8; } else { cr = 1; cg = 1; cb = 1; }
      } else {
        s = diePose(d, _pos, _quat);
        if (d.state === 'sinking') {
          const pulse = 0.5 + 0.5 * Math.sin(clockT * 10 + d.x + d.z);
          _col.copy(_pipCols[d.top]).lerp(_white, 0.55).multiplyScalar(1.0 + pulse * 0.35 + Math.min(d.chain, 5) * 0.05);
          if (Math.random() < dt * (settings.fxLevel === 'calm' ? 1 : 3)) fx.rise(new THREE.Vector3(worldX(d.x), d.h, worldZ(d.z)), _pipCols[d.top]);
        } else if (d.state === 'rising') {
          _col.setRGB(0.7, 0.72, 0.8);
        } else _col.setRGB(1, 1, 1);
        x = _quat.x; y = _quat.y; z = _quat.z; w = _quat.w;
        px = _pos.x; py = _pos.y; pz = _pos.z; cr = _col.r; cg = _col.g; cb = _col.b;
      }
      const p = i * 11;
      if (pv[p] !== x || pv[p + 1] !== y || pv[p + 2] !== z || pv[p + 3] !== w || pv[p + 4] !== s || pv[p + 5] !== px || pv[p + 6] !== py || pv[p + 7] !== pz ||
        pv[p + 8] !== cr || pv[p + 9] !== cg || pv[p + 10] !== cb) {
        pv[p] = x; pv[p + 1] = y; pv[p + 2] = z; pv[p + 3] = w; pv[p + 4] = s; pv[p + 5] = px; pv[p + 6] = py; pv[p + 7] = pz;
        pv[p + 8] = cr; pv[p + 9] = cg; pv[p + 10] = cb;
        const x2 = x + x, y2 = y + y, z2 = z + z, xx = x * x2, xy = x * y2, xz = x * z2, yy = y * y2, yz = y * z2, zz = z * z2, wx = w * x2, wy = w * y2, wz = w * z2;
        const o = i * 16;
        ma[o] = (1 - (yy + zz)) * s; ma[o + 1] = (xy + wz) * s; ma[o + 2] = (xz - wy) * s; ma[o + 3] = 0;
        ma[o + 4] = (xy - wz) * s; ma[o + 5] = (1 - (xx + zz)) * s; ma[o + 6] = (yz + wx) * s; ma[o + 7] = 0;
        ma[o + 8] = (xz + wy) * s; ma[o + 9] = (yz - wx) * s; ma[o + 10] = (1 - (xx + yy)) * s; ma[o + 11] = 0;
        ma[o + 12] = px; ma[o + 13] = py; ma[o + 14] = pz; ma[o + 15] = 1;
        ca[i * 3] = cr; ca[i * 3 + 1] = cg; ca[i * 3 + 2] = cb;
        if (runS >= 0 && i - runE > 32) { flush(); runS = -1; }
        if (runS < 0) runS = i;
        runE = i;
      }
      i++;
    }
    flush();
    mesh.count = i;
    if (runS >= 0) { im.needsUpdate = true; ic.needsUpdate = true; }
  }
}

// カメラの向き・距離・揺れを進めて置く。見ている距離を返す
function updateCamera(dt) {
  // カメラ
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

export function render(dt) {
  clockT += dt;
  if (G.diceMesh && dice.size > G.diceMesh.userData.cap) makeDiceMesh(Math.max(dice.size + 64, G.diceMesh.userData.cap * 2));
  updateDiceMesh(dt);

  for (const c of creatures) poseCreature(c, dt);

  const camD = updateCamera(dt);

  const shadowR = THREE.MathUtils.clamp(camD * 1.3, 12, 40);
  const sc = sun.shadow.camera;
  if (sc.right !== shadowR) { sc.left = -shadowR; sc.right = shadowR; sc.top = shadowR; sc.bottom = -shadowR; sc.updateProjectionMatrix(); }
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

// 難しさ L で技を続けて決める（L が上がるほど続ける数も増える）。n を渡すと続ける数はそれで
// 自分の生き物が好きな時に出す空中技（J：Lv.2〜4、Shift+J：大技 Lv.7〜9）。動いている間・持っている間・技の最中は出せない
export function humanTrick(big = false) {
  const c = G.human;
  if (!c || G.state !== 'play' || G.tut || c.anim || c.tricks || c.held || c.faint) return false;
  const L = (big ? 8 : 3) + Math.floor(rand() * 3) - 1;
  startTricks(c, L, big ? 2 : 1);
  return true;
}
const _tq = new THREE.Quaternion(), _te = new THREE.Euler(0, 0, 0, 'YXZ'), _tc = new THREE.Vector3();
const TRICK_CENTER = 0.42; // 回る中心（体のまん中）の高さ
// 今の技の高さ・回転を足す。終わったら null
function applyTrick(c) {
  if (!c.tricks || !c.tricks.length) return null;
  let t = c.trickT;
  for (let i = 0; i < c.tricks.length; i++) {
    const tr = c.tricks[i];
    if (t < 0) return { y: 0, rx: 0, ry: 0, rz: 0, squash: 0 };
    if (t < tr.dur) {
      const k = t / tr.dur, e = k < 0.5 ? 2 * k * k : 1 - 2 * (1 - k) * (1 - k); // 踏み切り・着地はゆっくり、空中ですばやく回る
      if (c.trickShown < i) {
        c.trickShown = i; audio.sfx('jump', 0.8);
        popup(_tc.set(c.mesh.position.x, c.mesh.position.y + 1.6, c.mesh.position.z), `${tr.name}！`, 'chain', c.slotColor);
      }
      return { y: Math.sin(Math.PI * k) * tr.h, rx: (tr.rx || 0) * e, ry: (tr.ry || 0) * e, rz: (tr.rz || 0) * e, squash: k > 0.9 ? (1 - k) * 10 : 0 };
    }
    t -= tr.dur;
    if (t < 0.12) { // 着地してひと呼吸
      if (c.trickLanded !== i) { c.trickLanded = i; audio.sfx('land', 0.5); fx.dust(_tc.copy(c.mesh.position), 6); }
      return { y: 0, rx: 0, ry: 0, rz: 0, squash: 1 - t / 0.12 };
    }
    t -= 0.12;
  }
  return null;
}

// 魂（解けなかったときに体から抜けて昇っていく）
let soul = null;
function makeSoul() {
  const g = new THREE.Group();
  const mat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.8, depthWrite: false });
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.2, 16, 12), mat); head.position.y = 0.12; g.add(head);
  const tail = new THREE.Mesh(new THREE.ConeGeometry(0.17, 0.42, 14), mat); tail.rotation.x = Math.PI; tail.position.y = -0.16; g.add(tail);
  const eyeMat = new THREE.MeshBasicMaterial({ color: 0x5a6a90, transparent: true, opacity: 0.8, depthWrite: false });
  for (const sx of [-1, 1]) { const e = new THREE.Mesh(new THREE.SphereGeometry(0.025, 8, 6), eyeMat); e.position.set(sx * 0.07, 0.16, 0.18); g.add(e); }
  g.userData.mats = [mat, eyeMat];
  g.visible = false; scene.add(g);
  return g;
}
function poseSoul(c) {
  if (!soul) soul = makeSoul();
  const t = c.faint.t - 0.45; // 倒れてから少しして抜け出す
  if (t < 0) { soul.visible = false; return; }
  const k = Math.min(1, t / 2.2);
  soul.visible = k < 1;
  const p = _tc.set(0, TRICK_CENTER, 0).applyQuaternion(c.mesh.quaternion).add(c.mesh.position); // 倒れた体のまん中から
  soul.position.set(p.x + Math.sin(t * 4) * 0.2 * k, p.y + 0.2 + k * 2.0, p.z);
  soul.rotation.set(0, c.yawS + Math.sin(t * 3) * 0.3, Math.sin(t * 4) * 0.25);
  soul.scale.setScalar(1.0 + k * 0.7);
  const op = 0.92 * (k < 0.12 ? k / 0.12 : 1 - Math.max(0, (k - 0.65) / 0.35));
  for (const m of soul.userData.mats) m.opacity = op;
}

// 動き（歩く・跳ぶ・サイコロに乗る・止まる）と喜びの跳ねから、体の置き場所と跳ねの大きさを求める
function creatureSpot(c, dt, a, body) {
  let px, py, pz, hop = 0;
  if (a && a.type === 'move') {
    const k = Math.min(a.t, 1), t = ease(k);
    px = THREE.MathUtils.lerp(worldX(a.fx), worldX(a.tx), t);
    pz = THREE.MathUtils.lerp(worldZ(a.fz), worldZ(a.tz), t);
    const y0 = visY(a.fx, a.fz), y1 = visY(a.tx, a.tz);
    let arc = a.kind === 'jump' ? 1.1 : a.kind === 'jump1' ? 0.8 + Math.max(0, y1 - y0) * 0.3 : a.kind === 'hop' ? 0.35 : 0.25 + Math.abs(y1 - y0) * 0.4;
    if (a.kind === 'jump' || a.kind === 'jump1' || a.kind === 'hop') arc *= c.jumpArc || 1; // CPU の「ジャンプの高さ（見た目）」
    if (a.arcMin) arc = Math.max(arc, a.arcMin); // 間のマスの山や生き物を飛び越える
    py = THREE.MathUtils.lerp(y0, y1, t) + Math.sin(Math.PI * k) * arc;
    hop = Math.sin(Math.PI * k);
    if (a.kind === 'jump') body.rotation.x = Math.sin(Math.PI * 2 * k) * 0.3;
  } else if (a && a.type === 'ride') {
    diePose(a.die, _pos, _quat);
    px = _pos.x; pz = _pos.z; py = _pos.y + 0.5;
    if (a.die.anim && a.die.anim.type === 'flip') py += Math.sin(Math.PI * Math.min(a.die.anim.t, 1)) * 0.45;
  } else {
    px = worldX(c.x); pz = worldZ(c.z);
    // 足元が下がったときは落ちるように追従
    const target = visY(c.x, c.z), cur = c.baseY ?? c.mesh.position.y; // 技で跳んだ分は含めない
    py = target < cur - 0.01 ? Math.max(target, cur - dt * 6) : target;
  }
  // 得点したときに小さく跳ねて喜ぶ
  if (c.cheer > 0) { c.cheer = Math.max(0, c.cheer - dt); if (!a) { const ph = 1 - c.cheer / 0.7; py += Math.abs(Math.sin(ph * Math.PI * 2)) * 0.35 * (1 - ph * 0.6); } }
  return { px, py, pz, hop };
}

function poseCreature(c, dt) {
  const a = c.anim, body = c.mesh.userData.body;
  let px, py, pz, hop = 0;
  ({ px, py, pz, hop } = creatureSpot(c, dt, a, body));
  const [fdx, fdz] = DIRS[c.facing];
  if (c.yawS === undefined) c.yawS = c.mesh.rotation.y;
  let dy = Math.atan2(fdx, fdz) - c.yawS;
  dy = Math.atan2(Math.sin(dy), Math.cos(dy));
  c.yawS += dy * Math.min(1, dt * 18);
  c.baseY = py;
  const tr = applyTrick(c);
  if (c.faint) {
    // 仰向けに倒れる（足元を軸に後ろへ）。体が床に埋まらないよう少し持ち上げる
    const k = Math.min(1, c.faint.t / 0.35), e = k * k * (3 - 2 * k);
    const bounce = c.faint.t > 0.35 && c.faint.t < 0.6 ? Math.sin((c.faint.t - 0.35) / 0.25 * Math.PI) * 0.08 : 0;
    _te.set(-Math.PI / 2 * e, c.yawS, 0); _tq.setFromEuler(_te);
    c.mesh.quaternion.copy(_tq);
    c.mesh.position.set(px, py + 0.32 * e + bounce, pz);
    poseSoul(c);
  } else if (tr) {
    // 体のまん中を中心に回るよう、回した分だけ位置をずらす
    _te.set(tr.rx, c.yawS + tr.ry, tr.rz);
    _tq.setFromEuler(_te);
    _tc.set(0, TRICK_CENTER, 0).applyQuaternion(_tq);
    c.mesh.position.set(px, py + tr.y + TRICK_CENTER - _tc.y, pz);
    c.mesh.position.x -= _tc.x; c.mesh.position.z -= _tc.z;
    c.mesh.quaternion.copy(_tq);
    if (tr.squash > 0) hop = Math.max(hop, tr.squash * 0.8);
  } else {
    c.mesh.position.set(px, py, pz);
    c.mesh.rotation.set(0, c.yawS, 0);
  }
  if (!c.faint && soul && soul.visible && c === creatures[0]) soul.visible = false;
  const breath = 1 + Math.sin(clockT * 3 + c.id) * 0.03;
  body.scale.set(1 + hop * 0.08, breath * (1 - hop * 0.1), 1 + hop * 0.08);
  if (!(a && a.type === 'move' && a.kind === 'jump')) body.rotation.x = (a && a.type === 'ride') ? -0.25 : 0;
  c.label.position.set(px, c.mesh.position.y + 1.15, pz);
}
