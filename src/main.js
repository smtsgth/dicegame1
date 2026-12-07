import * as THREE from '../vendor/three.module.min.js';

// ---------------------------------------------------------------------------
// 定数
// ---------------------------------------------------------------------------
const ROLL_TIME = 0.2;     // サイコロが転がる時間(秒)
const SLIDE_TIME = 0.18;   // 床から押したときのスライド時間
const WALK_TIME = 0.16;    // モフの1マス移動時間
const SINK_TIME = 5.0;     // 沈み切るまでの時間
const RISE_TIME = 2.0;     // 湧き出す時間
const GAMEOVER_FILL = 0.8; // 盤面がこの割合埋まるとゲームオーバー

// 方角: 0=北(-z) 1=東(+x) 2=南(+z) 3=西(-x)
const DIRS = [[0, -1], [1, 0], [0, 1], [-1, 0]];

// サイコロのローカル面法線と目（向かい合う面の和は7）
const FACES = [
  { n: new THREE.Vector3(1, 0, 0), v: 3 },
  { n: new THREE.Vector3(-1, 0, 0), v: 4 },
  { n: new THREE.Vector3(0, 1, 0), v: 1 },
  { n: new THREE.Vector3(0, -1, 0), v: 6 },
  { n: new THREE.Vector3(0, 0, 1), v: 2 },
  { n: new THREE.Vector3(0, 0, -1), v: 5 },
];
const FACE_ORDER = [3, 4, 1, 6, 2, 5]; // BoxGeometry の面順 (+x,-x,+y,-y,+z,-z)

const PIP_COLORS = { 1: '#e2403a', 2: '#f08a24', 3: '#d7b20f', 4: '#3aa856', 5: '#2f7fd6', 6: '#8a4fd0' };

// ---------------------------------------------------------------------------
// レンダラー・シーン
// ---------------------------------------------------------------------------
const app = document.getElementById('app');
const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.outputColorSpace = THREE.SRGBColorSpace;
app.appendChild(renderer.domElement);

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x9fd4f0);
scene.fog = new THREE.Fog(0x9fd4f0, 40, 110);

const camera = new THREE.PerspectiveCamera(45, window.innerWidth / window.innerHeight, 0.1, 300);

scene.add(new THREE.HemisphereLight(0xfff6e8, 0x6a7a99, 1.4));
const sun = new THREE.DirectionalLight(0xffffff, 2.0);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
sun.shadow.camera.left = -20; sun.shadow.camera.right = 20;
sun.shadow.camera.top = 20; sun.shadow.camera.bottom = -20;
sun.shadow.camera.near = 1; sun.shadow.camera.far = 80;
sun.shadow.bias = -0.0008;
scene.add(sun, sun.target);

// ---------------------------------------------------------------------------
// サイコロのテクスチャ（3x2 アトラス）
// ---------------------------------------------------------------------------
function makeDiceAtlas() {
  const S = 256;
  const c = document.createElement('canvas');
  c.width = S * 3; c.height = S * 2;
  const g = c.getContext('2d');
  const P = {
    1: [[.5, .5]],
    2: [[.27, .27], [.73, .73]],
    3: [[.25, .25], [.5, .5], [.75, .75]],
    4: [[.27, .27], [.73, .27], [.27, .73], [.73, .73]],
    5: [[.25, .25], [.75, .25], [.5, .5], [.25, .75], [.75, .75]],
    6: [[.27, .24], [.73, .24], [.27, .5], [.73, .5], [.27, .76], [.73, .76]],
  };
  for (let v = 1; v <= 6; v++) {
    const ox = ((v - 1) % 3) * S, oy = Math.floor((v - 1) / 3) * S;
    g.fillStyle = '#c9c1b2';
    g.fillRect(ox, oy, S, S);
    const r = 40, m = 8;
    g.fillStyle = '#fbf7ee';
    g.beginPath();
    g.roundRect(ox + m, oy + m, S - m * 2, S - m * 2, r);
    g.fill();
    const grd = g.createRadialGradient(ox + S / 2, oy + S / 2, S * .2, ox + S / 2, oy + S / 2, S * .7);
    grd.addColorStop(0, 'rgba(255,255,255,0)'); grd.addColorStop(1, 'rgba(160,150,130,.25)');
    g.fillStyle = grd; g.fillRect(ox, oy, S, S);
    const pr = v === 1 ? S * 0.15 : S * 0.085;
    for (const [px, py] of P[v]) {
      g.fillStyle = PIP_COLORS[v];
      g.beginPath(); g.arc(ox + px * S, oy + py * S, pr, 0, Math.PI * 2); g.fill();
      g.fillStyle = 'rgba(255,255,255,.35)';
      g.beginPath(); g.arc(ox + px * S - pr * .3, oy + py * S - pr * .3, pr * .3, 0, Math.PI * 2); g.fill();
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = renderer.capabilities.getMaxAnisotropy();
  return tex;
}

function makeDiceGeometry() {
  const geo = new THREE.BoxGeometry(0.96, 0.96, 0.96);
  const uv = geo.attributes.uv;
  for (let f = 0; f < 6; f++) {
    const v = FACE_ORDER[f];
    const col = (v - 1) % 3, row = Math.floor((v - 1) / 3);
    for (let i = 0; i < 4; i++) {
      const idx = f * 4 + i;
      const u0 = uv.getX(idx), v0 = uv.getY(idx);
      uv.setXY(idx, (col + u0) / 3, (1 - row + v0) / 2);
    }
  }
  return geo;
}

const diceGeo = makeDiceGeometry();
const diceMat = new THREE.MeshStandardMaterial({ map: makeDiceAtlas(), roughness: 0.45, metalness: 0.0 });

// ---------------------------------------------------------------------------
// モフ（サイコロに乗れる生き物）
// ---------------------------------------------------------------------------
function makeMofu() {
  const g = new THREE.Group();
  const body = new THREE.Group();
  g.add(body);
  const fur = new THREE.MeshStandardMaterial({ color: 0xfff4dc, roughness: 0.9 });
  const pink = new THREE.MeshStandardMaterial({ color: 0xffa9c2, roughness: 0.8 });
  const dark = new THREE.MeshStandardMaterial({ color: 0x22202a, roughness: 0.3 });
  const white = new THREE.MeshBasicMaterial({ color: 0xffffff });
  const orange = new THREE.MeshStandardMaterial({ color: 0xf5a54a, roughness: 0.7 });

  const torso = new THREE.Mesh(new THREE.SphereGeometry(0.3, 32, 24), fur);
  torso.scale.set(1, 0.92, 1); torso.position.y = 0.3; torso.castShadow = true;
  body.add(torso);
  // ふわふわの毛束
  for (let i = 0; i < 6; i++) {
    const a = Math.PI * (1.05 + (i / 5) * 0.9); // 背中側だけ（顔を隠さない）
    const tuft = new THREE.Mesh(new THREE.SphereGeometry(0.085, 12, 10), fur);
    tuft.position.set(Math.cos(a) * 0.25, 0.4 + Math.sin(i * 1.7) * 0.05, Math.sin(a) * 0.25);
    tuft.castShadow = true;
    body.add(tuft);
  }
  const topTuft = new THREE.Mesh(new THREE.ConeGeometry(0.06, 0.16, 10), fur);
  topTuft.position.set(0, 0.63, 0.02); topTuft.rotation.x = 0.4; body.add(topTuft);
  // 耳
  for (const s of [-1, 1]) {
    const ear = new THREE.Mesh(new THREE.CapsuleGeometry(0.06, 0.16, 6, 12), fur);
    ear.position.set(s * 0.17, 0.62, -0.02); ear.rotation.z = -s * 0.45; ear.castShadow = true;
    const inner = new THREE.Mesh(new THREE.CapsuleGeometry(0.035, 0.1, 6, 10), pink);
    inner.position.set(0, 0.01, 0.035); ear.add(inner);
    body.add(ear);
    // 目
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.058, 16, 12), dark);
    eye.scale.set(0.85, 1.1, 0.6); eye.position.set(s * 0.1, 0.37, 0.265); body.add(eye);
    const hl = new THREE.Mesh(new THREE.SphereGeometry(0.015, 8, 6), white);
    hl.position.set(s * 0.1 + 0.017, 0.395, 0.295); body.add(hl);
    // ほっぺ
    const cheek = new THREE.Mesh(new THREE.SphereGeometry(0.045, 12, 8), pink);
    cheek.scale.set(1, 0.6, 0.4); cheek.position.set(s * 0.19, 0.3, 0.23); body.add(cheek);
    // 足
    const foot = new THREE.Mesh(new THREE.SphereGeometry(0.075, 12, 8), orange);
    foot.scale.set(1, 0.55, 1.3); foot.position.set(s * 0.12, 0.03, 0.06); foot.castShadow = true;
    g.add(foot);
    foot.name = s < 0 ? 'footL' : 'footR';
  }
  // 口
  const mouth = new THREE.Mesh(new THREE.TorusGeometry(0.025, 0.008, 6, 12, Math.PI), dark);
  mouth.position.set(0, 0.31, 0.285); mouth.rotation.z = Math.PI; body.add(mouth);
  // しっぽ
  const tail = new THREE.Mesh(new THREE.SphereGeometry(0.08, 12, 10), fur);
  tail.position.set(0, 0.2, -0.3); body.add(tail);
  g.userData.body = body;
  g.scale.setScalar(1.15);
  return g;
}

// ---------------------------------------------------------------------------
// 効果音（WebAudio の簡易シンセ）
// ---------------------------------------------------------------------------
let actx = null;
function sfx(freq, dur = 0.08, type = 'square', vol = 0.05, slide = 0) {
  try {
    if (!actx) actx = new (window.AudioContext || window.webkitAudioContext)();
    const o = actx.createOscillator(), gn = actx.createGain();
    o.type = type; o.frequency.value = freq;
    if (slide) o.frequency.exponentialRampToValueAtTime(freq * slide, actx.currentTime + dur);
    gn.gain.setValueAtTime(vol, actx.currentTime);
    gn.gain.exponentialRampToValueAtTime(0.0001, actx.currentTime + dur);
    o.connect(gn).connect(actx.destination);
    o.start(); o.stop(actx.currentTime + dur);
  } catch (e) { /* 音が出せない環境は無視 */ }
}

// ---------------------------------------------------------------------------
// ゲーム状態
// ---------------------------------------------------------------------------
let N = 24;
let grid = [];         // N*N, Die | null
let dice = new Set();
let diceMesh = null;
let boardGroup = null;
let mofu = null;
let state = 'title';   // title | play | pause | over
let stats = null;
let spawnTimer = 0;

const player = { x: 0, z: 0, facing: 2, anim: null, ride: null };
const cam = { yawIndex: 0, yaw: 0, dist: 13, pitch: 0.95, target: new THREE.Vector3() };

const idx = (x, z) => z * N + x;
const inBounds = (x, z) => x >= 0 && z >= 0 && x < N && z < N;
const at = (x, z) => (inBounds(x, z) ? grid[idx(x, z)] : null);
const worldX = (x) => x - N / 2 + 0.5;
const worldZ = (z) => z - N / 2 + 0.5;

const _v = new THREE.Vector3();
function topValue(q) {
  for (const f of FACES) { _v.copy(f.n).applyQuaternion(q); if (_v.y > 0.5) return f.v; }
  return 1;
}
function faceToward(q, dx, dz) {
  for (const f of FACES) {
    _v.copy(f.n).applyQuaternion(q);
    if (_v.x * dx + _v.z * dz > 0.5) return f.v;
  }
  return 0;
}
const _m = new THREE.Matrix4();
function snapQuat(q) {
  _m.makeRotationFromQuaternion(q);
  const e = _m.elements;
  for (let i = 0; i < 16; i++) e[i] = Math.round(e[i]);
  q.setFromRotationMatrix(_m).normalize();
  return q;
}
function randomQuat() {
  const q = new THREE.Quaternion();
  const ax = [new THREE.Vector3(1, 0, 0), new THREE.Vector3(0, 1, 0), new THREE.Vector3(0, 0, 1)];
  const r = new THREE.Quaternion();
  for (let i = 0; i < 8; i++) {
    r.setFromAxisAngle(ax[Math.floor(Math.random() * 3)], (Math.PI / 2) * (1 + Math.floor(Math.random() * 3)));
    q.premultiply(r);
  }
  return snapQuat(q);
}

let dieId = 0;
function createDie(x, z, h = 1, st = 'normal') {
  const d = { id: dieId++, x, z, q: randomQuat(), h, state: st, anim: null, chain: 0, top: 1 };
  d.top = topValue(d.q);
  grid[idx(x, z)] = d;
  dice.add(d);
  return d;
}
function removeDie(d) {
  if (grid[idx(d.x, d.z)] === d) grid[idx(d.x, d.z)] = null;
  dice.delete(d);
}

// ---------------------------------------------------------------------------
// 盤面構築
// ---------------------------------------------------------------------------
function buildBoard(size, density) {
  N = size;
  if (boardGroup) scene.remove(boardGroup);
  if (diceMesh) { scene.remove(diceMesh); diceMesh.dispose(); }
  boardGroup = new THREE.Group();
  scene.add(boardGroup);

  // 床（市松模様）
  const tc = document.createElement('canvas');
  tc.width = tc.height = 128;
  const tg = tc.getContext('2d');
  const cols = ['#7cc07a', '#6fb46e'];
  for (let i = 0; i < 2; i++) for (let j = 0; j < 2; j++) {
    tg.fillStyle = cols[(i + j) % 2]; tg.fillRect(i * 64, j * 64, 64, 64);
  }
  tg.strokeStyle = 'rgba(0,0,0,.08)'; tg.lineWidth = 2;
  for (let i = 0; i <= 2; i++) { tg.strokeRect(0, 0, 64 * i, 64 * i); }
  const floorTex = new THREE.CanvasTexture(tc);
  floorTex.colorSpace = THREE.SRGBColorSpace;
  floorTex.wrapS = floorTex.wrapT = THREE.RepeatWrapping;
  floorTex.repeat.set(N / 2, N / 2);
  floorTex.magFilter = THREE.NearestFilter;
  floorTex.anisotropy = renderer.capabilities.getMaxAnisotropy();
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(N, N),
    new THREE.MeshStandardMaterial({ map: floorTex, roughness: 0.95 }));
  floor.rotation.x = -Math.PI / 2;
  floor.receiveShadow = true;
  boardGroup.add(floor);

  // 台座と枠
  const baseMat = new THREE.MeshStandardMaterial({ color: 0x8a6a4a, roughness: 0.9 });
  const base = new THREE.Mesh(new THREE.BoxGeometry(N + 1.2, 1.2, N + 1.2), baseMat);
  base.position.y = -0.61; base.receiveShadow = true;
  boardGroup.add(base);
  const rimMat = new THREE.MeshStandardMaterial({ color: 0xb8875a, roughness: 0.7 });
  for (const [w, d, x, z] of [[N + 1.2, 0.6, 0, -N / 2 - 0.3], [N + 1.2, 0.6, 0, N / 2 + 0.3],
    [0.6, N, -N / 2 - 0.3, 0], [0.6, N, N / 2 + 0.3, 0]]) {
    const rim = new THREE.Mesh(new THREE.BoxGeometry(w, 0.25, d), rimMat);
    rim.position.set(x, 0.12, z); rim.castShadow = rim.receiveShadow = true;
    boardGroup.add(rim);
  }
  // 遠景の地面
  const ground = new THREE.Mesh(new THREE.CircleGeometry(200, 48),
    new THREE.MeshStandardMaterial({ color: 0x6aa86a, roughness: 1 }));
  ground.rotation.x = -Math.PI / 2; ground.position.y = -1.2; ground.receiveShadow = true;
  boardGroup.add(ground);

  diceMesh = new THREE.InstancedMesh(diceGeo, diceMat, N * N);
  diceMesh.castShadow = true; diceMesh.receiveShadow = true;
  diceMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  diceMesh.setColorAt(0, new THREE.Color(1, 1, 1));
  diceMesh.frustumCulled = false;
  scene.add(diceMesh);

  grid = new Array(N * N).fill(null);
  dice = new Set();

  if (!mofu) { mofu = makeMofu(); scene.add(mofu); }
  player.x = Math.floor(N / 2); player.z = Math.floor(N / 2);
  player.anim = null; player.ride = null; player.facing = 2;

  // 初期配置：モフの足元には必ずサイコロ
  createDie(player.x, player.z);
  for (let z = 0; z < N; z++) for (let x = 0; x < N; x++) {
    if (at(x, z)) continue;
    if (Math.random() < density) createDie(x, z);
  }
}

// ---------------------------------------------------------------------------
// 消去判定
// ---------------------------------------------------------------------------
function matchable(d) { return d && !d.anim && (d.state === 'normal' || d.state === 'sinking'); }

function neighborsOf(d) {
  const out = [];
  for (const [dx, dz] of DIRS) { const n = at(d.x + dx, d.z + dz); if (n) out.push(n); }
  return out;
}

function floodSameTop(start, v) {
  const seen = new Set([start]);
  const stack = [start];
  while (stack.length) {
    const d = stack.pop();
    for (const n of neighborsOf(d)) {
      if (!seen.has(n) && matchable(n) && n.top === v) { seen.add(n); stack.push(n); }
    }
  }
  return [...seen];
}

function checkMatch(d) {
  if (!d || d.state !== 'normal' || d.anim) return;
  const v = d.top;
  if (v === 1) {
    // 1の目：沈んでいるサイコロに触れると一緒に消える
    const sink = neighborsOf(d).find((n) => n.state === 'sinking' && !n.anim);
    if (sink) startSinking([d], Math.max(1, sink.chain), true);
    return;
  }
  const group = floodSameTop(d, v);
  const sinking = group.filter((g) => g.state === 'sinking');
  const normals = group.filter((g) => g.state === 'normal');
  if (sinking.length > 0) {
    const chain = Math.max(...sinking.map((s) => s.chain)) + 1;
    for (const s of sinking) s.chain = chain;
    startSinking(normals, chain, false, group);
  } else if (normals.length >= v) {
    startSinking(normals, 1, false, group);
  }
}

function startSinking(list, chain, isOneBonus, area = list) {
  if (!list.length) return;
  for (const d of list) { d.state = 'sinking'; d.chain = chain; }
  const v = list[0].top;
  const pts = v * list.length * 10 * chain * (isOneBonus ? 2 : 1);
  stats.score += pts;
  stats.maxChain = Math.max(stats.maxChain, chain);
  // 中心にポップアップ
  let cx = 0, cz = 0;
  for (const d of list) { cx += d.x; cz += d.z; }
  cx /= list.length; cz /= list.length;
  if (chain > 1) popup(cx, cz, `${chain} CHAIN!  +${pts}`, 'chain');
  else popup(cx, cz, isOneBonus ? `ワンボーナス +${pts}` : `+${pts}`);
  const base = [0, 262, 294, 330, 349, 392, 440][v];
  sfx(base * (1 + (chain - 1) * 0.12), 0.25, 'triangle', 0.08, 1.5);
  if (chain > 1) setTimeout(() => sfx(base * 2 * (1 + (chain - 1) * 0.12), 0.2, 'triangle', 0.06, 1.3), 90);

  // 1の目ボーナス：沈み始めたサイコロに隣接する1の目（つながった1の目ごと）
  if (!isOneBonus) {
    const ones = new Set();
    const stack = [];
    for (const d of area) for (const n of neighborsOf(d)) {
      if (n.state === 'normal' && !n.anim && n.top === 1 && !ones.has(n)) { ones.add(n); stack.push(n); }
    }
    while (stack.length) {
      const d = stack.pop();
      for (const n of neighborsOf(d)) {
        if (n.state === 'normal' && !n.anim && n.top === 1 && !ones.has(n)) { ones.add(n); stack.push(n); }
      }
    }
    if (ones.size) startSinking([...ones], chain, true);
  }
}

// ---------------------------------------------------------------------------
// 入力とプレイヤー行動
// ---------------------------------------------------------------------------
const held = new Map(); // screenDir -> timestamp
let shiftHeld = false, shiftToggle = false;

function screenToWorldDir(i) { return (i - cam.yawIndex + 8) % 4; }

function tryMove(screenDir, special) {
  if (state !== 'play' || player.anim) return false;
  const dir = screenToWorldDir(screenDir);
  const [dx, dz] = DIRS[dir];
  const nx = player.x + dx, nz = player.z + dz;
  player.facing = dir;
  if (!inBounds(nx, nz)) return false;
  const here = at(player.x, player.z);
  const there = at(nx, nz);

  if (here) {
    // サイコロの上にいる
    if (there) { startWalk(nx, nz); return true; }
    if (special) { startWalk(nx, nz); sfx(330, 0.12, 'sine', 0.05, 0.5); return true; } // 飛び降り
    if (here.state === 'normal' && !here.anim) { startRoll(here, dir); return true; }
    return false;
  } else {
    // 床にいる
    if (!there) { startWalk(nx, nz); return true; }
    if (special) {
      const bx = nx + dx, bz = nz + dz;
      if (there.state === 'normal' && !there.anim && inBounds(bx, bz) && !at(bx, bz)) {
        startSlide(there, dir); startWalk(nx, nz, SLIDE_TIME); return true;
      }
      return false;
    }
    startWalk(nx, nz); sfx(520, 0.08, 'sine', 0.04, 1.4); // よじ登る
    return true;
  }
}

function startWalk(nx, nz, dur = WALK_TIME) {
  player.anim = { type: 'walk', fx: player.x, fz: player.z, tx: nx, tz: nz, t: 0, dur };
  player.x = nx; player.z = nz;
}

function startRoll(d, dir) {
  const [dx, dz] = DIRS[dir];
  const fx = d.x, fz = d.z;
  grid[idx(fx, fz)] = null;
  d.x += dx; d.z += dz;
  grid[idx(d.x, d.z)] = d;
  const c0 = new THREE.Vector3(worldX(fx), 0.5, worldZ(fz));
  const pivot = c0.clone().add(new THREE.Vector3(dx * 0.5, -0.5, dz * 0.5));
  d.anim = {
    type: 'roll', t: 0, dur: ROLL_TIME, q0: d.q.clone(),
    axis: new THREE.Vector3(dz, 0, -dx), pivot, off: c0.clone().sub(pivot),
  };
  player.x = d.x; player.z = d.z;
  player.anim = { type: 'ride', die: d };
  sfx(180 + Math.random() * 40, 0.07, 'square', 0.035);
}

function startSlide(d, dir) {
  const [dx, dz] = DIRS[dir];
  const fx = d.x, fz = d.z;
  grid[idx(fx, fz)] = null;
  d.x += dx; d.z += dz;
  grid[idx(d.x, d.z)] = d;
  d.anim = { type: 'slide', t: 0, dur: SLIDE_TIME, fx, fz };
  sfx(140, 0.12, 'sawtooth', 0.03);
}

const KEYMAP = {
  ArrowUp: 0, KeyW: 0, ArrowRight: 1, KeyD: 1, ArrowDown: 2, KeyS: 2, ArrowLeft: 3, KeyA: 3,
};
window.addEventListener('keydown', (e) => {
  if (e.key === 'Shift') shiftHeld = true;
  if (e.code in KEYMAP) {
    e.preventDefault();
    const d = KEYMAP[e.code];
    if (!held.has(d)) { held.set(d, performance.now()); tryMove(d, isSpecial()); }
    return;
  }
  if (e.code === 'KeyQ') rotateCam(-1);
  else if (e.code === 'KeyE') rotateCam(1);
  else if (e.code === 'KeyP' || e.code === 'Escape') togglePause();
  else if (e.key === '+' || e.key === '=' || e.code === 'NumpadAdd') zoom(-2);
  else if (e.key === '-' || e.code === 'NumpadSubtract') zoom(2);
});
window.addEventListener('keyup', (e) => {
  if (e.key === 'Shift') shiftHeld = false;
  if (e.code in KEYMAP) held.delete(KEYMAP[e.code]);
});
window.addEventListener('blur', () => { held.clear(); shiftHeld = false; });
window.addEventListener('wheel', (e) => { zoom(Math.sign(e.deltaY) * 1.5); }, { passive: true });

function isSpecial() { return shiftHeld || shiftToggle; }
function rotateCam(s) { cam.yawIndex = (cam.yawIndex + s + 4) % 4; cam.yawTarget = (cam.yawTarget ?? 0) + s * Math.PI / 2; }
cam.yawTarget = 0;
function zoom(d) { cam.dist = THREE.MathUtils.clamp(cam.dist + d, 5, 45); }

// タッチ操作
document.querySelectorAll('#pad [data-dir]').forEach((b) => {
  const d = Number(b.dataset.dir);
  const down = (e) => { e.preventDefault(); held.set(d, performance.now()); tryMove(d, isSpecial()); };
  const up = (e) => { e.preventDefault(); held.delete(d); };
  b.addEventListener('pointerdown', down);
  b.addEventListener('pointerup', up);
  b.addEventListener('pointerleave', up);
  b.addEventListener('pointercancel', up);
});
const shiftBtn = document.getElementById('shiftbtn');
shiftBtn.addEventListener('pointerdown', (e) => {
  e.preventDefault(); shiftToggle = !shiftToggle; shiftBtn.classList.toggle('on', shiftToggle);
});
document.getElementById('rotL').addEventListener('pointerdown', (e) => { e.preventDefault(); rotateCam(-1); });
document.getElementById('rotR').addEventListener('pointerdown', (e) => { e.preventDefault(); rotateCam(1); });
// ピンチズーム
let pinch = null;
renderer.domElement.addEventListener('touchstart', (e) => {
  if (e.touches.length === 2) pinch = Math.hypot(e.touches[0].clientX - e.touches[1].clientX, e.touches[0].clientY - e.touches[1].clientY);
}, { passive: true });
renderer.domElement.addEventListener('touchmove', (e) => {
  if (e.touches.length === 2 && pinch) {
    const d = Math.hypot(e.touches[0].clientX - e.touches[1].clientX, e.touches[0].clientY - e.touches[1].clientY);
    zoom((pinch - d) * 0.05); pinch = d;
  }
}, { passive: true });

// ---------------------------------------------------------------------------
// 更新
// ---------------------------------------------------------------------------
const ease = (t) => t * t * (3 - 2 * t);

function update(dt) {
  if (state !== 'play') return;
  stats.time += dt;
  stats.level = 1 + Math.floor(stats.time / 45);

  // サイコロ湧き
  const rate = 0.25 + (stats.level - 1) * 0.08 + N * N * 0.00012; // 個/秒
  spawnTimer += dt * rate;
  while (spawnTimer >= 1) { spawnTimer -= 1; spawnDie(); }

  // サイコロ更新
  for (const d of [...dice]) {
    if (d.anim) {
      d.anim.t += dt / d.anim.dur;
      if (d.anim.t >= 1) {
        if (d.anim.type === 'roll') {
          const qr = new THREE.Quaternion().setFromAxisAngle(d.anim.axis, Math.PI / 2);
          d.q.copy(qr.multiply(d.anim.q0));
          snapQuat(d.q);
          d.top = topValue(d.q);
        }
        d.anim = null;
        checkMatch(d);
      }
    } else if (d.state === 'sinking') {
      d.h -= dt / SINK_TIME;
      if (d.h <= 0) { removeDie(d); stats.cleared++; }
    } else if (d.state === 'rising') {
      d.h += dt / RISE_TIME;
      if (d.h >= 1) { d.h = 1; d.state = 'normal'; checkMatch(d); }
    }
  }

  // プレイヤー
  const a = player.anim;
  if (a) {
    if (a.type === 'walk') {
      a.t += dt / a.dur;
      if (a.t >= 1) player.anim = null;
    } else if (a.type === 'ride') {
      if (!a.die.anim) player.anim = null;
    }
  }
  if (!player.anim && held.size) {
    // 最後に押された方向を優先
    let best = -1, bt = -1;
    for (const [d, t] of held) if (t > bt) { bt = t; best = d; }
    tryMove(best, isSpecial());
  }

  // ゲームオーバー判定
  let filled = 0;
  for (const d of dice) if (d.state !== 'sinking') filled++;
  stats.fill = filled / (N * N);
  if (stats.fill >= GAMEOVER_FILL) gameOver();
}

function spawnDie() {
  for (let tries = 0; tries < 40; tries++) {
    const x = Math.floor(Math.random() * N), z = Math.floor(Math.random() * N);
    if (at(x, z)) continue;
    if (Math.abs(x - player.x) <= 1 && Math.abs(z - player.z) <= 1) continue;
    createDie(x, z, 0, 'rising');
    return;
  }
}

// ---------------------------------------------------------------------------
// 描画
// ---------------------------------------------------------------------------
const _pos = new THREE.Vector3(), _quat = new THREE.Quaternion(), _scl = new THREE.Vector3(1, 1, 1);
const _mat = new THREE.Matrix4(), _col = new THREE.Color(), _qr = new THREE.Quaternion();

function diePose(d, pos, quat) {
  const a = d.anim;
  if (a && a.type === 'roll') {
    _qr.setFromAxisAngle(a.axis, ease(Math.min(a.t, 1)) * Math.PI / 2);
    quat.copy(_qr).multiply(a.q0);
    pos.copy(a.off).applyQuaternion(_qr).add(a.pivot);
  } else if (a && a.type === 'slide') {
    const t = ease(Math.min(a.t, 1));
    quat.copy(d.q);
    pos.set(THREE.MathUtils.lerp(worldX(a.fx), worldX(d.x), t), 0.5, THREE.MathUtils.lerp(worldZ(a.fz), worldZ(d.z), t));
  } else {
    quat.copy(d.q);
    pos.set(worldX(d.x), d.h - 0.5, worldZ(d.z));
  }
}

function surfaceY(x, z) { const d = at(x, z); return d ? Math.max(0, d.h) : 0; }

let clockT = 0;
function render(dt) {
  clockT += dt;
  // サイコロ
  if (diceMesh) {
    let i = 0;
    for (const d of dice) {
      diePose(d, _pos, _quat);
      _mat.compose(_pos, _quat, _scl);
      diceMesh.setMatrixAt(i, _mat);
      if (d.state === 'sinking') {
        const pulse = 0.5 + 0.5 * Math.sin(clockT * 8 + d.chain);
        _col.setRGB(0.6 + pulse * 0.15, 0.7 + pulse * 0.1, 1.0);
      } else if (d.state === 'rising') {
        _col.setRGB(0.75, 0.75, 0.75);
      } else _col.setRGB(1, 1, 1);
      diceMesh.setColorAt(i, _col);
      i++;
    }
    diceMesh.count = i;
    diceMesh.instanceMatrix.needsUpdate = true;
    if (diceMesh.instanceColor) diceMesh.instanceColor.needsUpdate = true;
  }

  // モフ
  if (mofu && stats) {
    const a = player.anim;
    const body = mofu.userData.body;
    let px, py, pz, hop = 0;
    if (a && a.type === 'walk') {
      const t = ease(Math.min(a.t, 1));
      px = THREE.MathUtils.lerp(worldX(a.fx), worldX(a.tx), t);
      pz = THREE.MathUtils.lerp(worldZ(a.fz), worldZ(a.tz), t);
      const y0 = surfaceY(a.fx, a.fz), y1 = surfaceY(a.tx, a.tz);
      py = THREE.MathUtils.lerp(y0, y1, t) + Math.sin(Math.PI * Math.min(a.t, 1)) * (0.25 + Math.abs(y1 - y0) * 0.4);
      hop = Math.sin(Math.PI * Math.min(a.t, 1));
    } else if (a && a.type === 'ride') {
      diePose(a.die, _pos, _quat);
      px = _pos.x; pz = _pos.z; py = _pos.y + 0.5;
    } else {
      px = worldX(player.x); pz = worldZ(player.z); py = surfaceY(player.x, player.z);
    }
    mofu.position.set(px, py, pz);
    const [fdx, fdz] = DIRS[player.facing];
    const targetYaw = Math.atan2(fdx, fdz);
    let dy = targetYaw - mofu.rotation.y;
    dy = Math.atan2(Math.sin(dy), Math.cos(dy));
    mofu.rotation.y += dy * Math.min(1, dt * 18);
    const breath = 1 + Math.sin(clockT * 3) * 0.03;
    body.scale.set(1 + hop * 0.08, breath * (1 - hop * 0.1), 1 + hop * 0.08);
    body.rotation.x = (a && a.type === 'ride') ? -0.25 : 0;

    // カメラ
    cam.target.lerp(_v.set(px, py, pz), Math.min(1, dt * 6));
  }
  cam.yaw += (cam.yawTarget - cam.yaw) * Math.min(1, dt * 10);
  cam.pitch = THREE.MathUtils.mapLinear(THREE.MathUtils.clamp(cam.dist, 5, 30), 5, 30, 0.62, 1.05);
  const cp = Math.cos(cam.pitch), sp = Math.sin(cam.pitch);
  camera.position.set(
    cam.target.x + Math.sin(cam.yaw) * cp * cam.dist,
    cam.target.y + sp * cam.dist,
    cam.target.z + Math.cos(cam.yaw) * cp * cam.dist,
  );
  camera.lookAt(cam.target.x, cam.target.y + 0.3, cam.target.z);

  // 影はモフ周辺に追従
  const shadowR = THREE.MathUtils.clamp(cam.dist * 1.3, 12, 40);
  const sc = sun.shadow.camera;
  if (sc.right !== shadowR) {
    sc.left = -shadowR; sc.right = shadowR; sc.top = shadowR; sc.bottom = -shadowR; sc.updateProjectionMatrix();
  }
  sun.position.set(cam.target.x + 12, 25, cam.target.z + 8);
  sun.target.position.copy(cam.target);

  renderer.render(scene, camera);
  updateHUD();
}

// ---------------------------------------------------------------------------
// HUD
// ---------------------------------------------------------------------------
const $ = (id) => document.getElementById(id);
const mm = $('minimap'), mmg = mm.getContext('2d');
let hudTick = 0;
function updateHUD() {
  if (!stats) return;
  $('score').textContent = stats.score.toLocaleString();
  $('level').textContent = stats.level;
  $('cleared').textContent = stats.cleared;
  $('maxchain').textContent = stats.maxChain;
  const s = Math.floor(stats.time);
  $('time').textContent = `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
  $('fill').style.width = `${Math.min(100, (stats.fill / GAMEOVER_FILL) * 100)}%`;
  $('fillpct').textContent = `${Math.round(stats.fill * 100)}%`;

  // 次の上面コンパス
  const here = at(player.x, player.z);
  const comp = $('compass');
  const ids = ['cf-up', 'cf-right', 'cf-down', 'cf-left'];
  if (here && here.state === 'normal' && !here.anim) {
    comp.classList.remove('off');
    $('cf-top').textContent = here.top; $('cf-top').style.color = PIP_COLORS[here.top];
    for (let i = 0; i < 4; i++) {
      const [dx, dz] = DIRS[screenToWorldDir(i)];
      const v = faceToward(here.q, -dx, -dz);
      const el = $(ids[i]); el.textContent = v; el.style.color = PIP_COLORS[v];
    }
  } else {
    comp.classList.add('off');
    for (const id of [...ids, 'cf-top']) $(id).textContent = '';
  }

  // ミニマップ（数フレームに一度）
  if ((hudTick++ & 3) !== 0) return;
  const W = mm.width, pad = 6, cs = (W - pad * 2) / N;
  mmg.clearRect(0, 0, W, W);
  mmg.save();
  mmg.translate(W / 2, W / 2);
  mmg.rotate(cam.yawIndex * Math.PI / 2); // 画面の上＝カメラ前方
  mmg.translate(-W / 2, -W / 2);
  mmg.fillStyle = '#3f6b45';
  mmg.fillRect(pad, pad, cs * N, cs * N);
  for (const d of dice) {
    mmg.globalAlpha = d.state === 'sinking' ? 0.35 + d.h * 0.4 : d.state === 'rising' ? 0.45 : 1;
    mmg.fillStyle = PIP_COLORS[d.top];
    mmg.fillRect(pad + d.x * cs + 0.5, pad + d.z * cs + 0.5, cs - 1, cs - 1);
  }
  mmg.globalAlpha = 1;
  mmg.fillStyle = '#fff'; mmg.strokeStyle = '#000'; mmg.lineWidth = 1.5;
  mmg.beginPath();
  mmg.arc(pad + (player.x + 0.5) * cs, pad + (player.z + 0.5) * cs, Math.max(3, cs * 0.6), 0, Math.PI * 2);
  mmg.fill(); mmg.stroke();
  mmg.restore();
}

function popup(cx, cz, text, cls = '') {
  const p = new THREE.Vector3(worldX(cx), 1.4, worldZ(cz)).project(camera);
  if (p.z > 1) return;
  const el = document.createElement('div');
  el.className = `popup ${cls}`;
  el.textContent = text;
  el.style.left = `${(p.x * 0.5 + 0.5) * window.innerWidth}px`;
  el.style.top = `${(-p.y * 0.5 + 0.5) * window.innerHeight}px`;
  $('popups').appendChild(el);
  setTimeout(() => el.remove(), 1300);
}

// ---------------------------------------------------------------------------
// 画面遷移
// ---------------------------------------------------------------------------
let lastSize = 24, lastDens = 0.25;
function startGame(size, dens) {
  lastSize = size; lastDens = dens;
  buildBoard(size, dens);
  stats = { score: 0, cleared: 0, maxChain: 0, time: 0, level: 1, fill: 0 };
  spawnTimer = 0;
  cam.yawIndex = 0; cam.yaw = cam.yawTarget = 0; cam.dist = 13;
  cam.target.set(worldX(player.x), 1, worldZ(player.z));
  state = 'play';
  $('title').classList.add('hidden');
  $('over').classList.add('hidden');
  $('pause').classList.add('hidden');
  $('hud').classList.remove('hidden');
}
function gameOver() {
  state = 'over';
  sfx(220, 0.6, 'sawtooth', 0.06, 0.4);
  $('fscore').textContent = stats.score.toLocaleString();
  const s = Math.floor(stats.time);
  $('fdetail').textContent = `${N}×${N}　消した数 ${stats.cleared}　最大チェイン ${stats.maxChain}　${Math.floor(s / 60)}分${s % 60}秒`;
  $('over').classList.remove('hidden');
}
function togglePause() {
  if (state === 'play') { state = 'pause'; $('pause').classList.remove('hidden'); held.clear(); }
  else if (state === 'pause') { state = 'play'; $('pause').classList.add('hidden'); }
}
function toTitle() {
  state = 'title';
  $('over').classList.add('hidden'); $('pause').classList.add('hidden');
  $('hud').classList.add('hidden'); $('title').classList.remove('hidden');
}

const sizeIn = $('size'), densIn = $('dens');
sizeIn.addEventListener('input', () => { $('sizeval').textContent = `${sizeIn.value} × ${sizeIn.value}`; });
densIn.addEventListener('input', () => { $('densval').textContent = `${densIn.value}%`; });
$('startbtn').addEventListener('click', () => startGame(Number(sizeIn.value), Number(densIn.value) / 100));
$('retrybtn').addEventListener('click', () => startGame(lastSize, lastDens));
$('titlebtn').addEventListener('click', toTitle);
$('resumebtn').addEventListener('click', togglePause);
$('quitbtn').addEventListener('click', toTitle);

window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
});

// タイトル画面の背景用にデモ盤面を作る
buildBoard(24, 0.35);
stats = null;
cam.target.set(0, 0, 0); cam.dist = 22;

let last = performance.now();
function loop(now) {
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  if (state === 'title') { cam.yawTarget += dt * 0.15; }
  update(dt);
  render(dt);
  requestAnimationFrame(loop);
}
requestAnimationFrame(loop);

// デバッグ・テスト用
window.__game = { get state() { return state; }, get stats() { return stats; }, player, at, get N() { return N; }, dice: () => dice, tryMove, startGame, createDie, removeDie, checkMatch, topValue, faceToward, screenToWorldDir };
