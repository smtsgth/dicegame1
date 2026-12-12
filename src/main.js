import * as THREE from '../vendor/three.module.min.js';
import { AudioSys, SONGS, PARTS, PART_NAMES } from './audio.js';
import { FX } from './fx.js';
import * as AIPS from './ai-ps.js'; // CPU の思考ルーチン（PureScript で書いた purs/src/AI.purs をまとめたもの）
import { aiStats, AUTO_DEFAULT, OFF_DEFAULT, AI_LEVELS, AI_PARAM_DEFS, AI_LEVEL_NAMES, resolveAuto, aiTipText } from './ai.js';
import { LESSONS, TUT_SETTINGS } from './tutorial.js';
import { PUZZLES } from './puzzles.js';
import { SPECIES, buildCreature } from './creatures.js';
import { buildScenery } from './scenery.js';

// ---------------------------------------------------------------------------
// 定数
// ---------------------------------------------------------------------------
// 転がし・押し・跳び・歩きの速さ（1.5倍速）
const ACT_SPEED = 1.5;
const ROLL_TIME = 0.2 / ACT_SPEED;
const SLIDE_TIME = 0.18 / ACT_SPEED;
const WALK_TIME = 0.16 / ACT_SPEED;
const JUMP_TIME = 0.34 / ACT_SPEED;
const HOP_TIME = 0.22 / ACT_SPEED;
const SINK_TIME = 1.0;
const RISE_TIME = 0.875;
const endFill = () => settings.endFill / 100; // 盤面がこれだけ埋まると終了
const maxStack = () => settings.maxStack; // サイコロを積める段数（設定）
const FLIP_TIME = 0.46 / ACT_SPEED;     // サイコロごとジャンプの時間

const DIRS = [[0, -1], [1, 0], [0, 1], [-1, 0]];
const FACES = [
  { n: new THREE.Vector3(1, 0, 0), v: 3 },
  { n: new THREE.Vector3(-1, 0, 0), v: 4 },
  { n: new THREE.Vector3(0, 1, 0), v: 1 },
  { n: new THREE.Vector3(0, -1, 0), v: 6 },
  { n: new THREE.Vector3(0, 0, 1), v: 2 },
  { n: new THREE.Vector3(0, 0, -1), v: 5 },
];
const FACE_ORDER = [3, 4, 1, 6, 2, 5];
const PIP_COLORS = { 1: '#e2403a', 2: '#f08a24', 3: '#d7b20f', 4: '#3aa856', 5: '#2f7fd6', 6: '#8a4fd0' };
const MAX_PLAYERS = 32;
const SLOT_COLORS = ['#ff5e7a', '#4fb3ff', '#5ed67a', '#ffc83d', '#b07cff', '#ff8a3d', '#3de0d0', '#ff7ad9',
  '#a3e048', '#7a8cff', '#e0b070', '#ff4d4d', '#40a0a0', '#c070ff', '#90c0ff', '#f0f070',
  // 17人目からは色相をずらして作る
  ...Array.from({ length: 16 }, (_, k) => `hsl(${Math.round((k * 137.5 + 20) % 360)}, ${k % 2 ? 60 : 80}%, ${k % 3 ? 58 : 68}%)`)];

// ---------------------------------------------------------------------------
// レンダラー・シーン
// ---------------------------------------------------------------------------
const app = document.getElementById('app');
const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.outputColorSpace = THREE.SRGBColorSpace;
app.appendChild(renderer.domElement);

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x9fd4f0);
scene.fog = new THREE.Fog(0xcfe6ee, 60, 165);
const camera = new THREE.PerspectiveCamera(45, window.innerWidth / window.innerHeight, 0.1, 400);

scene.add(new THREE.HemisphereLight(0xfff6e8, 0x6a7a99, 1.4));
const sun = new THREE.DirectionalLight(0xffffff, 2.0);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
sun.shadow.camera.near = 1; sun.shadow.camera.far = 80;
sun.shadow.bias = -0.0008;
scene.add(sun, sun.target);

const fx = new FX(scene, renderer.getPixelRatio());
fx.camera = camera;
const audio = new AudioSys();

// ---------------------------------------------------------------------------
// サイコロのテクスチャとジオメトリ
// ---------------------------------------------------------------------------
function makeDiceAtlas() {
  const S = 256;
  const c = document.createElement('canvas');
  c.width = S * 3; c.height = S * 2;
  const g = c.getContext('2d');
  const P = {
    1: [[.5, .5]], 2: [[.27, .27], [.73, .73]], 3: [[.25, .25], [.5, .5], [.75, .75]],
    4: [[.27, .27], [.73, .27], [.27, .73], [.73, .73]],
    5: [[.25, .25], [.75, .25], [.5, .5], [.25, .75], [.75, .75]],
    6: [[.27, .24], [.73, .24], [.27, .5], [.73, .5], [.27, .76], [.73, .76]],
  };
  for (let v = 1; v <= 6; v++) {
    const ox = ((v - 1) % 3) * S, oy = Math.floor((v - 1) / 3) * S;
    g.fillStyle = '#c9c1b2'; g.fillRect(ox, oy, S, S);
    g.fillStyle = '#fbf7ee';
    g.beginPath(); g.roundRect(ox + 8, oy + 8, S - 16, S - 16, 40); g.fill();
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
    const v = FACE_ORDER[f], col = (v - 1) % 3, row = Math.floor((v - 1) / 3);
    for (let i = 0; i < 4; i++) {
      const k = f * 4 + i;
      uv.setXY(k, (col + uv.getX(k)) / 3, (1 - row + uv.getY(k)) / 2);
    }
  }
  return geo;
}
const diceGeo = makeDiceGeometry();
const diceMat = new THREE.MeshStandardMaterial({ map: makeDiceAtlas(), roughness: 0.45 });

// ---------------------------------------------------------------------------
// 状態
// ---------------------------------------------------------------------------
let N = 24;
let grid = [];
let dice = new Set();
let diceMesh = null, boardGroup = null, scenery = null;
let creatures = [];
let human = null;          // 操作中の生き物（観戦時は null）
let followIdx = 0;
let state = 'title';       // title | ready | play | pause | over
const COUNT_STEP = 0.4; // カウントダウン1つの長さ（秒）
let elapsed = 0, readyT = 0, spawnTimer = 0, level = 1, fill = 0;
// ゲームの進み方に関わる乱数（盤面・湧き上がる場所・サイコロの向き・CPU・技など）。xorshift32
// 見た目や音だけの乱数（花火・粒・揺れ・曲選び）は Math.random のまま。分けておくと、種を決めれば同じゲームを再現できる（テスト用）
let rngState = (1 + Math.floor(Math.random() * 0x7ffffffe)) | 0;
function rand() { let s = rngState; s ^= s << 13; s ^= s >>> 17; s ^= s << 5; rngState = s; return (s >>> 0) / 4294967296; }
const seedRandom = (seed) => { rngState = (seed | 0) || 1; };
let shake = 0;
let tut = null; // チュートリアル中の状態
let pz = null; // お題解き中の状態

const settings = {
  size: 24, dens: 25, players: 4, control: 'human', ai: 'normal', time: 180,
  bgm: 'auto', bgmVol: 50, seVol: 80, partVol: { melody: 100, piano: 100, chords: 100, bass: 100, drums: 100 }, species: 0, color: 0, aiSlots: null, quality: 'auto', fxLevel: 'full', jump1H: 2, throwMax: 3, maxStack: 3, climb: 1, pushMax: 1, countdown: 3, chainRate: 1, oneRange: 'link', spawn: 2000, riseTime: 0.875, sinkTime: 1, camFix: false, map: 'small', endFill: 80,
};
try { Object.assign(settings, JSON.parse(localStorage.getItem('korokoro-settings') || '{}')); } catch (e) { /* なし */ }
// 旧％設定からの移行
// CPUの思考ルーチンの選択（JavaScript 版／PureScript 版）はなくなった
delete settings.aiEngine; delete settings.aiEnginePicked;
if (settings.riseSpeed) { settings.riseTime = Math.min(86400, Math.round(2.0 * 1000 / settings.riseSpeed) / 10); delete settings.riseSpeed; }
if (settings.sinkSpeed) { settings.sinkTime = Math.max(0.1, Math.min(86400, Math.round(5.0 * 1000 / settings.sinkSpeed) / 10)); delete settings.sinkSpeed; }
// 湧き上がる・消える速さは 60 秒まで 1/8 秒きざみ、連鎖倍率は 1/32 きざみ（前の保存値もそろえる）
const snap = (v, unit, lo, hi) => Math.max(lo, Math.min(hi, Math.round(Number(v) / unit) * unit));
settings.partVol = { melody: 100, piano: 100, chords: 100, bass: 100, drums: 100, ...(settings.partVol || {}) };
// 初期値の見直し（積める段数3・人数4・湧く速さ2000%・湧き上がり0.875秒・消える速さ1秒）を、前の保存値にも一度だけ当てる
if (!settings.defV2) { Object.assign(settings, { maxStack: 3, players: 4, spawn: 2000, riseTime: RISE_TIME, sinkTime: SINK_TIME }); settings.defV2 = true; }
// 積める・歩いて登れる・押し飛ばせる・1マスジャンプの段数は 10 段まで
settings.maxStack = Math.max(1, Math.min(10, Math.round(settings.maxStack ?? 3)));
settings.climb = Math.max(1, Math.min(10, Math.round(settings.climb ?? 1)));
settings.pushMax = Math.max(1, Math.min(10, Math.round(settings.pushMax ?? 1)));
settings.jump1H = Math.max(1, Math.min(10, Math.round(settings.jump1H ?? 2)));
settings.throwMax = Math.max(1, Math.min(20, Math.round(settings.throwMax ?? 3))); // 投げて届くマス数
settings.riseTime = snap(settings.riseTime ?? RISE_TIME, 0.125, 0, 60);
settings.sinkTime = snap(settings.sinkTime ?? SINK_TIME, 0.125, 0.125, 60);
settings.chainRate = snap(settings.chainRate ?? 1, 1 / 32, 0, 50);
{
  const def = () => ({ preset: settings.ai in AI_LEVELS ? settings.ai : 'normal', ...AI_LEVELS[settings.ai in AI_LEVELS ? settings.ai : 'normal'], auto: [...AUTO_DEFAULT], off: [...OFF_DEFAULT] });
  if (!Array.isArray(settings.aiSlots)) settings.aiSlots = [];
  while (settings.aiSlots.length < MAX_PLAYERS) settings.aiSlots.push(settings.aiSlots.length ? { ...settings.aiSlots[settings.aiSlots.length - 1] } : def());
  settings.players = Math.min(MAX_PLAYERS, settings.players);
  // 新しく増えたCPU設定の項目は、プリセットの値で補う
  for (const sl of settings.aiSlots) for (const d of AI_PARAM_DEFS) if (sl[d.key] === undefined) sl[d.key] = (AI_LEVELS[sl.preset] || AI_LEVELS.normal)[d.key];
  // 頻度・割合の項目の「自動」は無効に（前の版で自動にした保存値も一度だけ外す）
  if (!settings.aiAutoOff) { for (const sl of settings.aiSlots) sl.auto = [...AUTO_DEFAULT]; settings.aiAutoOff = true; }
  for (const sl of settings.aiSlots) if (!Array.isArray(sl.auto)) sl.auto = [...AUTO_DEFAULT];
  // 初期値の「無効」（準備上手・チェイン好き・長連鎖狙い・大きい目の連鎖好き 以外）を、前の保存値にも一度だけ当てる
  if (!settings.aiOffV1) { for (const sl of settings.aiSlots) sl.off = [...OFF_DEFAULT]; settings.aiOffV1 = true; }
  for (const sl of settings.aiSlots) if (!Array.isArray(sl.off)) sl.off = [...OFF_DEFAULT];
}

// ---------------------------------------------------------------------------
// 画質（自動のときはフレームの重さを見て解像度を上げ下げする）
// ---------------------------------------------------------------------------
const QUALITY = {
  high: { pr: 2, shadow: 2048, soft: true, scenery: 'high' },
  medium: { pr: 1.25, shadow: 2048, soft: false, scenery: 'medium' },
  low: { pr: 0.85, shadow: 1024, soft: false, scenery: 'low' },
  auto: { pr: 2, shadow: 2048, soft: false, scenery: 'medium' },
};
const qcfg = () => QUALITY[settings.quality] || QUALITY.auto;
const maxPR = () => Math.min(window.devicePixelRatio || 1, qcfg().pr);
const dynRes = { pr: 0, frames: 0, time: 0, cool: 0 };
function applyQuality() {
  const q = qcfg();
  dynRes.pr = maxPR();
  renderer.setPixelRatio(dynRes.pr);
  renderer.setSize(window.innerWidth, window.innerHeight);
  const type = q.soft ? THREE.PCFSoftShadowMap : THREE.PCFShadowMap;
  if (renderer.shadowMap.type !== type) {
    renderer.shadowMap.type = type;
    scene.traverse((o) => { if (o.material) [].concat(o.material).forEach((m) => { m.needsUpdate = true; }); });
  }
  if (sun.shadow.mapSize.x !== q.shadow) {
    sun.shadow.mapSize.set(q.shadow, q.shadow);
    if (sun.shadow.map) { sun.shadow.map.dispose(); sun.shadow.map = null; }
  }
}
// 自動：1秒ごとに平均フレーム時間を見て、重ければ解像度を下げ、余裕があれば戻す
function autoResolution(realDt) {
  if (settings.quality !== 'auto' || document.hidden) return;
  dynRes.frames++; dynRes.time += realDt;
  if (dynRes.time < 1) return;
  const ms = (dynRes.time / dynRes.frames) * 1000;
  dynRes.frames = 0; dynRes.time = 0;
  if (dynRes.cool > 0) { dynRes.cool--; return; }
  let pr = dynRes.pr;
  if (ms > 22) pr = Math.max(0.6, pr * 0.85);
  else if (ms < 14) pr = Math.min(maxPR(), pr * 1.1);
  if (Math.abs(pr - dynRes.pr) > 0.02) {
    dynRes.pr = pr; dynRes.cool = 1;
    renderer.setPixelRatio(pr);
    renderer.setSize(window.innerWidth, window.innerHeight);
  }
}

const saveSettings = () => { try { localStorage.setItem('korokoro-settings', JSON.stringify(tut ? { ...settings, ...tut.saved } : pz ? { ...settings, ...pz.saved } : settings)); } catch (e) { /* なし */ } };

const cam = { yaw: 0, yawTarget: 0, dist: 13, pitch: 0.95, pitchAdj: 0, target: new THREE.Vector3() };
// 入力方向の基準にする、カメラに一番近い 90° の向き
const camQuadrant = () => ((Math.round(cam.yawTarget / (Math.PI / 2)) % 4) + 4) % 4;

const idx = (x, z) => z * N + x;
const inBounds = (x, z) => x >= 0 && z >= 0 && x < N && z < N;
const EMPTY = [];
const colAt = (x, z) => (inBounds(x, z) ? grid[idx(x, z)] : EMPTY);
// その列の一番上のサイコロ
const at = (x, z) => { const c = colAt(x, z); return c.length ? c[c.length - 1] : null; };
const heightAt = (x, z) => colAt(x, z).length;
const isTop = (d) => at(d.x, d.z) === d;
function placeDie(d, x, z) { const c = grid[idx(x, z)]; d.x = x; d.z = z; d.lv = c.length; c.push(d); }
function liftDie(d) { const c = grid[idx(d.x, d.z)]; const i = c.indexOf(d); if (i >= 0) c.splice(i, 1); }
const worldX = (x) => x - N / 2 + 0.5;
const worldZ = (z) => z - N / 2 + 0.5;
const creatureAt = (x, z, except) => creatures.find((c) => c !== except && c.x === x && c.z === z) || null;

const _v = new THREE.Vector3();
function topValue(q) {
  for (const f of FACES) { _v.copy(f.n).applyQuaternion(q); if (_v.y > 0.5) return f.v; }
  return 1;
}
function faceToward(q, dx, dz) {
  for (const f of FACES) { _v.copy(f.n).applyQuaternion(q); if (_v.x * dx + _v.z * dz > 0.5) return f.v; }
  return 0;
}
function faces(d) {
  return { t: d.top, b: 7 - d.top, n: faceToward(d.q, 0, -1), s: faceToward(d.q, 0, 1), e: faceToward(d.q, 1, 0), w: faceToward(d.q, -1, 0) };
}
const _m = new THREE.Matrix4();
function snapQuat(q) {
  _m.makeRotationFromQuaternion(q);
  const e = _m.elements;
  for (let i = 0; i < 16; i++) e[i] = Math.round(e[i]);
  return q.setFromRotationMatrix(_m).normalize();
}
const AXES = [new THREE.Vector3(1, 0, 0), new THREE.Vector3(0, 1, 0), new THREE.Vector3(0, 0, 1)];
function randomQuat() {
  const q = new THREE.Quaternion(), r = new THREE.Quaternion();
  for (let i = 0; i < 8; i++) {
    r.setFromAxisAngle(AXES[Math.floor(rand() * 3)], (Math.PI / 2) * (1 + Math.floor(rand() * 3)));
    q.premultiply(r);
  }
  return snapQuat(q);
}

let dieId = 0;
function createDie(x, z, h = 1, st = 'normal') {
  const d = { id: dieId++, x, z, lv: 0, q: randomQuat(), h, state: st, anim: null, chain: 0, top: 1, owner: null };
  d.top = topValue(d.q);
  placeDie(d, x, z);
  dice.add(d);
  return d;
}
function removeDie(d) {
  const wasTop = isTop(d);
  liftDie(d);
  dice.delete(d);
  // 積んであったサイコロが消えたら、下のサイコロが顔を出す
  if (wasTop && state === 'play') { const below = at(d.x, d.z); if (below) checkMatch(below); }
}

// AI に渡す盤面の窓口
const G = { grabbable: (c, dir) => grabbable(c, dir), throwTarget: (c, dir) => throwTarget(c, dir), placeTarget: (c, dir) => placeTarget(c, dir), get jumpH() { return Math.max(settings.jump1H, settings.climb) * CLIMB; }, get climbH() { return walkClimb(); }, get pushMax() { return settings.pushMax; }, colAt, at, inBounds, creatureAt, faces, surface: (x, z) => surfaceY(x, z), height: heightAt, get MAX_STACK() { return maxStack(); }, get N() { return N; } };

// ---------------------------------------------------------------------------
// CPU の思考：PureScript で書いた思考ルーチン（src/ai-ps.js。もとは purs/src/AI.purs）で考える
// ---------------------------------------------------------------------------
// 思考ルーチンに渡す盤面（読むだけ）。サイコロは1回の思考の間だけ写しを使い回す（向きの目は使う時に計算）
let psGen = 0; // 考えるたびに1つ増やす。サイコロごとの変換結果（d._ps）がこの思考のものか見分ける
function psWorld(c) {
  const gen = ++psGen;
  // 同じサイコロは1回の思考の中で1度だけ変換する。向き（faces）は使うときに1度だけ求める
  const cv = (d) => {
    if (!d) return null;
    if (d._psGen === gen) return d._ps;
    const o = { id: d.id, x: d.x, z: d.z, lv: d.lv, state: d.state, anim: !!d.anim, top: d.top, h: d.h, chain: d.chain || 0, _f: null, get faces() { return this._f || (this._f = faces(d)); } };
    d._psGen = gen; d._ps = o;
    return o;
  };
  return {
    size: N, at: (x) => (z) => cv(at(x, z)), inBounds: (x) => (z) => inBounds(x, z), height: (x) => (z) => heightAt(x, z), surface: (x) => (z) => surfaceY(x, z),
    colAt: (x) => (z) => colAt(x, z).map(cv), creatureAt: (x) => (z) => !!creatureAt(x, z, c),
    grabbable: (dir) => cv(grabbable(c, dir)), throwTarget: (dir) => throwTarget(c, dir), placeTarget: (dir) => placeTarget(c, dir),
    climbH: G.climbH, jumpH: G.jumpH, pushMax: G.pushMax, maxStack: G.MAX_STACK,
  };
}
const psStats = { think: 0, ms: 0, errors: 0 }; // CPU が考えた回数と時間・エラーの数（テスト用）
function cpuThink(c) {
  try {
    const t0 = performance.now();
    // CPU ごとに覚えておくこと・乱数の種（xorshift32。0 以外）
    if (!c.psCtx) c.psCtx = { seed: (1 + Math.floor(rand() * 0x7ffffffe)) | 0, mind: AIPS.emptyMind, stats: AIPS.emptyStats };
    const res = AIPS.thinkJs(psWorld(c))({ x: c.x, z: c.z, held: c.held ? { id: c.held.id, x: c.held.x, z: c.held.z, lv: c.held.lv, state: c.held.state, anim: !!c.held.anim, top: c.held.top, h: c.held.h, chain: c.held.chain || 0, faces: faces(c.held) } : null })(c.ai)(c.psCtx);
    // 計測は aiStats へ足す
    const st = res.ctx.stats;
    aiStats.think += st.think; aiStats.explore += st.explore;
    for (const { key, n } of AIPS.modesJs(res.ctx)) aiStats.modes[key] = (aiStats.modes[key] || 0) + n;
    c.psCtx = { ...res.ctx, stats: AIPS.emptyStats };
    psStats.think++; psStats.ms += performance.now() - t0;
    return res.move;
  } catch (e) {
    // 万一の時はこの回は動かない（覚えていることは消して、次はやり直す）
    if (psStats.errors++ < 3) console.warn('CPU の思考ルーチンでエラー', e);
    c.psCtx = null;
    return null;
  }
}

// ---------------------------------------------------------------------------
// 名札
// ---------------------------------------------------------------------------
function makeLabel(text, color) {
  const c = document.createElement('canvas');
  c.width = 256; c.height = 72;
  const g = c.getContext('2d');
  g.font = 'bold 40px "Hiragino Maru Gothic ProN","Hiragino Sans","Yu Gothic UI",sans-serif';
  const w = Math.min(240, g.measureText(text).width + 36);
  g.fillStyle = color;
  g.beginPath(); g.roundRect((256 - w) / 2, 8, w, 54, 27); g.fill();
  g.fillStyle = '#fff'; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.lineWidth = 6; g.strokeStyle = 'rgba(0,0,0,.25)';
  g.strokeText(text, 128, 36); g.fillText(text, 128, 36);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, depthTest: false, transparent: true }));
  s.scale.set(1.1, 0.31, 1);
  s.renderOrder = 10;
  return s;
}

// ---------------------------------------------------------------------------
// 盤面構築
// ---------------------------------------------------------------------------
function clearCreatures() {
  for (const c of creatures) { scene.remove(c.mesh); scene.remove(c.label); }
  creatures = [];
}

function buildBoard(size, density, setups) {
  N = size;
  // 広い盤面でも端まで見えるように霧と描画距離を広げる
  scene.fog.near = 60 + Math.max(0, N - 30) * 1.2; scene.fog.far = 165 + Math.max(0, N - 30) * 2.5;
  camera.far = Math.max(400, scene.fog.far + 60); camera.updateProjectionMatrix();
  if (boardGroup) {
    scene.remove(boardGroup);
    // 前の盤面・景色のメモリを解放
    boardGroup.traverse((o) => {
      if (o.geometry) o.geometry.dispose();
      for (const mt of [].concat(o.material || [])) { if (mt.map) mt.map.dispose(); mt.dispose(); }
    });
  }
  if (diceMesh) { scene.remove(diceMesh); diceMesh.dispose(); }
  boardGroup = new THREE.Group();
  scene.add(boardGroup);

  const tc = document.createElement('canvas');
  tc.width = tc.height = 128;
  const tg = tc.getContext('2d');
  const cols = ['#7cc07a', '#6fb46e'];
  for (let i = 0; i < 2; i++) for (let j = 0; j < 2; j++) { tg.fillStyle = cols[(i + j) % 2]; tg.fillRect(i * 64, j * 64, 64, 64); }
  const floorTex = new THREE.CanvasTexture(tc);
  floorTex.colorSpace = THREE.SRGBColorSpace;
  floorTex.wrapS = floorTex.wrapT = THREE.RepeatWrapping;
  floorTex.repeat.set(N / 2, N / 2);
  floorTex.magFilter = THREE.NearestFilter;
  floorTex.anisotropy = renderer.capabilities.getMaxAnisotropy();
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(N, N), new THREE.MeshStandardMaterial({ map: floorTex, roughness: 0.95 }));
  floor.rotation.x = -Math.PI / 2; floor.receiveShadow = true;
  boardGroup.add(floor);

  const base = new THREE.Mesh(new THREE.BoxGeometry(N + 1.2, 1.2, N + 1.2), new THREE.MeshStandardMaterial({ color: 0x8a6a4a, roughness: 0.9 }));
  base.position.y = -0.61; base.receiveShadow = true;
  boardGroup.add(base);
  const rimMat = new THREE.MeshStandardMaterial({ color: 0xb8875a, roughness: 0.7 });
  for (const [w, d, x, z] of [[N + 1.2, 0.6, 0, -N / 2 - 0.3], [N + 1.2, 0.6, 0, N / 2 + 0.3], [0.6, N, -N / 2 - 0.3, 0], [0.6, N, N / 2 + 0.3, 0]]) {
    const rim = new THREE.Mesh(new THREE.BoxGeometry(w, 0.25, d), rimMat);
    rim.position.set(x, 0.12, z); rim.castShadow = rim.receiveShadow = true;
    boardGroup.add(rim);
  }
  // 盤面の外の景色（草・木・花・岩・空）
  scenery = buildScenery(renderer, N, qcfg().scenery);
  boardGroup.add(scenery.group);

  // サイコロの入れ物は小さめに用意し、足りなくなったら大きく作り直す（広い盤面・高く積む設定でも重くならないように）
  makeDiceMesh(N * N * Math.min(2, Math.max(1, maxStack())));

  grid = Array.from({ length: N * N }, () => []);
  dice = new Set();

  clearCreatures();
  const n = setups.length;
  const taken = new Set();
  // 他の生き物と重ならない近くの空きマス
  const freeNear = (x0, z0) => {
    for (let r = 0; r < N; r++) for (let dz = -r; dz <= r; dz++) for (let dx = -r; dx <= r; dx++) {
      if (Math.max(Math.abs(dx), Math.abs(dz)) !== r) continue;
      const x = x0 + dx, z = z0 + dz;
      if (inBounds(x, z) && !taken.has(x + ',' + z)) return [x, z];
    }
    return [x0, z0];
  };
  setups.forEach((s, i) => {
    let x, z;
    if (n === 1) { x = Math.floor(N / 2); z = Math.floor(N / 2); }
    else {
      // 人数が多いときは外側と内側の輪（17人以上は3つの輪）に並べる
      const ring = n > 16 ? [0.34, 0.22, 0.1][i % 3] : n > 8 && i % 2 ? 0.16 : 0.3;
      const a = (i / n) * Math.PI * 2 + Math.PI / 2, r = N * ring;
      x = Math.round(N / 2 - 0.5 + Math.cos(a) * r); z = Math.round(N / 2 - 0.5 + Math.sin(a) * r);
    }
    [x, z] = freeNear(Math.max(0, Math.min(N - 1, x)), Math.max(0, Math.min(N - 1, z)));
    taken.add(x + ',' + z);
    const mesh = buildCreature(s.species, s.color);
    scene.add(mesh);
    const label = makeLabel(s.name, SLOT_COLORS[i]);
    label.visible = n > 1 || s.isAI;
    scene.add(label);
    const c = {
      id: i, name: s.name, slotColor: SLOT_COLORS[i], isAI: s.isAI, species: s.species, color: s.color,
      x, z, facing: 2, anim: null, mesh, label, score: 0, maxChain: 0, cleared: 0, cheer: 0,
      thinkT: 0.5 + rand() * 0.5, yaw: 0, ai: s.ai, aiName: s.aiName,
      rollT: ROLL_TIME * SPECIES[s.species].roll / (s.isAI ? (s.ai?.rollSpeed || 1) : 1), walkT: WALK_TIME * SPECIES[s.species].walk / (s.isAI ? (s.ai?.walkSpeed || 1) : 1), jumpT: JUMP_TIME * SPECIES[s.species].jump / (s.isAI ? (s.ai?.jumpSpeed || 1) : 1),
      jumpSpd: s.isAI ? (s.ai?.jumpSpeed || 1) : 1,
      jumpArc: s.isAI ? (s.ai?.jumpArc || 1) : 1, flipArc: s.isAI ? (s.ai?.flipArc || 1) : 1,
    };
    creatures.push(c);
    if (!at(x, z)) createDie(x, z);
  });
  // 最初から終了ラインに届かないよう、置く数に上限を設ける
  const maxDice = Math.floor(N * N * (endFill() - 0.04));
  let count = dice.size;
  for (let z = 0; z < N; z++) for (let x = 0; x < N; x++) {
    if (count < maxDice && !at(x, z) && rand() < density) { createDie(x, z); count++; }
  }
}

// ---------------------------------------------------------------------------
// 消去判定と得点
// ---------------------------------------------------------------------------
// 積んだサイコロ（2段目以上）は消えない。消えるのは床に置いた1段目だけ
const matchable = (d) => d && !d.anim && d.lv === 0 && (d.state === 'normal' || d.state === 'sinking') && isTop(d);
function neighborsOf(d) {
  const out = [];
  for (const [dx, dz] of DIRS) { const n = at(d.x + dx, d.z + dz); if (n) out.push(n); }
  return out;
}
function floodSameTop(start, v) {
  const seen = new Set([start]), stack = [start];
  while (stack.length) {
    const d = stack.pop();
    for (const n of neighborsOf(d)) if (!seen.has(n) && matchable(n) && n.top === v) { seen.add(n); stack.push(n); }
  }
  return [...seen];
}

function checkMatch(d) {
  // 2段目以上に積んだサイコロは、同じ目が揃っても・1の目でも消えない
  if (!d || d.state !== 'normal' || d.anim || d.lv !== 0 || !isTop(d)) return;
  const v = d.top;
  if (v === 1) {
    const sink = neighborsOf(d).find((n) => n.state === 'sinking' && !n.anim);
    if (sink) startSinking([d], Math.max(1, sink.chain), true, [d], d.owner ?? sink.owner);
    return;
  }
  const group = floodSameTop(d, v);
  const sinking = group.filter((g) => g.state === 'sinking');
  const normals = group.filter((g) => g.state === 'normal');
  if (sinking.length) {
    const chain = Math.max(...sinking.map((s) => s.chain)) + 1;
    for (const s of sinking) s.chain = chain;
    startSinking(normals, chain, false, group, d.owner);
  } else if (normals.length >= v) {
    startSinking(normals, 1, false, group, d.owner);
  }
}

// 連鎖倍率：2連鎖目から1連鎖ごとに chainRate ずつ増える（1なら 2連鎖×2, 3連鎖×3 …）
const chainMul = (chain) => 1 + (chain - 1) * settings.chainRate;
const fmtMul = (m) => String(Math.round(m * 100000) / 100000);

function startSinking(list, chain, isOne, area, ownerId) {
  if (!list.length) return;
  const owner = ownerId != null ? creatures[ownerId] : null;
  for (const d of list) { d.state = 'sinking'; d.chain = chain; d.owner = ownerId; }
  const v = list[0].top;
  if (tut && ownerId != null) tutEvent(creatures[ownerId], { type: 'clear', chain, isOne, n: list.length });
  if (pz) {
    pz.check = true; pz.cleared += list.length; pz.maxChain = Math.max(pz.maxChain, chain);
    for (const d of list) d.sinkAt = pz.dm;
  }
  const pts = Math.round(v * list.length * 10 * chainMul(chain) * (isOne ? 2 : 1));
  if (owner) {
    owner.score += pts;
    owner.maxChain = Math.max(owner.maxChain, chain);
    owner.cleared += list.length;
  }
  celebrate(list, v, chain, pts, isOne, owner);

  if (!isOne) {
    const ones = new Set(), stack = [];
    const add = (n) => { if (n.state === 'normal' && !n.anim && n.lv === 0 && n.top === 1 && !ones.has(n)) { ones.add(n); stack.push(n); } };
    if (settings.oneRange === 'all') {
      // 盤面の1の目（床の1段目）をすべて
      for (const d of dice) if (isTop(d)) add(d);
    } else {
      // 消えるサイコロの隣から、繋がった1の目をたどる
      for (const d of area) for (const n of neighborsOf(d)) add(n);
      while (stack.length) for (const n of neighborsOf(stack.pop())) add(n);
    }
    if (ones.size) startSinking([...ones], chain, true, [...ones], ownerId);
  }
}

// 演出
function cpuTrickLevel(c, chain, count) {
  return (c.ai?.trickLv ?? 3) + Math.min(3, chain - 1) + (count >= 6 ? 1 : 0) + Math.floor(rand() * 3) - 1;
}
function celebrate(list, v, chain, pts, isOne, owner) {
  let cx = 0, cz = 0, topY = 0;
  for (const d of list) { cx += d.x; cz += d.z; topY = Math.max(topY, d.lv); }
  cx /= list.length; cz /= list.length;
  const baseY = topY + 1.05;
  const center = new THREE.Vector3(worldX(cx), baseY, worldZ(cz));
  const col = new THREE.Color(PIP_COLORS[v]);
  const vol = volAt(center, owner);
  const near = vol > 0.05 || owner === human;
  const calm = settings.fxLevel === 'calm'; // 控えめ：光の粒と輪だけ、揺れ・フラッシュ・花火なし
  const per = calm ? Math.max(2, Math.min(6, Math.floor(80 / list.length))) : Math.max(4, Math.min(16, Math.floor(260 / list.length)));
  let spread = 0;
  for (const d of list) spread = Math.max(spread, Math.hypot(d.x - cx, d.z - cz));

  // サイコロごとに：光の粒・光の柱・十字のきらめき（少しずつ時間をずらす）
  list.forEach((d, i) => {
    const p = new THREE.Vector3(worldX(d.x), d.lv + 1.0, worldZ(d.z));
    fx.burst(p, col, per, calm ? 2 : 3 + chain * 0.5, calm ? 0.3 : 0.4);
    if (calm) return;
    fx.burst(p, 0xffffff, Math.ceil(per / 3), 2, 0.25);
    if (!near) return;
    fx.beam(new THREE.Vector3(p.x, d.lv + 0.02, p.z), col, 2.5 + chain * 0.8, 0.9 + chain * 0.1, 0.62);
    setTimeout(() => { if (state === 'play') fx.star(p, i % 2 ? 0xffffff : col, 1.3 + chain * 0.15, 0.45); }, i * 45);
  });
  // 足元に広がる光と衝撃波（二重）
  const ground = new THREE.Vector3(center.x, topY + 0.04, center.z);
  if (calm) fx.ring(ground, col, spread + 1.4, 0.6);
  if (!calm) fx.glow(ground, col, (spread + 1.2) * 1.8, 0.9);
  if (!calm) fx.ring(ground, col, spread + 1.8 + chain * 0.6, 0.8);
  if (!calm) fx.ring(new THREE.Vector3(ground.x, ground.y + 0.01, ground.z), 0xffffff, spread + 1.2 + chain * 0.4, 0.5);
  if (chain >= 2 && !calm) fx.ring(new THREE.Vector3(center.x, topY + 0.08, center.z), 0xffe27a, spread + 3 + chain, 1.1);
  // 得点の光が消した生き物へ飛んでいく
  if (owner && near && !calm) fx.homing(center, col, owner.mesh, Math.min(16, 4 + list.length + chain * 2));
  if (owner && !calm) owner.cheer = 0.7;
  // CPU は消したら空中技：強さと連鎖数で難しく（技は動きが止まってから決める）
  if (owner && owner.isAI && !owner.scripted && !calm && !pz && !tut && owner.ai?.trick !== false && rand() < (owner.ai?.trickRate ?? 0.5)) owner.trickPending = Math.max(owner.trickPending || 0, cpuTrickLevel(owner, chain, list.length));

  const who = owner && creatures.length > 1 ? `${owner.name} ` : '';
  const mul = chainMul(chain);
  if (chain > 1) {
    popup(center, `${who}${chain} CHAIN! ×${fmtMul(mul)} +${pts}`, 'chain', owner?.slotColor);
    audio.sfx('match', vol, v, chain);
    audio.sfx('chain', Math.max(vol, owner === human ? 1 : 0.4), chain);
    if (!calm) shake = Math.max(shake, Math.min(0.5, 0.08 * chain) * Math.max(vol, 0.3));
    if (owner === human || vol > 0.5) {
      bigText(`${chain} CHAIN!!`, calm ? 1 : chain, `×${fmtMul(mul)}`, 0.72); // 連鎖の表示は少し小さめ
      if (!calm) flash(chain >= 4 ? 'rgba(255,230,120,.55)' : 'rgba(255,255,255,.4)');
    }
    if (chain >= 3 && !calm) fx.confetti(center, 40 + chain * 15, 1 + chain * 0.1);
    // 3連鎖以上は花火を打ち上げる（連鎖が増えるほど多く）
    if (chain >= 3 && near && !calm) {
      const n = Math.min(6, chain - 1), cols = [col.getHex(), 0xffe27a, 0xff7aa8, 0x7ad8ff, 0xb68cff, 0x8cff9e];
      for (let k = 0; k < n; k++) {
        setTimeout(() => {
          if (state !== 'play') return;
          const a = Math.random() * Math.PI * 2, r = 1 + Math.random() * (spread + 2);
          fx.firework(new THREE.Vector3(center.x + Math.cos(a) * r, baseY, center.z + Math.sin(a) * r), cols[k % cols.length], 4 + chain * 0.5);
          audio.sfx('jump', vol * 0.5);
        }, k * 180);
      }
    }
  } else {
    popup(center, isOne ? `${who}さいころ1の目 Bonus +${pts}` : `${who}+${pts}`, isOne ? 'one' : '', owner?.slotColor);
    audio.sfx(isOne ? 'one' : 'match', vol, v, 1);
    if (list.length >= 6 && !calm) { fx.confetti(center, 30); shake = Math.max(shake, 0.1 * vol); }
  }
}

function volAt(pos, owner) {
  if (owner && owner === human) return 1;
  const d = Math.hypot(pos.x - cam.target.x, pos.z - cam.target.z);
  return THREE.MathUtils.clamp(1.15 - d / 18, 0, 1);
}

// ---------------------------------------------------------------------------
// 行動
// ---------------------------------------------------------------------------
// mode: normal | special(Shift: 飛び降り/押す) | jump(1マス跳ぶ) | flip(サイコロごとジャンプ)
const CLIMB = 1.05; // 一度に登れる高さ（サイコロ1個分）
const walkClimb = () => settings.climb * CLIMB; // 歩いて登れる高さ（設定の段数）
function act(c, dir, mode = 'normal', dist = 2) {
  if ((mode === 'grab' || mode === 'place') && (pz || tut)) return false; // お題・チュートリアルでは持ち上げない
  if (pz) return pzAct(c, dir, mode, dist);
  const ok = actRaw(c, dir, mode, dist);
  if (ok && tut) tutRecord(c);
  return ok;
}
function actRaw(c, dir, mode = 'normal', dist = 2) {
  if (state !== 'play' || c.anim || c.tricks || c.faint) return false; // 技を決めている間・倒れている間は動かない
  const [dx, dz] = DIRS[dir];
  c.facing = dir;
  const here = at(c.x, c.z);
  const Sc = surfaceY(c.x, c.z);
  const pos = { x: worldX(c.x), z: worldZ(c.z) };
  const vol = volAt(pos, c);
  const bump = () => { audio.sfx('bump', vol * 0.6); return false; };

  // 持ち上げる／投げる（K＋方向）
  if (mode === 'grab') return c.held ? throwDie(c, dir) : grabDie(c, dir);
  if (mode === 'place') return c.held ? placeHeld(c, dir) : grabDie(c, dir); // Shift+K：持っていればそっと置く
  // サイコロを持っている間は、サイコロごとジャンプ・押し飛ばしはできない（歩く・跳ぶ・乗っているサイコロを転がすのはできる）
  if (c.held && (mode === 'flip' || ((mode === 'special' || mode === 'push1') && !here))) return bump();

  if (mode === 'flip') {
    // サイコロごと dist マス先へ跳ぶ。跳び先にサイコロがあればその上に積み、無ければ dist 回転がって着地
    if (!here) return actRaw(c, dir, 'push1'); // 床の上では X+方向 でサイコロを1マスだけ押す
    if (here.state !== 'normal' || here.anim) return bump();
    const tx = c.x + dx * dist, tz = c.z + dz * dist;
    if (!inBounds(tx, tz) || creatureAt(tx, tz, c)) return bump();
    const th = heightAt(tx, tz), tt = at(tx, tz);
    let rolls = dist;
    if (th > 0) {
      if (th >= maxStack() || th > here.lv + 1 || tt.state !== 'normal' || tt.anim) return bump();
      rolls = 1;
    }
    startFlip(c, here, dir, tx, tz, rolls);
    audio.sfx('jump', vol); audio.sfx('roll', vol * 0.7);
    return true;
  }

  if (mode === 'jump') {
    if (dist === 1) {
      // 1マスジャンプ：隣へ跳ぶ。2段上まで跳び乗れる（床からでも）
      const jx = c.x + dx, jz = c.z + dz;
      if (!inBounds(jx, jz) || creatureAt(jx, jz, c) || surfaceY(jx, jz) - Sc > Math.max(CLIMB * settings.jump1H, walkClimb())) return bump();
      // 沈みかけのサイコロの上へも跳び乗れる
      startMove(c, jx, jz, 'jump1', c.jumpT * 0.8);
      audio.sfx('jump', vol);
      return true;
    }
    if (!here) return actRaw(c, dir, 'normal'); // 床の上では普通に移動
    const jx = c.x + dx * 2, jz = c.z + dz * 2;
    if (!inBounds(jx, jz) || creatureAt(jx, jz, c) || surfaceY(jx, jz) - Sc > walkClimb()) return bump();
    const arcMin = jumpArcMin(c, c.x, c.z, jx, jz);
    startMove(c, jx, jz, 'jump', c.jumpT * (arcMin > 1.1 ? Math.min(1.5, Math.sqrt(arcMin / 1.1)) : 1));
    c.anim.arcMin = arcMin;
    audio.sfx('jump', vol);
    return true;
  }

  const nx = c.x + dx, nz = c.z + dz;
  if (!inBounds(nx, nz)) return false;
  if (creatureAt(nx, nz, c)) return bump();
  const there = at(nx, nz);
  const Sn = surfaceY(nx, nz);

  if (here) {
    const hn = heightAt(nx, nz);
    // Shift：隣へ降りる（床でも、低いサイコロの上でも）
    // 沈むサイコロが半分の高さまで来たら、普通の移動でも床へ飛び降りられる
    if (mode === 'special' || (!there && here.state === 'sinking' && here.h <= 0.5)) {
      if (there && Sn - Sc > walkClimb()) return bump();
      startMove(c, nx, nz, 'hop', HOP_TIME / (c.jumpSpd || 1)); audio.sfx('hop', vol); return true;
    }
    // 隣の列が今のサイコロと同じ高さ以上：その上へ乗り移る（1段までなら登れる）
    if (hn > here.lv) {
      if (Sn - Sc > walkClimb()) return bump();
      startMove(c, nx, nz, 'walk'); audio.sfx('step', vol * 0.7); return true;
    }
    // 横が空いている：サイコロを転がす（積んだサイコロも横へ。下が低ければ落ちる）
    const landOk = !there || (there.state === 'normal' && !there.anim);
    if (here.state === 'normal' && !here.anim && landOk) { startRoll(c, here, dir); audio.sfx('roll', vol); return true; }
    if (there) { startMove(c, nx, nz, 'walk'); audio.sfx('step', vol * 0.7); return true; } // 転がせない時は降りて歩く
    return false;
  }
  // 床の上
  if (!there) { startMove(c, nx, nz, 'walk'); return true; }
  if (mode === 'special' || mode === 'push1') {
    // 押し飛ばし：何かに当たるまで滑っていく。push1 は1マスだけ押す
    // 設定の段数までなら、積んだ列をまるごと押せる
    const col = [...colAt(nx, nz)];
    if (col.length > settings.pushMax || col.some((d) => d.state !== 'normal' || d.anim)) return bump();
    let dist = 0;
    while (true) {
      const bx = nx + dx * (dist + 1), bz = nz + dz * (dist + 1);
      if (!inBounds(bx, bz) || at(bx, bz) || creatureAt(bx, bz, c)) break;
      dist++;
    }
    if (dist === 0) return bump();
    if (mode === 'push1') dist = 1;
    for (const d of col) startSlide(c, d, dir, dist); // 下から順に動かすと同じ段に積まれる
    startMove(c, nx, nz, 'walk', c.walkT); audio.sfx('push', vol);
    return true;
  }
  if (Sn > walkClimb()) return bump(); // 積み上がっていて登れない
  startMove(c, nx, nz, 'climb', (c.walkT ?? WALK_TIME) * 1.2); audio.sfx('climb', vol);
  return true;
}

// ---- サイコロを持ち上げる・投げる ----
const HOLD_Y = 1.25; // 頭の上に持つ高さ（足元から）
// 隣の列のいちばん上のサイコロ（止まっている・誰も乗っていない・足元から上下1段の高さ）だけ持てる
function grabbable(c, dir) {
  const nx = c.x + DIRS[dir][0], nz = c.z + DIRS[dir][1];
  const d = at(nx, nz);
  if (!d || d.state !== 'normal' || d.anim || creatureAt(nx, nz, c)) return null;
  if (Math.abs(d.lv + 1 - surfaceY(c.x, c.z)) > 1.01) return null;
  return d;
}
// 投げたサイコロが落ちる所：いちばん遠くまで（壁・生き物・積めない列・動いているサイコロの手前まで）。無ければ null
function throwTarget(c, dir) {
  const [dx, dz] = DIRS[dir];
  let res = null, top = surfaceY(c.x, c.z) + HOLD_Y;
  for (let k = 1; k <= settings.throwMax; k++) {
    const x = c.x + dx * k, z = c.z + dz * k;
    if (!inBounds(x, z)) break;
    top = Math.max(top, obstacleTop(x, z, c));
    if (creatureAt(x, z, c)) continue; // 生き物の上は飛び越える
    const t = at(x, z);
    if (heightAt(x, z) >= maxStack() || (t && (t.state !== 'normal' || t.anim))) continue;
    res = { x, z, lv: heightAt(x, z), k, top };
  }
  if (res) res.top = top;
  return res;
}
function grabDie(c, dir) {
  const [dx, dz] = DIRS[dir], nx = c.x + dx, nz = c.z + dz;
  const vol = volAt({ x: worldX(c.x), z: worldZ(c.z) }, c);
  c.facing = dir;
  const d = grabbable(c, dir);
  if (!d) { audio.sfx('bump', vol * 0.6); return false; }
  liftDie(d);
  const p0 = new THREE.Vector3(worldX(nx), d.lv + 0.5, worldZ(nz));
  d.anim = { type: 'held', t: 0, dur: 0.22, p0, by: c };
  d.owner = c.id; c.held = d;
  const below = at(nx, nz); if (below && state === 'play') checkMatch(below); // 下のサイコロが顔を出す
  audio.sfx('climb', vol);
  return true;
}
// 置ける所：盤面の中・生き物がいない・積める段数まで・止まっているサイコロの上・足元から上下1段の高さ。置けなければ null
function placeTarget(c, dir) {
  const tx = c.x + DIRS[dir][0], tz = c.z + DIRS[dir][1];
  if (!inBounds(tx, tz) || creatureAt(tx, tz, c)) return null;
  const t = at(tx, tz), h = heightAt(tx, tz);
  if (h >= maxStack() || (t && (t.state !== 'normal' || t.anim)) || Math.abs(h - surfaceY(c.x, c.z)) > 1.01) return null;
  return { x: tx, z: tz, lv: h };
}
// 持っているサイコロを隣のマスへそっと置く（向きはそのまま＝上の目は変わらない）。サイコロがあればその上に積む
function placeHeld(c, dir) {
  const d = c.held; if (!d) return false;
  const [dx, dz] = DIRS[dir], tx = c.x + dx, tz = c.z + dz;
  const vol = volAt({ x: worldX(c.x), z: worldZ(c.z) }, c);
  c.facing = dir;
  if (!placeTarget(c, dir)) { audio.sfx('bump', vol * 0.6); return false; }
  const p0 = new THREE.Vector3(), q = new THREE.Quaternion();
  diePose(d, p0, q);
  c.held = null;
  placeDie(d, tx, tz);
  const p1 = new THREE.Vector3(worldX(tx), d.lv + 0.5, worldZ(tz));
  d.anim = { type: 'flip', t: 0, dur: 0.28, p0, p1, q0: d.q.clone(), axis: new THREE.Vector3(dz, 0, -dx), angle: 0, arc: 0.25, soft: true };
  d.owner = c.id;
  audio.sfx('hop', vol);
  return true;
}
function throwDie(c, dir) {
  const d = c.held; if (!d) return false;
  const [dx, dz] = DIRS[dir];
  const vol = volAt({ x: worldX(c.x), z: worldZ(c.z) }, c);
  c.facing = dir;
  const T = throwTarget(c, dir);
  if (!T) { audio.sfx('bump', vol * 0.6); return false; }
  const tx = T.x, tz = T.z, top = T.top;
  const p0 = new THREE.Vector3(), q = new THREE.Quaternion();
  diePose(d, p0, q);
  c.held = null;
  placeDie(d, tx, tz);
  const p1 = new THREE.Vector3(worldX(tx), d.lv + 0.5, worldZ(tz));
  const k = Math.abs(tx - c.x) + Math.abs(tz - c.z);
  // 間の列や生き物の上を越える高さの弧。くるくる回って落ち、出る目は回った数で変わる
  const arc = Math.max(0.8 + 0.12 * k, top + 0.9 - Math.min(p0.y, p1.y)); // 遠くへ投げるほど高く
  d.anim = { type: 'flip', t: 0, dur: 0.3 + 0.07 * k, p0, p1, q0: d.q.clone(), axis: new THREE.Vector3(dz, 0, -dx), angle: (2 + Math.floor(rand() * 4)) * Math.PI / 2, arc,
    twAxis: new THREE.Vector3(dx, 0, dz), twist: Math.floor(rand() * 4) * Math.PI / 2 }; // 横向きのひねりも入れて、6つの目のどれも出るように
  d.owner = c.id;
  audio.sfx('jump', vol);
  return true;
}

// 跳び越えるマスのいちばん高い所（積んだサイコロの上・そこにいる生き物の頭）
const CREATURE_H = 0.95;
const obstacleTop = (x, z, self) => (inBounds(x, z) ? surfaceY(x, z) + (creatureAt(x, z, self) ? CREATURE_H : 0) : 0);
// 2マス跳ぶとき、間のマスの上を飛び越えるのに要る弧の高さ（生き物の足が間のマスの上にいるあいだ、障害物より上を通る）
function jumpArcMin(c, fx0, fz0, tx, tz) {
  const mx = (fx0 + tx) / 2, mz = (fz0 + tz) / 2, top = obstacleTop(mx, mz, c);
  const y0 = surfaceY(fx0, fz0), y1 = surfaceY(tx, tz);
  let need = 0;
  for (let k = 0.02; k < 1; k += 0.02) {
    const t = ease(k);
    if (Math.abs(t - 0.5) > 0.25) continue;
    need = Math.max(need, (top + 0.1 - THREE.MathUtils.lerp(y0, y1, t)) / Math.sin(Math.PI * k));
  }
  return need;
}
function startMove(c, nx, nz, kind, dur = c.walkT ?? WALK_TIME) {
  c.anim = { type: 'move', kind, fx: c.x, fz: c.z, tx: nx, tz: nz, t: 0, dur };
  c.x = nx; c.z = nz;
}

function startRoll(c, d, dir) {
  const [dx, dz] = DIRS[dir];
  const fx0 = d.x, fz0 = d.z, fromLv = d.lv;
  liftDie(d);
  placeDie(d, fx0 + dx, fz0 + dz);
  const c0 = new THREE.Vector3(worldX(fx0), fromLv + 0.5, worldZ(fz0));
  const pivot = c0.clone().add(new THREE.Vector3(dx * 0.5, -0.5, dz * 0.5));
  d.anim = { type: 'roll', t: 0, dur: c.rollT ?? ROLL_TIME, q0: d.q.clone(), axis: new THREE.Vector3(dz, 0, -dx), pivot, off: c0.clone().sub(pivot), fromLv };
  d.owner = c.id;
  c.x = d.x; c.z = d.z;
  c.anim = { type: 'ride', die: d };
}

function startFlip(c, d, dir, tx, tz, rolls) {
  const [dx, dz] = DIRS[dir];
  const far = Math.abs(tx - d.x) + Math.abs(tz - d.z) >= 2, mx = d.x + dx, mz = d.z + dz;
  const p0 = new THREE.Vector3(worldX(d.x), d.lv + 0.5, worldZ(d.z));
  liftDie(d);
  placeDie(d, tx, tz);
  const p1 = new THREE.Vector3(worldX(tx), d.lv + 0.5, worldZ(tz));
  let arc = (1.3 + Math.max(0, p1.y - p0.y) * 0.6) * (c.flipArc || 1), dur = FLIP_TIME * (SPECIES[c.species]?.jump ?? 1) / (c.jumpSpd || 1);
  if (far) {
    // 2マス先へ跳ぶときは、間のマスに積んだサイコロや生き物をすり抜けないよう、その上を飛び越える高さにする
    // （サイコロが間のマスの上にいるあいだ = 進み具合 0.25〜0.75 に、サイコロの下側（中心−0.6）が障害物の上を通る）
    const top = obstacleTop(mx, mz, c);
    const need = (top + 0.75 - Math.min(THREE.MathUtils.lerp(p0.y, p1.y, 0.25), THREE.MathUtils.lerp(p0.y, p1.y, 0.75))) / Math.SQRT1_2;
    if (need > arc) { dur *= Math.min(1.6, Math.sqrt(need / arc)); arc = need; }
  }
  d.anim = {
    type: 'flip', t: 0, dur, p0, p1, q0: d.q.clone(),
    axis: new THREE.Vector3(dz, 0, -dx), angle: rolls * Math.PI / 2, arc,
  };
  d.owner = c.id;
  c.x = tx; c.z = tz;
  c.anim = { type: 'ride', die: d };
  fx.dust(new THREE.Vector3(p0.x, p0.y - 0.5, p0.z), 6);
}

function startSlide(c, d, dir, dist = 1) {
  const [dx, dz] = DIRS[dir];
  const fx0 = d.x, fz0 = d.z;
  liftDie(d);
  placeDie(d, fx0 + dx * dist, fz0 + dz * dist);
  d.anim = { type: 'slide', t: 0, dur: SLIDE_TIME * 0.6 + dist * 0.07 / ACT_SPEED, fx: fx0, fz: fz0, dist };
  d.owner = c.id;
}

// ---------------------------------------------------------------------------
// 入力
// ---------------------------------------------------------------------------
const held = new Map();
let grabHeld = false, grabUsed = false;
let shiftHeld = false, spaceHeld = false, flipHeld = false, shiftToggle = false, jumpToggle = false, flipToggle = false;
const screenToWorldDir = (i) => (i - camQuadrant() + 8) % 4;
function humanMode() {
  if (grabHeld) { grabUsed = true; return shiftHeld || shiftToggle ? 'place' : 'grab'; } // Shift+K＋方向：その向きへ置く
  if (flipHeld || flipToggle) return 'flip';
  if (spaceHeld || jumpToggle) return 'jump';
  if (shiftHeld || shiftToggle) return 'special';
  return 'normal';
}
function humanAct(screenDir) {
  if (!human) return;
  const mode = humanMode();
  // Shift を一緒に押すと 1マスだけ跳ぶ
  const short = (mode === 'jump' || mode === 'flip') && (shiftHeld || shiftToggle);
  const ok = act(human, screenToWorldDir(screenDir), mode, short ? 1 : 2);
  if (ok) clearOneShot();
}
function clearOneShot() {
  if (jumpToggle) { jumpToggle = false; $('jumpbtn').classList.remove('on'); }
  if (flipToggle) { flipToggle = false; $('flipbtn').classList.remove('on'); }
}

const KEYMAP = { ArrowUp: 0, KeyW: 0, ArrowRight: 1, KeyD: 1, ArrowDown: 2, KeyS: 2, ArrowLeft: 3, KeyA: 3 };
window.addEventListener('keydown', (e) => {
  audio.init();
  if (state === 'title') return;
  // 一時停止中のキー：P/Esc/Enter/Space 再開・N/→ 次の曲・B/← 前の曲・S シャッフル・T タイトルへ
  if (state === 'pause') {
    if (!$('aipanel').classList.contains('hidden')) { if (e.code === 'Escape') $('aiclose').click(); return; } // CPU設定を開いている間
    if (document.activeElement && document.activeElement.type === 'range' && !['KeyP', 'Escape', 'Enter', 'Space'].includes(e.code)) return; // 音量のつまみを動かしている間は矢印で曲を変えない
    if (['KeyP', 'Escape', 'Enter', 'Space'].includes(e.code)) { e.preventDefault(); togglePause(); }
    else if (e.code === 'KeyC' && !tut && !pz) $('pauseaibtn').click();
    else if (e.code === 'KeyN' || e.code === 'ArrowRight') nextSong();
    else if (e.code === 'KeyB' || e.code === 'ArrowLeft') prevSong();
    else if (e.code === 'KeyS') toggleShuffle();
    else if (e.code === 'KeyT') toTitle();
    else if (e.code === 'KeyM') { audio.setMuted(!audio.muted); toast(audio.muted ? '🔇 消音' : '🔊 音あり'); }
    return;
  }
  if (e.key === 'Shift') shiftHeld = true;
  if (e.code === 'Space') { e.preventDefault(); spaceHeld = true; return; }
  if (e.code === 'KeyX') { flipHeld = true; return; }
  // K：向いている方のサイコロを持ち上げる／持っていれば投げる（K を押しながら方向でその向きへ）
  if (e.code === 'KeyK') { if (!e.repeat) { grabHeld = true; grabUsed = false; } return; }
  // J：その場で空中技（Shift+J：大技）
  if (e.code === 'KeyJ') { if (!e.repeat) humanTrick(e.shiftKey || shiftToggle); return; }
  if (e.code in KEYMAP) {
    e.preventDefault();
    const d = KEYMAP[e.code];
    if (!held.has(d)) { held.set(d, performance.now()); humanAct(d); }
    return;
  }
  if (e.code === 'KeyQ') rotateCam(-1);
  else if (e.code === 'KeyE') rotateCam(1);
  else if (e.code === 'KeyR') tiltCam(0.12);
  else if (e.code === 'KeyF') tiltCam(-0.12);
  else if (e.code === 'KeyZ') cam.yawTarget += Math.PI / 12;
  else if (e.code === 'KeyC') cam.yawTarget -= Math.PI / 12;
  else if (e.code === 'KeyV') { cam.pitchAdj = 0; cam.yawTarget = Math.round(cam.yawTarget / (Math.PI / 2)) * (Math.PI / 2); }
  else if (e.code === 'KeyP' || e.code === 'Escape') togglePause();
  else if (e.code === 'Tab') { e.preventDefault(); followIdx = (followIdx + 1) % creatures.length; }
  else if (e.code === 'KeyG') toggleCamFix();
  else if (pz && (e.code === 'KeyU' || e.code === 'Backspace')) { e.preventDefault(); pzUndo(); }
  else if (e.code === 'KeyN') nextSong();
  else if (e.code === 'KeyB') prevSong();
  else if (e.code === 'KeyL') cycleMap();
  else if (e.code === 'KeyM') { audio.setMuted(!audio.muted); toast(audio.muted ? '🔇 消音' : '🔊 音あり'); }
  else if (e.key === '+' || e.key === '=' || e.code === 'NumpadAdd') zoom(-2);
  else if (e.key === '-' || e.code === 'NumpadSubtract') zoom(2);
});
window.addEventListener('keyup', (e) => {
  if (e.key === 'Shift') shiftHeld = false;
  if (e.code === 'Space') spaceHeld = false;
  if (e.code === 'KeyX') flipHeld = false;
  if (e.code === 'KeyK') { if (grabHeld && !grabUsed && human) act(human, human.facing, e.shiftKey || shiftToggle ? 'place' : 'grab'); grabHeld = false; }
  if (e.code in KEYMAP) held.delete(KEYMAP[e.code]);
});
window.addEventListener('blur', () => { held.clear(); shiftHeld = spaceHeld = flipHeld = grabHeld = false; });
window.addEventListener('wheel', (e) => { if (state !== 'title') zoom(Math.sign(e.deltaY) * 1.5); }, { passive: true });
window.addEventListener('pointerdown', () => audio.init());

// 視点固定：盤面の真ん中を見たまま、全体が入る距離にする（回転・傾き・ズームはそのまま使える）
const fixDist = () => Math.min(Math.max(45, N * 1.5), N * 1.15 + 6);
function toggleCamFix() {
  settings.camFix = !settings.camFix; saveSettings();
  cam.dist = settings.camFix ? fixDist() : 13;
  $('camfixbtn').classList.toggle('on', settings.camFix);
  toast(settings.camFix ? '📌 視点固定' : '🎥 視点：生き物を追う');
  if ($('camfix')) $('camfix').value = settings.camFix ? 'fix' : 'follow';
}
function rotateCam(s) { cam.yawTarget = (Math.round(cam.yawTarget / (Math.PI / 2)) + s) * Math.PI / 2; }
function tiltCam(d) { cam.pitchAdj = THREE.MathUtils.clamp(cam.pitchAdj + d, -0.6, 0.6); }
function zoom(d) {
  if (state === 'pause') return; // 一時停止中は拡大縮小しない（ホイールで曲名や設定を操作しても視点が動かない）
  if (fitMode()) { cam.dist = THREE.MathUtils.clamp(Math.max(cam.dist, fitD) + d, fitD, fitD + 30); return; } // 全部収まる距離より近づかない
  cam.dist = THREE.MathUtils.clamp(cam.dist + d, 5, Math.max(45, N * 1.5));
}
// ---- 全体が収まる視点（チュートリアル・お題） ----
let fitD = 0;
const fitMode = () => !!(tut || pz) && state !== 'title';
const _fp = [], _UP = new THREE.Vector3(0, 1, 0), _fb = new THREE.Vector3(), _fr = new THREE.Vector3(), _fu = new THREE.Vector3(), _fc = new THREE.Vector3();
// 盤面の四隅・サイコロ・生き物の点が全部、画面（上のパネルと下の説明を除いた所）に入る中心と距離
function fitView(yaw, pitch) {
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

// ---- マウス / タッチ：ドラッグで視点回転、クリックで移動 ----
const canvasEl = renderer.domElement;
const activePtrs = new Set();
const ptr = { id: null, x0: 0, y0: 0, x: 0, y: 0, btn: 0, shift: false, dragging: false, t0: 0, moving: false };
const hover = { x: -1, y: -1, on: false };
const raycaster = new THREE.Raycaster();
const _plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
const _hit = new THREE.Vector3();
canvasEl.addEventListener('contextmenu', (e) => e.preventDefault());
canvasEl.addEventListener('mousedown', (e) => { if (e.button === 1) e.preventDefault(); });

// 画面上の点から、操作中の生き物に対する方向（ワールド）を求める
function pointerDir(sx, sy) {
  if (!human) return -1;
  const ndc = new THREE.Vector2((sx / window.innerWidth) * 2 - 1, -(sy / window.innerHeight) * 2 + 1);
  raycaster.setFromCamera(ndc, camera);
  _plane.constant = -human.mesh.position.y;
  if (!raycaster.ray.intersectPlane(_plane, _hit)) return -1;
  const dx = _hit.x - worldX(human.x), dz = _hit.z - worldZ(human.z);
  if (Math.max(Math.abs(dx), Math.abs(dz)) < 0.5) return -1;
  ptrDist = Math.max(Math.abs(dx), Math.abs(dz)) < 1.5 ? 1 : 2; // 隣のマスなら1マス、その先なら2マス
  return Math.abs(dx) > Math.abs(dz) ? (dx > 0 ? 1 : 3) : (dz > 0 ? 2 : 0);
}
let ptrDist = 2;
function mouseAct() {
  if (!human || state !== 'play') return;
  const dir = pointerDir(ptr.x, ptr.y);
  if (dir < 0) return;
  let mode = 'normal';
  if (ptr.btn === 1 || flipHeld || flipToggle) mode = 'flip';
  else if (ptr.btn === 2 || jumpToggle || spaceHeld) mode = 'jump';
  else if (ptr.shift || shiftToggle || shiftHeld) mode = 'special';
  const short = (mode === 'jump' || mode === 'flip') && (ptrDist === 1 || shiftHeld || shiftToggle);
  if (act(human, dir, mode, short ? 1 : 2)) clearOneShot();
}
canvasEl.addEventListener('pointerdown', (e) => {
  activePtrs.add(e.pointerId);
  if (activePtrs.size > 1) { ptr.id = null; return; } // 2本指はピンチズーム
  Object.assign(ptr, { id: e.pointerId, x0: e.clientX, y0: e.clientY, x: e.clientX, y: e.clientY, btn: e.button,
    shift: e.shiftKey, dragging: false, t0: performance.now(), moving: false });
  canvasEl.setPointerCapture(e.pointerId);
});
canvasEl.addEventListener('pointermove', (e) => {
  hover.x = e.clientX; hover.y = e.clientY; hover.on = e.pointerType === 'mouse';
  if (e.pointerId !== ptr.id) return;
  const dx = e.clientX - ptr.x, dy = e.clientY - ptr.y;
  ptr.x = e.clientX; ptr.y = e.clientY;
  // 中ボタン・Ctrl+ドラッグ、または左ドラッグ（移動を始める前）で視点を回す
  if (!ptr.dragging && !ptr.moving && Math.hypot(ptr.x - ptr.x0, ptr.y - ptr.y0) > 8) ptr.dragging = true;
  if (ptr.dragging && state !== 'title') {
    cam.yawTarget -= dx * 0.008; cam.yaw = cam.yawTarget;
    tiltCam(dy * 0.006);
  }
});
const ptrEnd = (e) => {
  activePtrs.delete(e.pointerId);
  if (e.pointerId !== ptr.id) return;
  if (!ptr.dragging && !ptr.moving && e.type === 'pointerup') mouseAct();
  ptr.id = null;
};
canvasEl.addEventListener('pointerup', ptrEnd);
canvasEl.addEventListener('pointercancel', ptrEnd);
canvasEl.addEventListener('pointerleave', (e) => { if (e.pointerType === 'mouse') hover.on = false; });

// マウスの指す方向に出す目印
const marker = new THREE.Mesh(new THREE.PlaneGeometry(0.92, 0.92),
  new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.35, depthWrite: false }));
marker.rotation.x = -Math.PI / 2; marker.renderOrder = 5; marker.visible = false;
scene.add(marker);
function updateMarker() {
  marker.visible = false;
  if (!human || state !== 'play' || !hover.on || ptr.dragging) return;
  const dir = pointerDir(hover.x, hover.y);
  if (dir < 0) return;
  const flip = flipHeld || flipToggle;
  const jump = flip || spaceHeld || jumpToggle;
  const short = ptrDist === 1 || shiftHeld || shiftToggle;
  const k = jump && !short && at(human.x, human.z) ? 2 : 1;
  const tx = human.x + DIRS[dir][0] * k, tz = human.z + DIRS[dir][1] * k;
  if (!inBounds(tx, tz)) return;
  marker.position.set(worldX(tx), surfaceY(tx, tz) + 0.02, worldZ(tz));
  marker.material.color.set(flip ? 0xff8fd0 : jump ? 0x7fd4ff : (shiftHeld || shiftToggle) ? 0xffb35a : 0xffffff);
  marker.visible = true;
}

document.querySelectorAll('#pad [data-dir]').forEach((b) => {
  const d = Number(b.dataset.dir);
  const down = (e) => { e.preventDefault(); held.set(d, performance.now()); humanAct(d); };
  const up = (e) => { e.preventDefault(); held.delete(d); };
  b.addEventListener('pointerdown', down);
  for (const ev of ['pointerup', 'pointerleave', 'pointercancel']) b.addEventListener(ev, up);
});
const $ = (id) => document.getElementById(id);
$('shiftbtn').addEventListener('pointerdown', (e) => { e.preventDefault(); shiftToggle = !shiftToggle; $('shiftbtn').classList.toggle('on', shiftToggle); });
$('jumpbtn').addEventListener('pointerdown', (e) => { e.preventDefault(); jumpToggle = !jumpToggle; $('jumpbtn').classList.toggle('on', jumpToggle); });
$('grabbtn').addEventListener('pointerdown', (e) => { e.preventDefault(); if (human) act(human, human.facing, 'grab'); });
$('placebtn').addEventListener('pointerdown', (e) => { e.preventDefault(); if (human) act(human, human.facing, 'place'); });
$('trickbtn').addEventListener('pointerdown', (e) => { e.preventDefault(); humanTrick(shiftToggle); });
$('flipbtn').addEventListener('pointerdown', (e) => { e.preventDefault(); flipToggle = !flipToggle; $('flipbtn').classList.toggle('on', flipToggle); });
$('rotL').addEventListener('pointerdown', (e) => { e.preventDefault(); rotateCam(-1); });
$('camfixbtn').addEventListener('pointerdown', (e) => { e.preventDefault(); toggleCamFix(); });
$('rotR').addEventListener('pointerdown', (e) => { e.preventDefault(); rotateCam(1); });
$('pausebtn').addEventListener('pointerdown', (e) => { e.preventDefault(); togglePause(); });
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
  if (state === 'ready') {
    // 3, 2, 1 とカウントダウンしてから GO!
    const before = Math.ceil(readyT / COUNT_STEP);
    readyT -= dt;
    const now = Math.ceil(readyT / COUNT_STEP);
    if (readyT <= 0) {
      // GO! と同時に全員動ける（CPU もすぐ考え始める）
      state = 'play'; for (const c of creatures) if (c.isAI) c.thinkT = rand() * 0.05;
      bigText('GO!', 3); audio.sfx('ui', 1); audio.sfx('match', 0.8, 6, 1); }
    else if (now !== before) { bigText(String(now), 2); audio.sfx('ui', 0.9); }
    return;
  }
  if (state !== 'play') return;
  if (tut) tutUpdate(dt);
  if (pz) pzUpdate(dt);
  elapsed += dt;
  level = 1 + Math.floor(elapsed / 45);

  const rate = (0.25 + (level - 1) * 0.08 + N * N * 0.00012 + (creatures.length - 1) * 0.08) * (settings.spawn / 100);
  spawnTimer += dt * rate;
  while (spawnTimer >= 1) { spawnTimer -= 1; spawnDie(); }

  for (const d of [...dice]) {
    if (d.anim) {
      d.anim.t += dt / d.anim.dur;
      if (d.anim.t >= 1 && d.anim.type === 'held') d.anim.t = 1; // 持っている間はそのまま
      else if (d.anim.t >= 1) {
        const A = d.anim;
        if (A.type === 'roll' || A.type === 'flip') {
          const qr = new THREE.Quaternion().setFromAxisAngle(A.axis, A.type === 'flip' ? A.angle : Math.PI / 2);
          if (A.twist) qr.multiply(new THREE.Quaternion().setFromAxisAngle(A.twAxis, A.twist));
          d.q.copy(qr.multiply(A.q0));
          snapQuat(d.q);
          d.top = topValue(d.q);
        }
        if (A.type === 'roll' && A.fromLv > d.lv) {
          // 積んだ上から転がり落ちた：下まで落とす
          d.anim = { type: 'fall', t: 0, dur: 0.1 + 0.09 * (A.fromLv - d.lv), y0: A.fromLv + 0.5 };
          continue;
        }
        if (A.type === 'flip' || A.type === 'fall') {
          const p = new THREE.Vector3(worldX(d.x), d.lv, worldZ(d.z));
          fx.dust(p, A.soft ? 3 : A.type === 'flip' ? 10 : 6);
          const v = volAt(p, creatures[d.owner]) * (A.soft ? 0.5 : 1);
          audio.sfx('land', v);
          if (!A.soft) shake = Math.max(shake, 0.1 * v);
        }
        if (d.anim.type === 'slide' && d.anim.dist > 1 && d.lv === 0) {
          const p = new THREE.Vector3(worldX(d.x), 0.1, worldZ(d.z));
          fx.dust(p, 8); shake = Math.max(shake, 0.06 * volAt(p));
          audio.sfx('land', volAt(p));
        }
        d.anim = null;
        checkMatch(d);
        // お題：サイコロの動きが全部止まったら、その手より前から沈んでいたサイコロはすぐ盤面から外す（見た目は沈みながら消える）
        if (pz && !diceBusy()) pzVanish(false);
      }
    } else if (d.state === 'sinking') {
      // お題では、次にサイコロを動かす手が終わるまで沈みかけで残り（チェインを繋げられる）、その後は最後まで沈んで消える
      if (pz && !d.vanish) d.h = Math.max(0.55, d.h - dt / 0.8);
      else d.h -= dt / (pz ? PZ_VANISH : Math.max(0.01, settings.sinkTime ?? SINK_TIME));
      if (d.h <= 0) {
        // 消える瞬間：かけらと小さなきらめき
        const p = new THREE.Vector3(worldX(d.x), d.lv + 0.1, worldZ(d.z));
        if (volAt(p) > 0.05 && settings.fxLevel !== 'calm') { fx.shards(p, PIP_COLORS[d.top], 5); fx.star(p, PIP_COLORS[d.top], 1.2, 0.35); }
        if (d.vanish) dice.delete(d); else removeDie(d); // お題で外したサイコロは盤面にもういない
      }
    } else if (d.state === 'rising') {
      d.h += dt / Math.max(0.001, settings.riseTime ?? RISE_TIME);
      if (d.h >= 1) { d.h = 1; d.state = 'normal'; checkMatch(d); }
    }
  }

  for (const c of creatures) {
    const a = c.anim;
    if (a) {
      if (a.type === 'move') {
        a.t += dt / a.dur;
        if (a.t >= 1) {
          c.anim = null;
          if (a.kind === 'jump' || a.kind === 'hop') {
            const p = new THREE.Vector3(worldX(c.x), surfaceY(c.x, c.z), worldZ(c.z));
            fx.dust(p, a.kind === 'jump' ? 8 : 5);
            audio.sfx('land', volAt(p, c));
          }
        }
      } else if (a.type === 'ride' && !a.die.anim) c.anim = null;
    }
    if (c.anim) continue;
    if (c.scripted) continue;
    tickTricks(c, dt);
    if (c.isAI && c.trickPending && !c.tricks && !c.held) {
      // 消した後の空中技（大きな連鎖では2つ続ける）。決め終わるまで考えない
      const L = c.trickPending; c.trickPending = 0;
      startTricks(c, L, L >= 7 && rand() < 0.5 ? 2 : 1);
      continue;
    }
    if (c.isAI && c.tricks) continue;
    if (c.isAI) {
      c.thinkT -= dt;
      if (c.thinkT <= 0) {
        c.thinkT = c.ai.delay * (0.7 + rand() * 0.6);
        const mv = cpuThink(c);
        if (mv) act(c, mv.dir, mv.mode, mv.dist ?? 2);
      }
    } else if (c === human && ptr.id !== null && !ptr.dragging && (ptr.moving || performance.now() - ptr.t0 > 260)) {
      ptr.moving = true;
      mouseAct();
    } else if (c === human && held.size) {
      let best = -1, bt = -1;
      for (const [d, t] of held) if (t > bt) { bt = t; best = d; }
      humanAct(best);
    }
  }

  let filled = 0;
  for (const c of grid) if (c.some((d) => d.state !== 'sinking')) filled++;
  fill = filled / (N * N);
  if (tut || pz) return;
  if (fill >= endFill()) endGame('fill');
  else if (settings.time > 0 && elapsed >= settings.time) endGame('time');
}

function spawnDie() {
  for (let tries = 0; tries < 40; tries++) {
    const x = Math.floor(rand() * N), z = Math.floor(rand() * N);
    if (at(x, z)) continue;
    // 生き物のすぐ隣にも湧く（生き物がいるマスと、移動中に離れたばかりのマスだけは避ける）
    if (creatures.some((c) => (c.x === x && c.z === z) || (c.anim && c.anim.type === 'move' && c.anim.fx === x && c.anim.fz === z))) continue;
    createDie(x, z, 0, 'rising');
    const p = new THREE.Vector3(worldX(x), 0.05, worldZ(z));
    fx.ring(p, 0xffffff, 0.9, 0.5);
    fx.beam(p, 0xcfe8ff, 2.2, 0.7, 0.6);
    audio.sfx('spawn', volAt(p) * 0.6);
    return;
  }
}

// ---------------------------------------------------------------------------
// 描画
// ---------------------------------------------------------------------------
const _pos = new THREE.Vector3(), _quat = new THREE.Quaternion(), _scl = new THREE.Vector3(1, 1, 1);
const _mat = new THREE.Matrix4(), _col = new THREE.Color(), _v2 = new THREE.Vector3(), _qr = new THREE.Quaternion(), _qt = new THREE.Quaternion(), _white = new THREE.Color(1, 1, 1);
const _pipCols = Object.fromEntries(Object.entries(PIP_COLORS).map(([k, v]) => [k, new THREE.Color(v)]));

// 位置と向きを求め、拡大率を返す
function diePose(d, pos, quat) {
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
function surfaceY(x, z) { const d = at(x, z); return d ? d.lv + Math.max(0, d.h) : 0; }
const visY = (x, z) => (at(x, z) ? surfaceY(x, z) : ghostY(x, z)); // 見た目の足元（お題の消えかけのサイコロも含む）

function makeDiceMesh(cap) {
  if (diceMesh) { scene.remove(diceMesh); diceMesh.dispose(); }
  diceMesh = new THREE.InstancedMesh(diceGeo, diceMat, cap);
  diceMesh.castShadow = true; diceMesh.receiveShadow = true;
  diceMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  diceMesh.setColorAt(0, new THREE.Color(1, 1, 1));
  diceMesh.instanceColor.setUsage(THREE.DynamicDrawUsage);
  diceMesh.frustumCulled = false;
  diceMesh.userData.cap = cap;
  scene.add(diceMesh);
}

let clockT = 0;
function render(dt) {
  clockT += dt;
  if (diceMesh && dice.size > diceMesh.userData.cap) makeDiceMesh(Math.max(dice.size + 64, diceMesh.userData.cap * 2));
  if (diceMesh) {
    let i = 0;
    for (const d of dice) {
      _scl.setScalar(diePose(d, _pos, _quat));
      _mat.compose(_pos, _quat, _scl);
      diceMesh.setMatrixAt(i, _mat);
      if (d.state === 'sinking') {
        const pulse = 0.5 + 0.5 * Math.sin(clockT * 10 + d.x + d.z);
        _col.copy(_pipCols[d.top]).lerp(_white, 0.55).multiplyScalar(1.0 + pulse * 0.35 + Math.min(d.chain, 5) * 0.05);
        if (Math.random() < dt * (settings.fxLevel === 'calm' ? 1 : 3)) fx.rise(new THREE.Vector3(worldX(d.x), d.h, worldZ(d.z)), _pipCols[d.top]);
      } else if (d.state === 'rising') {
        _col.setRGB(0.7, 0.72, 0.8);
      } else _col.setRGB(1, 1, 1);
      diceMesh.setColorAt(i, _col);
      i++;
    }
    diceMesh.count = i;
    // 使っている所だけ GPU へ送る
    diceMesh.instanceMatrix.clearUpdateRanges(); diceMesh.instanceMatrix.addUpdateRange(0, Math.max(1, i) * 16);
    diceMesh.instanceMatrix.needsUpdate = true;
    if (diceMesh.instanceColor) { diceMesh.instanceColor.clearUpdateRanges(); diceMesh.instanceColor.addUpdateRange(0, Math.max(1, i) * 3); diceMesh.instanceColor.needsUpdate = true; }
  }

  for (const c of creatures) poseCreature(c, dt);

  // カメラ
  const fc = creatures[followIdx];
  const fit = fitMode();
  cam.yaw += (cam.yawTarget - cam.yaw) * Math.min(1, dt * 10);
  let camD = cam.dist;
  if (fit) {
    // チュートリアル・お題：盤面・サイコロ・生き物が全部画面に収まる距離より近づかない（回転・傾き・ズームは自由）
    cam.pitch = THREE.MathUtils.clamp(0.95 + cam.pitchAdj, 0.3, 1.5);
    const f = fitView(cam.yaw, cam.pitch);
    cam.target.lerp(f.center, Math.min(1, dt * 6));
    fitD = f.dist;
    const W = window.innerWidth, H = window.innerHeight, oy = Math.round(f.yMid * H / 2);
    const v = camera.view;
    if (!v || !v.enabled || v.offsetY !== oy || v.fullWidth !== W || v.fullHeight !== H) camera.setViewOffset(W, H, 0, oy, W, H);
    cam.eff = cam.eff ? cam.eff + (Math.max(cam.dist, fitD) - cam.eff) * Math.min(1, dt * 5) : Math.max(cam.dist, fitD);
    camD = cam.eff;
  } else {
    cam.eff = 0;
    if (camera.view?.enabled) camera.clearViewOffset();
    if (state !== 'title') {
      if (settings.camFix) cam.target.lerp(_v.set(0, 0, 0), Math.min(1, dt * 6));
      else if (fc) cam.target.lerp(_v.copy(fc.mesh.position), Math.min(1, dt * 6));
    }
    cam.pitch = THREE.MathUtils.clamp(THREE.MathUtils.mapLinear(THREE.MathUtils.clamp(cam.dist, 5, 30), 5, 30, 0.62, 1.05) + cam.pitchAdj, 0.12, 1.5);
  }
  const cp = Math.cos(cam.pitch), sp = Math.sin(cam.pitch);
  shake *= Math.exp(-6 * dt);
  const sx = (Math.random() - 0.5) * shake, sy = (Math.random() - 0.5) * shake;
  camera.position.set(
    cam.target.x + Math.sin(cam.yaw) * cp * camD + sx,
    cam.target.y + sp * camD + sy,
    cam.target.z + Math.cos(cam.yaw) * cp * camD,
  );
  camera.lookAt(cam.target.x + sx * 0.5, cam.target.y + (fit ? 0 : 0.3) + sy * 0.5, cam.target.z);

  const shadowR = THREE.MathUtils.clamp(camD * 1.3, 12, 40);
  const sc = sun.shadow.camera;
  if (sc.right !== shadowR) { sc.left = -shadowR; sc.right = shadowR; sc.top = shadowR; sc.bottom = -shadowR; sc.updateProjectionMatrix(); }
  sun.position.set(cam.target.x + 12, 25, cam.target.z + 8);
  sun.target.position.copy(cam.target);

  fx.update(dt);
  updateMarker();
  if (scenery) scenery.update(clockT);
  renderer.render(scene, camera);
  updateHUD();
}

// ---- お題が解けたときの空中技 ----
// rx：宙返り（＋前・−後ろ）、ry：ひねり（縦の軸で回る）、rz：側宙（横へ回る）。h：跳ぶ高さ、dur：秒
const TAU = Math.PI * 2;
// キャラクターごとの得意な回り方（axes：前方 front／後方 back／側方 side／その場で回る spin／きりもみ barrel／側転 cart）と、ひねりの好き具合 tw（0〜1）
const TRICK_STYLE = {
  mofu: { axes: ['front', 'side', 'spin'], tw: 0.5 },
  pyon: { axes: ['back', 'front', 'spin'], tw: 0.6 },
  nyamo: { axes: ['back', 'front', 'side'], tw: 0.9 },
  penta: { axes: ['spin', 'side', 'cart'], tw: 0.3 },
  piyo: { axes: ['front', 'side', 'spin'], tw: 0.3 },
  kero: { axes: ['back', 'front'], tw: 0.4 },
  kuma: { axes: ['back', 'spin', 'cart'], tw: 0.2 },
  mochi: { axes: ['spin', 'front', 'barrel'], tw: 0.5 },
  tanu: { axes: ['side', 'back', 'barrel'], tw: 0.6 },
  dora: { axes: ['back', 'barrel', 'side'], tw: 1.0 },
  hari: { axes: ['front', 'cart'], tw: 0.2 },
};
const pick = (a) => a[Math.floor(rand() * a.length)];
const times = (n) => (n > 1 ? `${n}回` : '');
// 難しさ L（1〜10）の技を1つ作る。L が上がるほど回る数（宙返り＋ひねり）が増え、同じ L でも毎回少し変わる
function makeTrick(style, L) {
  let axis = pick(style.axes);
  if (axis === 'cart' && L > 3) axis = pick(style.axes.filter((x) => x !== 'cart')) || 'front';
  const R = 0.8 + (L - 1) * 0.45 + rand() * 0.8; // 回る数の目安：L1 で 0.8〜1.6（ほぼ1回）、L10 で 4.85〜5.65
  let flips = 0, tw = 0, name, low = false;
  if (axis === 'cart') { flips = 1; name = '側転'; low = true; }
  else if (axis === 'spin') { tw = Math.max(1, Math.min(5, Math.round(R))); name = `${tw}回転ジャンプ`; }
  else if (axis === 'barrel') { flips = Math.max(1, Math.min(3, Math.round(R / 2))); tw = flips; name = `${times(flips)}きりもみ`; }
  else {
    const share = L >= 3 ? style.tw * (0.2 + rand() * 0.5) : 0; // ひねりの割合（簡単な所ではひねらない）
    flips = Math.max(1, Math.min(4, Math.round(R * (1 - share))));
    tw = Math.max(0, Math.min(3, Math.round(R - flips)));
    if (L <= 2) tw = 0;
    const dir = axis === 'front' ? '前方' : axis === 'back' ? '後方' : '側方';
    if (flips === 1 && tw === 0) name = axis === 'front' ? '前宙' : axis === 'back' ? 'バク宙' : '側宙';
    else if (flips === 1 && tw === 1) name = axis === 'back' ? 'コークスクリュー' : axis === 'front' ? 'ひねり前宙' : 'ひねり側宙';
    else name = `${dir}${times(flips)}宙返り${tw ? `${times(tw)}ひねり` : ''}`;
  }
  const sx = axis === 'back' ? -1 : 1;
  const tr = { name, rx: 0, ry: 0, rz: 0 };
  if (axis === 'front' || axis === 'back') tr.rx = sx * flips * TAU;
  if (axis === 'side' || axis === 'cart' || axis === 'barrel') tr.rz = (rand() < 0.5 ? -1 : 1) * flips * TAU;
  tr.ry = (rand() < 0.5 ? -1 : 1) * tw * TAU;
  tr.dur = low ? 0.7 : 0.55 + 0.17 * flips + 0.12 * tw;
  tr.h = low ? 0.6 : Math.min(3.2, 0.9 + 0.42 * flips + 0.12 * tw);
  return tr;
}
// 難しさ L で技を続けて決める（L が上がるほど続ける数も増える）。n を渡すと続ける数はそれで
// 自分の生き物が好きな時に出す空中技（J：Lv.2〜4、Shift+J：大技 Lv.7〜9）。動いている間・持っている間・技の最中は出せない
function humanTrick(big = false) {
  const c = human;
  if (!c || state !== 'play' || tut || c.anim || c.tricks || c.held || c.faint) return false;
  const L = (big ? 8 : 3) + Math.floor(rand() * 3) - 1;
  startTricks(c, L, big ? 2 : 1);
  return true;
}
function startTricks(c, L, n) {
  const style = TRICK_STYLE[SPECIES[c.species]?.id] || { axes: ['front', 'back', 'side'], tw: 0.5 };
  L = Math.max(1, Math.min(10, L));
  if (n === undefined) n = L <= 3 ? (rand() < L / 4 ? 2 : 1) : L <= 7 ? 2 : (rand() < 0.5 ? 3 : 2);
  const seq = [];
  for (let i = 0; i < n; i++) {
    let t, k = 0;
    do { t = makeTrick(style, L); } while (seq.length && t.name === seq[seq.length - 1].name && k++ < 5); // 同じ技は続けない
    seq.push(t);
  }
  c.tricks = seq; c.trickT = -0.15; c.trickShown = -1; c.trickLanded = -1;
  return seq.reduce((a, t) => a + t.dur + 0.12, 0.15); // 決め終わるまでの秒数
}
const _tq = new THREE.Quaternion(), _te = new THREE.Euler(0, 0, 0, 'YXZ'), _tc = new THREE.Vector3();
const TRICK_CENTER = 0.42; // 回る中心（体のまん中）の高さ
// 今の技の高さ・回転を足す。終わったら null
// 技の時間はゲームの時間で進め、決め終えたら外す（描画が止まっていても CPU が固まらないように）
function tickTricks(c, dt) {
  if (!c.tricks) return;
  c.trickT += dt;
  if (c.trickT >= c.tricks.reduce((a, t) => a + t.dur + 0.12, 0)) { c.tricks = null; c.trickLanded = -1; }
}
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

function poseCreature(c, dt) {
  const a = c.anim, body = c.mesh.userData.body;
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

// ---------------------------------------------------------------------------
// HUD
// ---------------------------------------------------------------------------
const mm = $('minimap'), mmg = mm.getContext('2d');
// 右上の地図：小 → 大 → 非表示 を切り替える（L キー・地図をクリック・非表示のときは地図ボタン）
const MAP_MODES = { small: [180, '地図：小'], large: [300, '地図：大'], off: [0, '地図：非表示'] };
function applyMap() {
  const m = MAP_MODES[settings.map] ? settings.map : 'small';
  mm.classList.toggle('hidden', m === 'off');
  document.body.classList.toggle('maplarge', m === 'large');
  $('mapbtn').classList.toggle('hidden', m !== 'off');
  if (m !== 'off' && mm.width !== MAP_MODES[m][0]) { mm.width = mm.height = MAP_MODES[m][0]; mm.style.width = mm.style.height = MAP_MODES[m][0] + 'px'; }
}
function cycleMap(to) {
  const order = ['small', 'large', 'off'];
  settings.map = to || order[(order.indexOf(settings.map) + 1) % order.length];
  applyMap(); saveSettings(); toast('🗺 ' + MAP_MODES[settings.map][1]);
}
mm.addEventListener('click', () => cycleMap());
$('mapbtn').addEventListener('click', () => cycleMap('small'));
applyMap();
let hudTick = 0, lastCompass = '';
const PIP_LAYOUT = { 1: [4], 2: [2, 6], 3: [2, 4, 6], 4: [0, 2, 6, 8], 5: [0, 2, 4, 6, 8], 6: [0, 2, 3, 5, 6, 8] };
function setPips(el, v) {
  el.innerHTML = Array.from({ length: 9 }, (_, i) => `<i${PIP_LAYOUT[v]?.includes(i) ? ` style="background:${PIP_COLORS[v]}"` : ''}></i>`).join('');
  el.classList.toggle('one', v === 1);
}
// 1時間を超えたら 1:02:03 のように時間も出す
const fmtTime = (s) => { const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), ss = String(Math.floor(s % 60)).padStart(2, '0'); return h > 0 ? `${h}:${String(m).padStart(2, '0')}:${ss}` : `${m}:${ss}`; };

// 変わったときだけDOMを書き換える（レイアウトの再計算を減らす）
const hudCache = {};
function setText(id, v) { if (hudCache[id] !== v) { hudCache[id] = v; $(id).textContent = v; } }
function setHTML(id, v) { if (hudCache['h' + id] !== v) { hudCache['h' + id] = v; $(id).innerHTML = v; } }
function updateHUD() {
  if (state === 'title' || !creatures.length) return;
  if ((hudTick & 3) === 0) {
    const sorted = [...creatures].sort((a, b) => b.score - a.score);
    const row = (c, i) => `
      <div class="row${c === human ? ' me' : ''}${creatures[followIdx] === c ? ' follow' : ''}">
        <span class="rk">${i + 1}</span><span class="dot" style="background:${c.slotColor}"></span>
        <span class="nm">${c.name}${c.isAI && c.aiName ? `<small>${c.aiName}</small>` : ''}</span><span class="sc">${c.score.toLocaleString()}</span>
      </div>`;
    // 17人以上のときは上位15人と、あなた・追っている相手だけを出す（画面からはみ出さないように）
    let rows;
    if (sorted.length <= 16) rows = sorted.map(row).join('');
    else {
      const TOP = 15;
      rows = sorted.slice(0, TOP).map(row).join('');
      const extra = sorted.map((c, i) => [c, i]).filter(([c, i]) => i >= TOP && (c === human || creatures[followIdx] === c));
      if (extra.length) rows += `<div class="more">⋯</div>` + extra.map(([c, i]) => row(c, i)).join('');
      rows += `<div class="more">ほか${sorted.length - TOP - extra.length}人</div>`;
    }
    const html = rows + `<div class="lv">LEVEL ${level}</div>`;
    setHTML('board', html);
    $('board').classList.toggle('many', creatures.length > 8);
  }
  setText('timer', settings.time > 0 ? `残り ${fmtTime(Math.max(0, settings.time - elapsed))}` : fmtTime(elapsed));
  const fw = `${Math.min(100, (fill / endFill()) * 100).toFixed(1)}%`;
  if (hudCache.fw !== fw) { hudCache.fw = fw; $('fill').style.width = fw; }
  setText('fillpct', `${Math.round(fill * 100)}%`);

  const ids = ['cf-up', 'cf-right', 'cf-down', 'cf-left'];
  const comp = $('compass');
  const fc = human || creatures[followIdx];
  const here = fc && at(fc.x, fc.z);
  if (here && here.state === 'normal') {
    // 転がっている最中は前の表示をそのまま残す（暗転させない）
    if (!here.anim) {
      comp.classList.remove('off');
      const vals = [here.top];
      for (let i = 0; i < 4; i++) { const [dx, dz] = DIRS[screenToWorldDir(i)]; vals.push(faceToward(here.q, -dx, -dz)); }
      const key = vals.join('');
      if (key !== lastCompass) {
        lastCompass = key;
        setPips($('cf-top'), vals[0]);
        ids.forEach((id, i) => setPips($(id), vals[i + 1]));
      }
    }
  } else if (lastCompass !== 'off') {
    lastCompass = 'off';
    comp.classList.add('off');
  }

  if ((hudTick++ & 3) !== 0) return;
  const W = mm.width, pad = 6, cs = (W - pad * 2) / N;
  mmg.clearRect(0, 0, W, W);
  mmg.save();
  mmg.translate(W / 2, W / 2); mmg.rotate(cam.yaw); mmg.translate(-W / 2, -W / 2);
  mmg.fillStyle = '#3f6b45'; mmg.fillRect(pad, pad, cs * N, cs * N);
  for (const col of grid) {
    const d = col[col.length - 1];
    if (!d) continue;
    mmg.globalAlpha = d.state === 'sinking' ? 0.35 + d.h * 0.4 : d.state === 'rising' ? 0.45 : 1;
    mmg.fillStyle = PIP_COLORS[d.top];
    mmg.fillRect(pad + d.x * cs + 0.5, pad + d.z * cs + 0.5, cs - 1, cs - 1);
    if (col.length > 1) { // 積んである所は白い枠（段数ぶん太く）
      mmg.strokeStyle = '#fff'; mmg.lineWidth = col.length - 0.5;
      mmg.strokeRect(pad + d.x * cs + 1, pad + d.z * cs + 1, cs - 2, cs - 2);
    }
  }
  mmg.globalAlpha = 1;
  for (const c of creatures) {
    mmg.fillStyle = c.slotColor; mmg.strokeStyle = c === human ? '#fff' : '#000'; mmg.lineWidth = 2;
    mmg.beginPath(); mmg.arc(pad + (c.x + 0.5) * cs, pad + (c.z + 0.5) * cs, Math.max(3.5, cs * 0.7), 0, Math.PI * 2);
    mmg.fill(); mmg.stroke();
  }
  mmg.restore();
}

function popup(pos, text, cls = '', color) {
  const p = pos.clone().project(camera);
  if (p.z > 1 || Math.abs(p.x) > 1.1 || Math.abs(p.y) > 1.1) return;
  const el = document.createElement('div');
  el.className = `popup ${cls}`;
  el.textContent = text;
  if (color) el.style.setProperty('--c', color);
  el.style.left = `${(p.x * 0.5 + 0.5) * window.innerWidth}px`;
  el.style.top = `${(-p.y * 0.5 + 0.5) * window.innerHeight}px`;
  $('popups').appendChild(el);
  setTimeout(() => el.remove(), 1500);
}
function bigText(text, power = 1, sub = '', scale = 1) {
  const el = $('bigtext');
  el.textContent = text;
  if (sub) { const sm = document.createElement('small'); sm.textContent = sub; el.appendChild(sm); }
  el.classList.toggle('hot', power >= 4);
  el.style.fontSize = `${Math.round(Math.min(110, 56 + power * 8) * scale)}px`;
  el.classList.remove('show'); void el.offsetWidth; el.classList.add('show');
}
function flash(color) {
  const el = $('flash');
  el.style.background = color;
  el.classList.remove('on'); void el.offsetWidth; el.classList.add('on');
}
let toastTimer = null;
function toast(text) {
  const el = $('songtoast');
  el.textContent = text; el.classList.add('show');
  clearTimeout(toastTimer); toastTimer = setTimeout(() => el.classList.remove('show'), 3000);
}

// ---------------------------------------------------------------------------
// BGM
// ---------------------------------------------------------------------------
let songQueuePos = Math.floor(Math.random() * SONGS.length);
// 聞いた曲の順番（前の曲へ戻るため。シャッフルでも聞いた順に戻る）
const songHist = [];
let songBack = false;
audio.onSongChange = (i, title) => {
  if (!songBack && songHist[songHist.length - 1] !== i) { songHist.push(i); if (songHist.length > 50) songHist.shift(); }
  songBack = false;
  toast(`♪ ${i + 1}. ${title}`);
  $('pausesong').innerHTML = `<small>♪ ${i + 1} / ${SONGS.length}</small>${title}`;
};
audio.onSongEnd = () => {
  if (settings.bgm === 'auto' || settings.bgm === 'shuffle') nextSong();
  else audio.play(audio.song);
};
function nextSong() {
  if (!audio.ctx) return;
  if (settings.bgm === 'shuffle') {
    let n; do { n = Math.floor(Math.random() * SONGS.length); } while (n === audio.song && SONGS.length > 1);
    audio.play(n);
  } else audio.play(audio.song + 1);
}
function prevSong() {
  if (!audio.ctx) return;
  if (settings.bgm === 'shuffle' && songHist.length > 1) { songHist.pop(); songBack = true; audio.play(songHist[songHist.length - 1]); }
  else { songBack = settings.bgm === 'shuffle'; audio.play(audio.song - 1); }
}
// シャッフルの切り替え（切ると曲順どおり＝おまかせに）
function syncShuffleBtn() {
  const on = settings.bgm === 'shuffle', b = $('shufflebtn');
  b.classList.toggle('on', on); b.setAttribute('aria-pressed', String(on)); b.title = `シャッフル：${on ? 'オン' : 'オフ'}（S）`;
}
function toggleShuffle() {
  settings.bgm = settings.bgm === 'shuffle' ? 'auto' : 'shuffle';
  bgmSel.value = settings.bgm;
  saveSettings(); syncShuffleBtn(); audio.sfx('ui');
  toast(settings.bgm === 'shuffle' ? '🔀 シャッフル：オン' : '🔁 シャッフル：オフ（曲順どおり）');
}
function startGameMusic() {
  if (!audio.ctx) return;
  if (settings.bgm === 'auto') audio.play(songQueuePos++);
  else if (settings.bgm === 'shuffle') audio.play(Math.floor(Math.random() * SONGS.length));
  else audio.play(Number(settings.bgm));
}

// ---------------------------------------------------------------------------
// 画面遷移
// ---------------------------------------------------------------------------
const CPU_NAMES = Array.from({ length: MAX_PLAYERS }, (_, i) => `CPU${i + 1}`);
function makeSetups() {
  const list = [];
  const used = new Set();
  if (settings.control === 'human') {
    list.push({ name: 'あなた', isAI: false, species: settings.species, color: settings.color });
    used.add(settings.species * 10 + settings.color);
  }
  let k = 0;
  while (list.length < settings.players) {
    const slot = settings.aiSlots[k];
    let sp = slot.species ?? -1, col = slot.color ?? -1;
    if (sp < 0 || col < 0) {
      // おまかせの部分だけランダムに（なるべく他と被らないように）
      let tries = 0, s2, c2;
      do {
        s2 = sp >= 0 ? sp : Math.floor(rand() * SPECIES.length);
        c2 = col >= 0 ? col : Math.floor(rand() * 5);
      } while (used.has(s2 * 10 + c2) && ++tries < 120);
      sp = s2; col = c2;
    }
    used.add(sp * 10 + col);
    list.push({ name: settings.control === 'human' ? CPU_NAMES[k] : `${SPECIES[sp].name}`, isAI: true, species: sp, color: col,
      ai: resolveAuto(slot, settings), aiName: AI_LEVEL_NAMES[slot.preset] });
    k++;
  }
  return list;
}

// ---------------------------------------------------------------------------
// チュートリアル
// ---------------------------------------------------------------------------
// 上の目 top、方向 next[0] へ転がすと next[1] が上に来る向き
const ALL_QUATS = (() => {
  const out = [], Y = new THREE.Vector3(0, 1, 0);
  for (const f of FACES) for (let k = 0; k < 4; k++) {
    const q = new THREE.Quaternion().setFromAxisAngle(Y, k * Math.PI / 2).multiply(new THREE.Quaternion().setFromUnitVectors(f.n, Y));
    out.push(snapQuat(q));
  }
  return out;
})();
function quatFor(top, next) {
  return ALL_QUATS.find((q) => topValue(q) === top && (!next || faceToward(q, -DIRS[next[0]][0], -DIRS[next[0]][1]) === next[1])) || ALL_QUATS[0];
}
function tutEvent(c, e) {
  if (!tut || c !== human || tut.cleared) return;
  if (LESSONS[tut.i].goal(e)) {
    tut.cleared = true; tut.done.add(tut.i); tut.doneT = 0; tut.shown = false;
  }
}
function tutRecord(c) {
  const a = c.anim; if (!a) return;
  if (a.type === 'move') tutEvent(c, { type: 'move', kind: a.kind });
  else if (a.type === 'ride') tutEvent(c, { type: a.die.anim?.type === 'flip' ? 'flip' : 'roll' });
  for (const d of dice) if (d.anim && d.anim.type === 'slide' && d.anim.t === 0 && d.owner === c.id) { tutEvent(c, { type: 'slide' }); break; }
}
// 押すキーの表示：キーごとに明るい色のキーの形で出す（矢印は太い矢印、Shift・Space はアイコン付き）
const KEY_ARROW = { '↑': 0, '→': 90, '↓': 180, '←': 270 };
const KEY_SVG = {
  arrow: (deg) => `<svg viewBox="0 0 24 24" style="transform:rotate(${deg}deg)"><path d="M12 2.5 L21.5 12.5 H15.6 V21.5 H8.4 V12.5 H2.5 Z"/></svg>`,
  shift: '<svg viewBox="0 0 24 24"><path d="M12 3 L21 12.5 H16 V20.5 H8 V12.5 H3 Z" fill="none" stroke="currentColor" stroke-width="2.8" stroke-linejoin="round"/></svg>',
  space: '<svg viewBox="0 0 36 20"><path d="M4 5 V14 H32 V5" fill="none" stroke="currentColor" stroke-width="3.4" stroke-linecap="round" stroke-linejoin="round"/></svg>',
};
let tutKeyText = '';
function tutKey(text) {
  const el = $('tutkey');
  if (!text) { el.classList.remove('show'); tutKeyText = ''; return; }
  if (text !== tutKeyText) {
    el.innerHTML = text.split('＋').map((k) => k.trim()).filter(Boolean).map((k) => {
      if (k in KEY_ARROW) return `<span class="kc arrow">${KEY_SVG.arrow(KEY_ARROW[k])}</span>`;
      if (k === 'Shift') return `<span class="kc shift">${KEY_SVG.shift}<b>Shift</b></span>`;
      if (k === 'Space') return `<span class="kc space">${KEY_SVG.space}<b>Space</b></span>`;
      return `<span class="kc letter"><b>${k}</b></span>`;
    }).join('<span class="kplus">＋</span>');
  }
  tutKeyText = text;
  el.classList.add('show');
  // キーを押したように小さく弾ませる
  el.classList.remove('pop'); void el.offsetWidth; el.classList.add('pop');
}
// レッスンの盤面：左半分でお手本の CPU が技を見せ続け、右半分で自分が同じ盤面を練習する
// レッスンで使うマスの範囲（置くサイコロ・始めの位置・お手本の動き）から、左右の盤面をできるだけ近づけて並べる
function tutExtent(L) {
  const xs = [L.start[0], ...L.dice.map((d) => d.x)], zs = [L.start[1], ...L.dice.map((d) => d.z)];
  let [x, z] = L.start;
  for (const st of L.steps) {
    if (st.dir == null) continue;
    const k = st.mode === 'jump' || st.mode === 'flip' ? st.dist ?? 2 : 1;
    x += DIRS[st.dir][0] * k; z += DIRS[st.dir][1] * k; xs.push(x); zs.push(z);
  }
  const minX = Math.min(...xs), maxX = Math.max(...xs), minZ = Math.min(...zs), maxZ = Math.max(...zs);
  const span = maxX - minX + 1, zspan = maxZ - minZ + 1;
  return { minX, maxX, minZ, span, zspan, N: Math.max(2 * span + 1, zspan + 2) };
}
// チュートリアルの盤面の広さ：全レッスンが入る大きさで固定（レッスンが変わっても盤面は作り直さない）
const TUT_BOARD = Math.max(...LESSONS.map((L) => tutExtent(L).N));
// お手本の側と自分の側を1列あけて並べ、盤面の真ん中に置く
function tutLayout(L) {
  const e = tutExtent(L);
  const ox = Math.floor((TUT_BOARD - (2 * e.span + 1)) / 2) - e.minX;
  return { ox: [ox, ox + e.span + 1], oz: Math.floor((TUT_BOARD - e.zspan) / 2) - e.minZ, split: ox + e.maxX + 1 };
}
const tutSide = (x) => (x > tut.lay.split ? 1 : 0);
function tutPlace(side) {
  const L = LESSONS[tut.i], ox = tut.lay.ox[side], oz = tut.lay.oz;
  // その側のサイコロを片付けて置き直す
  for (const d of [...dice]) if (tutSide(d.x) === side) { liftDie(d); dice.delete(d); }
  for (const s of L.dice) {
    const d = createDie(s.x + ox, s.z + oz);
    d.q.copy(quatFor(s.top, s.next)); d.top = topValue(d.q);
    if (s.sinking) { d.state = 'sinking'; d.chain = 1; }
  }
  const c = creatures[side ? 1 : 0];
  c.x = L.start[0] + ox; c.z = L.start[1] + oz; c.facing = 1; c.anim = null;
}
function tutSetup(i) {
  const L = LESSONS[i];
  if (document.activeElement && document.activeElement.blur) document.activeElement.blur(); // Space で押したボタンがまた押されないように
  tut.i = i; tut.step = 0; tut.wait = 1.2; tut.cleared = false; tut.shown = false; tut.left = 0; tut.cap = 'お手本を見てみよう';
  settings.sinkTime = L.sink ?? TUT_SETTINGS.sinkTime;
  fx.clear(); $('popups').innerHTML = '';
  tut.lay = tutLayout(L);
  // 盤面・景色・視点はそのまま。サイコロと生き物だけ置き直す
  for (const d of [...dice]) { liftDie(d); dice.delete(d); }
  tutPlace(0); tutPlace(1);
  human = creatures[1];
  followIdx = 1; elapsed = 0; spawnTimer = 0; level = 1; fill = 0; shake = 0;
  held.clear();
  $('compass').classList.remove('hidden');
  state = 'play';
  tutKey('');
  tutUI();
}
// お手本をもう一度（左半分だけ置き直す）
function tutReplay() { tutPlace(0); tut.step = 0; tut.wait = 1.0; tut.cap = 'お手本を見てみよう'; tutKey(''); tutUI(); }
// 自分の側をやり直す（右半分だけ置き直す）
function tutRetry() { tutPlace(1); tut.cleared = false; held.clear(); tutUI(); }
const TUT_NEXT_DELAY = 3.2; // できてから次のレッスンへ進むまで（秒）
function tutUpdate(dt) {
  if (tut.cleared) {
    // できた！ → 少し見せてから自動で次のレッスンへ
    tut.doneT += dt;
    if (!tut.shown && tut.doneT >= 0.7) { tut.shown = true; bigText('できた！', 2.5); audio.sfx('win', 0.8); tutUI(); }
    if (tut.shown && tut.i + 1 < LESSONS.length) {
      const left = Math.ceil(TUT_NEXT_DELAY - tut.doneT);
      if (left !== tut.left) { tut.left = left; tutUI(); }
      if (tut.doneT >= TUT_NEXT_DELAY) { tutSetup(tut.i + 1); return; }
    }
  }
  const c = creatures[0];
  if (c.anim || [...dice].some((d) => d.anim && tutSide(d.x) === 0)) return;
  tut.wait -= dt;
  if (tut.wait > 0) return;
  const L = LESSONS[tut.i];
  if (tut.step >= L.steps.length) { tutReplay(); return; } // 終わったら少し待って最初から繰り返す
  const st = L.steps[tut.step++];
  tut.cap = st.cap;
  tutKey(st.key || '');
  if (st.dir != null) act(c, st.dir, st.mode || 'normal', st.dist ?? 2);
  tut.wait = st.wait ?? 1.2;
  if (tut.step >= L.steps.length) tut.wait += 1.5;
  tutUI();
}
function tutUI() {
  if (!tut) return;
  const L = LESSONS[tut.i];
  $('tutlesson').innerHTML = LESSONS.map((l, k) => `<option value="${k}"${k === tut.i ? ' selected' : ''}>${tut.done.has(k) ? '✔ ' : ''}${k + 1}. ${l.title}</option>`).join('');
  $('tutcap').innerHTML = `<span class="who cpu">👀 お手本（左）</span>${tut.cap}<br><span class="who me">✋ あなた（右）</span>` +
    (tut.cleared ? `<b class="ok">できた！ ${tut.i + 1 < LESSONS.length ? (tut.shown ? `${Math.max(1, tut.left)}秒後に次のレッスンへ…` : '') : 'これで全部のレッスンが終わり！'}</b>` : L.task);
  $('tutnext').hidden = !tut.cleared && !tut.done.has(tut.i);
  $('tutnext').textContent = tut.i + 1 < LESSONS.length ? '次のレッスン ▶' : 'おわる';
  $('tutnext').classList.toggle('glow', tut.cleared);
  $('tutskip').hidden = tut.i + 1 >= LESSONS.length;
}
function startTutorial(i = 0) {
  audio.init(); audio.sfx('ui');
  saveSettings();
  const saved = {};
  for (const k of Object.keys(TUT_SETTINGS)) saved[k] = settings[k];
  Object.assign(settings, TUT_SETTINGS);
  tut = { saved, done: new Set(), i };
  for (const id of ['title', 'over', 'pause']) $(id).classList.add('hidden');
  $('hud').classList.remove('hidden');
  document.body.classList.add('tutorial');
  $('tutpanel').classList.remove('hidden');
  // 盤面はチュートリアルの最初に1回だけ作る
  buildBoard(TUT_BOARD, 0, [
    { name: 'お手本', isAI: true, species: (settings.species + 1) % SPECIES.length, color: 0 },
    { name: 'あなた', isAI: false, species: settings.species, color: settings.color },
  ]);
  const cpu = creatures[0];
  cpu.scripted = true; cpu.walkT *= 1.3; cpu.rollT *= 1.3; cpu.jumpT *= 1.3;
  for (const c of creatures) c.label.visible = true;
  cam.yaw = cam.yawTarget = 0; cam.dist = 0; cam.eff = 0; cam.pitchAdj = 0; cam.target.set(0, 0, 0);
  tutSetup(i);
  startGameMusic();
}
function endTutorial() {
  Object.assign(settings, tut.saved);
  tut = null;
  document.body.classList.remove('tutorial');
  $('tutpanel').classList.add('hidden');
  tutKey('');
  saveSettings();
}
$('tutdemo').addEventListener('click', () => { audio.sfx('ui'); tutReplay(); document.activeElement.blur(); });
$('tuttry').addEventListener('click', () => { audio.sfx('ui'); tutRetry(); document.activeElement.blur(); });
$('tutnext').addEventListener('click', () => { audio.sfx('ui'); if (tut.i + 1 < LESSONS.length) tutSetup(tut.i + 1); else toTitle(); });
$('tutskip').addEventListener('click', () => { audio.sfx('ui'); tutSetup(tut.i + 1); });
$('tutlesson').addEventListener('change', (e) => { audio.sfx('ui'); tutSetup(Number(e.target.value)); e.target.blur(); });
$('tutquit').addEventListener('click', () => { audio.sfx('ui'); toTitle(); });
$('tutbtn').addEventListener('click', () => startTutorial(0));

// ---------------------------------------------------------------------------
// お題解き
// ---------------------------------------------------------------------------
// 手数 = サイコロを動かした回数（転がす・サイコロごとジャンプ・押す）。歩く・跳ぶ・飛び降りるは数えない。
// 沈み始めたサイコロは、次にサイコロを動かす手のあいだだけ残り（チェインを繋げられる）、その手が終わると最後まで沈んで消える
// 難易度は10段階。同じ難易度の問題は同じ広さの盤面なので、問題を切り替えても盤面は作り直さない
const PZ_LEVELS = [
  ['l1', 'はじめて'], ['l2', 'かんたん'], ['l3', 'かんたん＋'], ['l4', 'ふつう'], ['l5', 'ふつう＋'],
  ['l6', 'ややむず'], ['l7', 'むずかしい'], ['l8', 'むずかしい＋'], ['l9', 'おに'], ['l10', '超おに'],
].map(([k, sub], i) => [k, `Lv.${i + 1}`, sub]);
const PZ_SETTINGS = { spawn: 0, time: 0, endFill: 100, maxStack: 3, climb: 1, pushMax: 1, jump1H: 2, chainRate: 1, oneRange: 'link', countdown: 0, camFix: true };
const PZ_VANISH = 0.7; // 最後まで沈んで消えるまでの秒数
const PZ_STORE = 'korokoro-puzzles10';
let pzDone = {};
try { pzDone = JSON.parse(localStorage.getItem(PZ_STORE) || '{}'); } catch (e) { pzDone = {}; }
const pzIsDone = (lv, i) => (pzDone[lv] || []).includes(i);
const pzGoalText = (P) => P.g === 'all' ? '全部のサイコロを沈めよう'
  : P.g.startsWith('chain') ? `${P.g.slice(5)}チェインを出そう` : `サイコロを${P.g.slice(5)}個以上沈めよう`;
function pzGoalMet(P) {
  if (P.g === 'all') { for (const d of dice) if (d.state !== 'sinking') return false; return true; }
  if (P.g.startsWith('chain')) return pz.maxChain >= Number(P.g.slice(5));
  return pz.cleared >= Number(P.g.slice(5));
}
function pzSnapshot() {
  const c = creatures[0];
  return { cx: c.x, cz: c.z, facing: c.facing, score: c.score, maxChain: c.maxChain, cleared: c.cleared, moves: pz.moves, dm: pz.dm, pc: pz.cleared, pm: pz.maxChain,
    dice: [...dice].filter((d) => !d.vanish).map((d) => ({ x: d.x, z: d.z, lv: d.lv, q: d.q.clone(), state: d.state, chain: d.chain, h: d.h, owner: d.owner, sinkAt: d.sinkAt })) };
}
function pzRestore(sn) {
  grid = Array.from({ length: N * N }, () => []); dice = new Set();
  for (const s of [...sn.dice].sort((a, b) => a.lv - b.lv)) {
    const d = createDie(s.x, s.z, s.h, s.state);
    d.q.copy(s.q); d.top = topValue(d.q); d.chain = s.chain; d.owner = s.owner; d.sinkAt = s.sinkAt;
  }
  const c = creatures[0];
  c.x = sn.cx; c.z = sn.cz; c.facing = sn.facing; c.anim = null; c.score = sn.score; c.maxChain = sn.maxChain; c.cleared = sn.cleared;
  pz.moves = sn.moves; pz.dm = sn.dm; pz.cleared = sn.pc; pz.maxChain = sn.pm; pz.check = true; pz.solved = false;
}
// 答えの手順を1手ずつに分ける（u↑ r→ d↓ l←、s:Shift j:Space J:Shift+Space x:X X:Shift+X）
const PZ_KEY = { '': ['normal', 2, ''], s: ['special', 2, 'Shift ＋ '], j: ['jump', 2, 'Space ＋ '], J: ['jump', 1, 'Shift ＋ Space ＋ '], x: ['flip', 2, 'X ＋ '], X: ['flip', 1, 'Shift ＋ X ＋ '] };
const pzSteps = (a) => a.split(' ').filter(Boolean).map((t) => {
  const dir = 'urdl'.indexOf(t[0]), [mode, dist, k] = PZ_KEY[t.slice(1).replace('*', '')];
  return { dir, mode, dist, key: k + '↑→↓←'[dir], dice: t.endsWith('*') };
});
// お手本と自分を入れ替える（盤面は作り直さず、見た目と名前だけ替える）
function pzSetCreature(c, who) {
  if (c.name !== who.name || c.species !== who.species || c.color !== who.color) {
    scene.remove(c.mesh); scene.remove(c.label);
    c.mesh = buildCreature(who.species, who.color); scene.add(c.mesh);
    c.label = makeLabel(who.name, c.slotColor); scene.add(c.label);
    const sp = SPECIES[who.species];
    Object.assign(c, { name: who.name, isAI: who.isAI, species: who.species, color: who.color,
      rollT: ROLL_TIME * sp.roll, walkT: WALK_TIME * sp.walk, jumpT: JUMP_TIME * sp.jump });
  }
  c.isAI = who.isAI;
}
function pzSetup(lv, i, phase = 'try') {
  if (document.activeElement && document.activeElement.blur) document.activeElement.blur();
  const P = PUZZLES[lv][i];
  Object.assign(pz, { lv, i, P, phase, autoNext: 0, retryT: 0, moves: 0, dm: 0, cleared: 0, maxChain: 0, solved: false, failed: false, check: false, history: [], step: 0, wait: 1.0, demoDone: false });
  fx.clear(); $('popups').innerHTML = '';
  const who = phase === 'demo'
    ? { name: 'お手本', isAI: true, species: (settings.species + 1) % SPECIES.length, color: 0 }
    : { name: 'あなた', isAI: false, species: settings.species, color: settings.color };
  // 盤面は広さが変わるとき（最初・別の広さの難易度へ移ったとき）だけ作る。視点もそのときだけ戻す
  if (!pz.built || N !== P.N || !creatures.length) {
    buildBoard(P.N, 0, [who]);
    pz.built = true;
    cam.yaw = cam.yawTarget = 0; cam.dist = 0; cam.eff = 0; cam.pitchAdj = 0; cam.target.set(0, 0, 0);
  } else pzSetCreature(creatures[0], who);
  for (const d of [...dice]) { liftDie(d); dice.delete(d); }
  const c = creatures[0];
  [c.x, c.z] = P.s; c.facing = 2; c.anim = null; c.tricks = null; c.faint = null; c.score = 0; c.maxChain = 0; c.cleared = 0;
  c.label.visible = phase === 'demo';
  c.scripted = phase === 'demo';
  for (const t of P.d.split(' ')) {
    const d = createDie(Number(t[0]), Number(t[1]));
    d.q.copy(ALL_QUATS.find((q) => topValue(q) === Number(t[2]) && faceToward(q, 0, -1) === Number(t[3])));
    d.top = topValue(d.q);
  }
  human = phase === 'try' ? c : null;
  followIdx = 0; elapsed = 0; spawnTimer = 0; level = 1; fill = 0; shake = 0;
  held.clear(); tutKey('');
  $('compass').classList.toggle('hidden', !human);
  state = 'play';
  pzUI();
}
const diceBusy = () => { for (const d of dice) if (d.anim) return true; return false; };
// サイコロの動きが止まったら：その手より前から沈んでいたサイコロ（クリア後・お手本の終わりは全部）を盤面から外し、最後まで沈めて消す
function pzVanish(all) {
  for (const d of dice) if (d.state === 'sinking' && !d.vanish && (all || d.sinkAt < pz.dm)) { d.vanish = true; liftDie(d); }
}
// 消えかけのサイコロの見た目の高さ（生き物が上に乗っていたら一緒に沈む）
function ghostY(x, z) {
  if (pz) for (const d of dice) if (d.vanish && d.x === x && d.z === z) return Math.max(0, d.h);
  return 0;
}
function pzAct(c, dir, mode, dist) {
  if (diceBusy()) return false; // サイコロが止まってから次の手
  const before = pz.phase === 'try' ? pzSnapshot() : null;
  const ok = actRaw(c, dir, mode, dist);
  if (!ok) return false;
  const moved = (c.anim && c.anim.type === 'ride') || diceBusy();
  if (!moved) return true;
  pz.dm++;
  for (const d of [...dice]) if (d.vanish) dice.delete(d); // 次の手が始まったら、消えかけのサイコロは消し切る
  if (pz.phase === 'try') {
    if (pz.solved || pz.moves >= pz.P.m) {
      // もう動かせない：元に戻す
      pzRestore(before); audio.sfx('bump', 0.6);
      toast(pz.solved ? 'クリア済み！次の問題へ' : 'もう動かせない（もどす・やり直し）');
      return false;
    }
    pz.history.push(before);
    pz.moves++;
    pzUI();
  }
  return true;
}
const PZ_AUTO_NEXT = 3.2;
const PZ_RETRY = 3.0; // 解けなかったとき、倒れてからやり直すまでの秒数 // クリアしてから次の問題へ進むまでの秒数
function pzUpdate(dt) {
  const c = creatures[0];
  const still = !diceBusy() && !c.anim;
  if (pz.autoNext > 0 && pz.solved && pz.phase === 'try') {
    pz.autoNext -= dt;
    if (pz.autoNext <= 0) { pz.autoNext = 0; pzGo(1); return; }
  }
  if (pz.phase === 'demo') {
    if (still) pzVanish(pz.demoDone);
    if (pz.demoDone) return;
    if (c.anim || diceBusy()) return;
    pz.wait -= dt;
    if (pz.wait > 0) return;
    const steps = pzSteps(pz.P.a);
    if (pz.step >= steps.length) { pz.demoDone = true; tutKey(''); pzUI(); return; }
    const st = steps[pz.step++];
    tutKey(st.key);
    act(c, st.dir, st.mode, st.dist);
    pz.wait = st.dice ? 0.9 : 0.12;
    return;
  }
  if (pz.check && still) {
    pz.check = false;
    if (!pz.solved && pzGoalMet(pz.P)) {
      pz.solved = true;
      const L = pzDone[pz.lv] || (pzDone[pz.lv] = []);
      if (!L.includes(pz.i)) { L.push(pz.i); try { localStorage.setItem(PZ_STORE, JSON.stringify(pzDone)); } catch (e) { /* なし */ } }
      bigText('クリア！', 2.5, `${pz.moves}手`); audio.sfx('win', 0.8);
      fx.confetti(new THREE.Vector3(0, 2, 0), 80, 1.2);
      // 解けたら空中技：お題の難易度が上がるほど複雑に（同じ難易度でも ±1 の幅で毎回変わる）
      const lvN = PZ_LEVELS.findIndex((l) => l[0] === pz.lv) + 1;
      const tt = startTricks(creatures[0], lvN + Math.floor(rand() * 3) - 1);
      pz.autoNext = pzNeighbor(1) ? Math.max(PZ_AUTO_NEXT, tt + 0.6) : 0; // 技を決め終えてから次へ // 少し喜んでから、次の問題へ自動で進む（最後の問題では進まない）
      pzUI();
    }
  }
  if (still) pzVanish(pz.solved);
  if (!pz.solved && !pz.failed && pz.moves >= pz.P.m && !diceBusy() && !c.anim && !pz.check) {
    // 解けなかった：仰向けに倒れて魂が抜け、少ししたら自動でやり直す
    pz.failed = true; c.tricks = null; c.faint = { t: 0 }; pz.retryT = PZ_RETRY;
    audio.sfx('over'); pzUI();
  }
  if (c.faint) c.faint.t += dt;
  if (pz.retryT > 0 && pz.failed) { pz.retryT -= dt; if (pz.retryT <= 0) { pz.retryT = 0; pzSetup(pz.lv, pz.i, 'try'); } }
}
function pzUI() {
  const P = pz.P, [, name, sub] = PZ_LEVELS.find((l) => l[0] === pz.lv);
  $('pzname').textContent = `${name} ${sub} No.${pz.i + 1}${pzIsDone(pz.lv, pz.i) ? ' ✔' : ''}`;
  $('pzgoal').textContent = pzGoalText(P);
  $('pzmoves').innerHTML = pz.phase === 'demo' ? `👀 お手本（答え）を見せています` :
    `サイコロを動かせるのは <b>${P.m}回</b>まで　あと <b class="${P.m - pz.moves <= 0 ? 'zero' : ''}">${Math.max(0, P.m - pz.moves)}回</b>`;
  $('pzmsg').textContent = pz.phase === 'demo' ? (pz.demoDone ? 'これで達成！自分でもやってみよう' : '')
    : pz.solved ? `クリア！（${pz.moves}手）${pz.autoNext > 0 ? '　まもなく次の問題へ…' : ''}` : pz.failed ? (pz.retryT > 0 ? '回数を使い切った……まもなくやり直し（「1手もどす」で続きから）' : '回数を使い切った……「1手もどす」か「やり直す」で')
    : '歩く・跳ぶ・飛び降りるは回数に入らない。沈んだサイコロは、次にサイコロを動かすと消える';
  $('pzmsg').className = pz.solved ? 'ok' : pz.failed ? 'ng' : '';
  $('pzundo').hidden = pz.phase !== 'try';
  $('pzundo').disabled = !pz.history.length;
  $('pzretry').textContent = pz.phase === 'try' ? 'やり直す' : '自分でやる';
  $('pzretry').classList.toggle('glow', pz.phase === 'demo' && pz.demoDone || pz.failed);
  $('pzans').textContent = pz.phase === 'demo' ? 'もう一度見る' : '答えを見る';
  // 前後の問題（段階の端では隣の段階へ。最初・最後の問題では押せない／一覧へ）
  const nx = pzNeighbor(1), pv = pzNeighbor(-1);
  $('pznext').textContent = !nx ? '一覧へ' : nx[0] !== pz.lv ? '次の段階へ ▶' : '次の問題 ▶';
  $('pznext').classList.toggle('glow', pz.solved);
  $('pzprev').disabled = !pv;
}
// 前後の問題：[段階, 番号]（無ければ null）
function pzNeighbor(dir) {
  let li = PZ_LEVELS.findIndex((l) => l[0] === pz.lv), i = pz.i + dir;
  if (i >= 0 && i < PUZZLES[pz.lv].length) return [pz.lv, i];
  li += dir; if (li < 0 || li >= PZ_LEVELS.length) return null;
  const k = PZ_LEVELS[li][0]; return [k, dir > 0 ? 0 : PUZZLES[k].length - 1];
}
function pzGo(dir) {
  audio.sfx('ui');
  const n = pzNeighbor(dir);
  if (n) pzSetup(n[0], n[1], 'try'); else if (dir > 0) { pzTab = pz.lv; openPzList(); }
}
function pzUndo() {
  if (!pz || pz.phase !== 'try' || !pz.history.length || diceBusy() || creatures[0].anim) return;
  pzRestore(pz.history.pop()); pz.failed = false; pz.autoNext = 0; pz.retryT = 0; creatures[0].faint = null; audio.sfx('ui'); pzUI();
}
function renderPzList() {
  const lv = pzTab;
  $('pztabs').innerHTML = PZ_LEVELS.map(([k, n, sub]) => `<button class="sp${k === lv ? ' on' : ''}" data-l="${k}" title="${sub}">${n}<small>${sub}</small><small>${(pzDone[k] || []).length}/${PUZZLES[k].length}</small></button>`).join('');
  $('pzgrid').innerHTML = PUZZLES[lv].map((P, i) => `<button class="pzb${pzIsDone(lv, i) ? ' done' : ''}" data-i="${i}" title="${pzGoalText(P)}（${P.m}回）">${i + 1}<small>${P.m}手</small></button>`).join('');
}
let pzTab = 'l1';
function openPzList() {
  audio.init(); audio.sfx('ui');
  renderPzList();
  $('pzlist').classList.remove('hidden');
}
function startPuzzle(lv, i) {
  $('pzlist').classList.add('hidden');
  if (!pz) {
    saveSettings();
    const saved = {};
    for (const k of Object.keys(PZ_SETTINGS)) saved[k] = settings[k];
    Object.assign(settings, PZ_SETTINGS);
    pz = { saved };
    for (const id of ['title', 'over', 'pause']) $(id).classList.add('hidden');
    $('hud').classList.remove('hidden');
    document.body.classList.add('tutorial');
    $('pzpanel').classList.remove('hidden');
    startGameMusic();
  }
  pzSetup(lv, i, 'try');
}
function endPuzzle() {
  Object.assign(settings, pz.saved);
  pz = null;
  document.body.classList.remove('tutorial');
  $('pzpanel').classList.add('hidden');
  tutKey('');
  saveSettings();
}
$('pzbtn').addEventListener('click', openPzList);
$('pzlistclose').addEventListener('click', () => { audio.sfx('ui'); $('pzlist').classList.add('hidden'); if (pz) { /* お題の途中なら続ける */ } });
$('pztabs').addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) { pzTab = b.dataset.l; audio.sfx('ui'); renderPzList(); } });
$('pzgrid').addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) { audio.sfx('ui'); startPuzzle(pzTab, Number(b.dataset.i)); } });
$('pzundo').addEventListener('click', pzUndo);
$('pzretry').addEventListener('click', () => { audio.sfx('ui'); pzSetup(pz.lv, pz.i, 'try'); });
$('pzans').addEventListener('click', () => { audio.sfx('ui'); pzSetup(pz.lv, pz.i, 'demo'); });
$('pznext').addEventListener('click', () => pzGo(1));
$('pzprev').addEventListener('click', () => pzGo(-1));
$('pzmenu').addEventListener('click', () => { pzTab = pz.lv; openPzList(); });
$('pzquit').addEventListener('click', () => { audio.sfx('ui'); toTitle(); });

function startGame() {
  audio.init();
  audio.sfx('ui');
  saveSettings();
  fx.clear();
  buildBoard(settings.size, settings.dens / 100, makeSetups());
  $('endtxt').textContent = `${settings.endFill}%`;
  human = creatures.find((c) => !c.isAI) || null;
  followIdx = 0;
  elapsed = 0; spawnTimer = 0; level = 1; fill = 0; shake = 0;
  cam.yaw = cam.yawTarget = 0; cam.dist = settings.camFix ? fixDist() : 13; cam.pitchAdj = 0;
  if (settings.camFix) cam.target.set(0, 0, 0); else cam.target.copy(creatures[0].mesh.position);
  $('camfixbtn').classList.toggle('on', settings.camFix);
  held.clear();
  // カウントダウン（設定の秒数。0 ならすぐ始まる）
  state = 'ready'; readyT = settings.countdown * COUNT_STEP;
  if (readyT > 0) { bigText(String(settings.countdown), 2); audio.sfx('ui', 0.9); }
  for (const id of ['title', 'over', 'pause']) $(id).classList.add('hidden');
  $('hud').classList.remove('hidden');
  $('compass').classList.toggle('hidden', !human);
  startGameMusic();
}

function endGame(reason) {
  state = 'over';
  held.clear();
  const sorted = [...creatures].sort((a, b) => b.score - a.score);
  const win = human && sorted[0] === human && creatures.length > 1;
  let title = reason === 'time' ? 'タイムアップ！' : '盤面がいっぱい！';
  if (win) title = 'あなたの勝ち！🎉';
  else if (creatures.length > 1 && human) title += `　あなたは ${sorted.indexOf(human) + 1} 位`;
  $('overtitle').textContent = title;
  $('ranking').innerHTML = '<tr><th></th><th>なまえ</th><th>しゅるい</th><th>スコア</th><th>最大チェイン</th><th>消した数</th></tr>' +
    sorted.map((c, i) => `<tr class="${c === human ? 'me' : ''}"><td>${i + 1}</td>
      <td><span class="dot" style="background:${c.slotColor}"></span>${c.name}</td>
      <td>${SPECIES[c.species].name}（${SPECIES[c.species].colorNames[c.color]}）</td>
      <td class="num">${c.score.toLocaleString()}</td><td class="num">${c.maxChain}</td><td class="num">${c.cleared}</td></tr>`).join('');
  $('fdetail').textContent = `${N}×${N}　${fmtTime(elapsed)}`;
  $('over').classList.remove('hidden');
  if (win || (!human) || creatures.length === 1) {
    audio.sfx('win');
    fx.confetti(creatures[0].mesh.position.clone().setY(2), 150, 1.5);
  } else audio.sfx('over');
}

// 一時停止中の音量（タイトルの設定と同じ値）
function syncPauseVol() {
  $('pbgmvol').value = settings.bgmVol; $('pbgmval').textContent = `${settings.bgmVol}%`;
  $('psevol').value = settings.seVol; $('pseval').textContent = `${settings.seVol}%`;
}
$('pbgmvol').addEventListener('input', (e) => { settings.bgmVol = Number(e.target.value); syncTitleUI(); syncPauseVol(); });
$('psevol').addEventListener('input', (e) => { settings.seVol = Number(e.target.value); syncTitleUI(); syncPauseVol(); audio.sfx('ui'); });
for (const id of ['pbgmvol', 'psevol']) $(id).addEventListener('change', (e) => { saveSettings(); e.target.blur(); });
// 再開ボタンの絵：止めた瞬間のゲームの1場面（自分の生き物のまわり）を小さく切り取る
const shotCam = new THREE.PerspectiveCamera(38, 1, 0.1, 200);
let shotCv = null;
function pauseShot() {
  const img = $('resumeshot');
  try {
    const c = human || creatures[0];
    const t = c ? c.mesh.position : cam.target;
    const yaw = cam.yaw + 0.5, el = 0.62, D = 6.2;
    shotCam.position.set(t.x + Math.sin(yaw) * Math.cos(el) * D, t.y + Math.sin(el) * D, t.z + Math.cos(yaw) * Math.cos(el) * D);
    shotCam.lookAt(t.x, t.y + 0.5, t.z);
    const pr = renderer.getPixelRatio(), H = window.innerHeight, S = Math.min(180, H, window.innerWidth);
    renderer.setViewport(0, 0, S, S); renderer.setScissor(0, 0, S, S); renderer.setScissorTest(true);
    const tags = creatures.filter((x) => x.label && x.label.visible); // 名札は写さない
    for (const x of tags) x.label.visible = false;
    try { renderer.render(scene, shotCam); } finally { for (const x of tags) x.label.visible = true; }
    renderer.setScissorTest(false); renderer.setViewport(0, 0, window.innerWidth, H);
    if (!shotCv) shotCv = document.createElement('canvas');
    const P = Math.round(S * pr); shotCv.width = shotCv.height = P;
    shotCv.getContext('2d').drawImage(renderer.domElement, 0, Math.round((H - S) * pr), P, P, 0, 0, P, P);
    img.src = shotCv.toDataURL('image/jpeg', 0.9);
    renderer.render(scene, camera);
    $('resumebtn').classList.add('shot');
  } catch (e) { $('resumebtn').classList.remove('shot'); }
}
function togglePause() {
  if (state === 'play') { pauseShot(); syncPauseVol(); syncShuffleBtn(); state = 'pause'; $('pause').classList.remove('hidden'); held.clear(); $('pauseaibtn').classList.toggle('hidden', !!(tut || pz || !creatures.some((c) => c.isAI))); }
  else if (state === 'pause') { state = 'play'; $('pause').classList.add('hidden'); }
}
function toTitle() {
  if (tut) endTutorial();
  if (pz) endPuzzle();
  state = 'title';
  for (const id of ['over', 'pause', 'hud']) $(id).classList.add('hidden');
  $('title').classList.remove('hidden');
  setupTitleScene();
  if (audio.ctx) audio.play(settings.bgm !== 'auto' && settings.bgm !== 'shuffle' ? Number(settings.bgm) : 0);
}

// ---- タイトル画面の UI ----
const sizeIn = $('size'), densIn = $('dens'), playersIn = $('players');
const bgmSel = $('bgmsel');
bgmSel.innerHTML = '<option value="auto">おまかせ（順番）</option><option value="shuffle">シャッフル</option>' +
  SONGS.map((s, i) => `<option value="${i}">${i + 1}. ${s.title}</option>`).join('');

const fmtSec = (t) => `${+t.toFixed(3)}秒`; // 1/8 秒きざみ（例 2.125秒）
function syncTitleUI() {
  $('camfix').value = settings.camFix ? 'fix' : 'follow';
  sizeIn.value = settings.size; densIn.value = settings.dens; playersIn.value = settings.players;
  $('control').value = settings.control; $('timelimit').value = settings.time; $('timeval').textContent = settings.time > 0 ? fmtTime(settings.time) : 'なし'; $('quality').value = settings.quality; syncAiSummary();
  bgmSel.value = settings.bgm; $('bgmvol').value = settings.bgmVol; $('sevol').value = settings.seVol;
  $('sizeval').textContent = `${settings.size} × ${settings.size}`;
  $('densval').textContent = `${settings.dens}%`;
  $('endfill').value = settings.endFill; $('endfillval').textContent = `${settings.endFill}%`;
  $('endtxt').textContent = `${settings.endFill}%`;
  $('playersval').textContent = `${settings.players}人`;
  $('fxlevel').value = settings.fxLevel;
  $('onerange').value = settings.oneRange === 'all' ? 'all' : 'link';
  $('maxstack').value = settings.maxStack; $('maxstackval').textContent = settings.maxStack === 1 ? '積めない' : `${settings.maxStack}段`;
  $('pushmax').value = settings.pushMax; $('pushmaxval').textContent = `${settings.pushMax}段`;
  $('countdown').value = settings.countdown; $('countdownval').textContent = settings.countdown ? `${settings.countdown}カウント（${+(settings.countdown * COUNT_STEP).toFixed(1)}秒）` : 'なし';
  $('climb').value = settings.climb; $('climbval').textContent = `${settings.climb}段`;
  $('jump1h').value = settings.jump1H; $('jump1hval').textContent = `${settings.jump1H}段`;
  $('throwmax').value = settings.throwMax; $('throwmaxval').textContent = `${settings.throwMax}マス`;
  $('chainrate').value = settings.chainRate; $('spawn').value = settings.spawn;
  $('chainval').textContent = settings.chainRate === 0 ? 'なし' : `+${fmtMul(settings.chainRate)}ずつ`;
  $('chainhint').textContent = `2連鎖 ×${fmtMul(chainMul(2))}・3連鎖 ×${fmtMul(chainMul(3))}・5連鎖 ×${fmtMul(chainMul(5))}`;
  $('spawnval').textContent = `${settings.spawn}%`;
  $('riseTime').value = settings.riseTime; $('riseval').textContent = fmtSec(settings.riseTime);
  $('risehint').textContent = settings.riseTime === 0 ? '一瞬で湧き上がる' : `${fmtSec(settings.riseTime)}かけて湧き上がる（初期0.875秒）`;
  $('sinkTime').value = settings.sinkTime; $('sinkval').textContent = fmtSec(settings.sinkTime);
  $('sinkhint').textContent = `${fmtSec(settings.sinkTime)}かけて沈みきる・その間は上に乗って連鎖できる（初期1秒）`;
  $('spawnhint').textContent = settings.spawn === 0 ? '新しいサイコロは出てきません' : settings.spawn < 70 ? 'のんびり' : settings.spawn <= 130 ? 'ふつう' : settings.spawn <= 200 ? 'はやい' : settings.spawn <= 400 ? 'とてもはやい' : settings.spawn <= 700 ? 'すごくはやい' : settings.spawn <= 1500 ? 'あふれる！' : 'あっという間に埋まる！';
  audio.bgmVol = settings.bgmVol / 100; audio.seVol = settings.seVol / 100;
  for (const k of PARTS) { audio.partVol[k] = (settings.partVol[k] ?? 100) / 100; const el = $('pv_' + k); if (el) { el.value = settings.partVol[k] ?? 100; $('pvv_' + k).textContent = `${settings.partVol[k] ?? 100}%`; } }
  audio.applyVolume();
  renderPicker();
}
sizeIn.addEventListener('input', () => { settings.size = Number(sizeIn.value); syncTitleUI(); });
densIn.addEventListener('input', () => {
  settings.dens = Number(densIn.value);
  // 初期量は終わる量より少なくしておく
  if (settings.endFill < settings.dens + 5) settings.endFill = Math.min(95, settings.dens + 5);
  syncTitleUI();
});
$('endfill').addEventListener('input', (e) => {
  settings.endFill = Number(e.target.value);
  if (settings.dens > settings.endFill - 5) settings.dens = Math.max(10, settings.endFill - 5);
  syncTitleUI();
});
playersIn.addEventListener('input', () => { settings.players = Number(playersIn.value); syncTitleUI(); });
$('fxlevel').addEventListener('change', (e) => { settings.fxLevel = e.target.value; saveSettings(); });
$('onerange').addEventListener('change', (e) => { settings.oneRange = e.target.value; saveSettings(); });
$('maxstack').addEventListener('input', (e) => { settings.maxStack = Number(e.target.value); syncTitleUI(); });
$('pushmax').addEventListener('input', (e) => { settings.pushMax = Number(e.target.value); syncTitleUI(); });
$('countdown').addEventListener('input', (e) => { settings.countdown = Number(e.target.value); syncTitleUI(); });
$('climb').addEventListener('input', (e) => { settings.climb = Number(e.target.value); syncTitleUI(); });
$('jump1h').addEventListener('input', (e) => { settings.jump1H = Number(e.target.value); syncTitleUI(); });
$('throwmax').addEventListener('input', (e) => { settings.throwMax = Number(e.target.value); syncTitleUI(); });
$('chainrate').addEventListener('input', (e) => { settings.chainRate = Number(e.target.value); syncTitleUI(); });
$('spawn').addEventListener('input', (e) => { settings.spawn = Number(e.target.value); syncTitleUI(); });
$('riseTime').addEventListener('input', (e) => { settings.riseTime = Number(e.target.value); syncTitleUI(); });
$('sinkTime').addEventListener('input', (e) => { settings.sinkTime = Number(e.target.value); syncTitleUI(); });
for (const [id, key, el0, d] of [['riseminus', 'riseTime', 'riseTime', -0.125], ['riseplus', 'riseTime', 'riseTime', 0.125], ['sinkminus', 'sinkTime', 'sinkTime', -0.125], ['sinkplus', 'sinkTime', 'sinkTime', 0.125],
  ['chainminus', 'chainRate', 'chainrate', -1 / 32], ['chainplus', 'chainRate', 'chainrate', 1 / 32]]) {
  $(id).addEventListener('click', () => {
    const el = $(el0); settings[key] = snap(settings[key] + d, Math.abs(d), Number(el.min), Number(el.max));
    audio.sfx('ui'); syncTitleUI();
  });
}
$('control').addEventListener('change', (e) => { settings.control = e.target.value; syncTitleUI(); });
$('ailevel').addEventListener('change', (e) => {
  const p = e.target.value;
  if (p in AI_LEVELS) settings.aiSlots = settings.aiSlots.map((o) => ({ preset: p, ...AI_LEVELS[p], auto: [...AUTO_DEFAULT], off: [...OFF_DEFAULT], species: o.species ?? -1, color: o.color ?? -1 }));
  syncAiSummary();
});

// ---- CPU の細かい設定 ----
let aiTab = 0;
const cpuCount = () => (settings.control === 'human' ? settings.players - 1 : settings.players);
function syncAiSummary() {
  const n = cpuCount();
  const used = settings.aiSlots.slice(0, Math.max(1, n)).map((s) => s.preset);
  const same = used.every((p) => p === used[0]);
  const sel = $('ailevel');
  sel.querySelector('option[value=mixed]').hidden = same;
  sel.value = same ? (used[0] === 'custom' ? 'custom' : used[0]) : 'mixed';
}
function renderAiPanel() {
  const n = cpuCount();
  if (aiTab >= n) aiTab = 0;
  $('aitabs').innerHTML = n === 0 ? '<p>CPUはいません（人数を2人以上にしてください）</p>' :
    Array.from({ length: n }, (_, i) => `<button class="sp${i === aiTab ? ' on' : ''}" data-i="${i}">CPU${i + 1}<small>${AI_LEVEL_NAMES[settings.aiSlots[i].preset]}</small></button>`).join('');
  const slot = settings.aiSlots[aiTab];
  $('aipresets').innerHTML = n === 0 ? '' : Object.keys(AI_LEVELS).map((k) =>
    `<button class="sp${slot.preset === k ? ' on' : ''}" data-p="${k}">${AI_LEVEL_NAMES[k]}</button>`).join('') +
    `<span class="custom${slot.preset === 'custom' ? ' on' : ''}">カスタム</span>`;
  const auto = Array.isArray(slot.auto) ? slot.auto : [], off = Array.isArray(slot.off) ? slot.off : [];
  const eff = resolveAuto(slot, settings);
  const offRow = (d) => `<div class="albl"><span class="ttl">${d.label} <label class="auto"><input type="checkbox" data-off="${d.key}" ${off.includes(d.key) ? 'checked' : ''}/>無効</label> <span class="val" data-v="${d.key}">${off.includes(d.key) ? '無効' : d.fmt(slot[d.key])}</span></span><input type="range" data-k="${d.key}" min="${d.min}" max="${d.max}" step="${d.step}" value="${slot[d.key]}" ${off.includes(d.key) ? 'disabled' : ''}/></div>`;
  $('aisliders').innerHTML = n === 0 ? '' : AI_PARAM_DEFS.map((d) => d.type === 'bool'
    ? `<label class="chk"><input type="checkbox" data-k="${d.key}" ${slot[d.key] ? 'checked' : ''}/> ${d.label}</label>`
    : d.off ? offRow(d)
    : `<${d.auto ? 'div class="albl"' : 'label'}><span class="ttl">${d.label}${d.auto ? ` <label class="auto"><input type="checkbox" data-auto="${d.key}" ${auto.includes(d.key) ? 'checked' : ''}/>自動</label>` : ''} <span class="val" data-v="${d.key}">${auto.includes(d.key) ? `自動・${d.fmt(eff[d.key])}` : d.fmt(slot[d.key])}</span></span><input type="range" data-k="${d.key}" min="${d.min}" max="${d.max}" step="${d.step}" value="${auto.includes(d.key) ? eff[d.key] : slot[d.key]}" ${auto.includes(d.key) ? 'disabled' : ''}/></${d.auto ? 'div' : 'label'}>`).join('');
  $('aicopy').hidden = n < 2;
  // キャラクター
  if (n === 0) { $('aichar').innerHTML = ''; return; }
  const sp = slot.species ?? -1, col = slot.color ?? -1;
  const spDef = sp >= 0 ? SPECIES[sp] : null;
  $('aichar').innerHTML = `
    <div class="aichead">キャラクター：<b>${spDef ? spDef.name : 'おまかせ'}${spDef ? `（${col >= 0 ? spDef.colorNames[col] : '色おまかせ'}）` : ''}</b></div>
    <div class="aisp"><button class="sp${sp < 0 ? ' on' : ''}" data-s="-1"><span class="ic q">?</span>おまかせ</button>${SPECIES.map((d, i) =>
      `<button class="sp${i === sp ? ' on' : ''}" data-s="${i}">${spIcon(i, i === sp ? col : 0)}${d.name}</button>`).join('')}</div>
    ${spDef ? `<div class="aicol"><button class="sw rnd${col < 0 ? ' on' : ''}" data-c="-1" title="おまかせ">?</button>${spDef.colors.map((cc, i) =>
      `<button class="sw${i === col ? ' on' : ''}" data-c="${i}" title="${spDef.colorNames[i]}" style="background:#${cc.toString(16).padStart(6, '0')}"></button>`).join('')}</div>` : ''}`;
  aiPreviewSet(sp, col);
}
$('aichar').addEventListener('click', (e) => {
  const b = e.target.closest('button'); if (!b) return;
  const slot = settings.aiSlots[aiTab];
  if (b.dataset.s !== undefined) { slot.species = Number(b.dataset.s); slot.color = -1; }
  if (b.dataset.c !== undefined) slot.color = Number(b.dataset.c);
  audio.sfx('ui'); renderAiPanel();
});
$('aibtn').addEventListener('click', () => { audio.init(); audio.sfx('ui'); renderAiPanel(); $('aipanel').classList.remove('hidden'); });
$('aiclose').addEventListener('click', () => { $('aipanel').classList.add('hidden'); saveSettings(); syncAiSummary(); if (state === 'pause') applyAiToGame(); });
// 一時停止中に CPU設定 を開く。閉じたら、いま遊んでいる CPU にすぐ反映する
$('pauseaibtn').addEventListener('click', () => { audio.sfx('ui'); renderAiPanel(); $('aipanel').classList.remove('hidden'); });
function applyAiToGame() {
  if (tut || pz) return;
  creatures.filter((c) => c.isAI).forEach((c, k) => {
    const slot = settings.aiSlots[k]; if (!slot) return;
    const ai = resolveAuto(slot, settings);
    const sp = slot.species >= 0 ? slot.species : c.species, col = slot.color >= 0 ? slot.color : c.color;
    if (sp !== c.species || col !== c.color) {
      scene.remove(c.mesh); c.mesh = buildCreature(sp, col); scene.add(c.mesh);
      c.species = sp; c.color = col;
      if (settings.control !== 'human') { c.name = SPECIES[sp].name; scene.remove(c.label); c.label = makeLabel(c.name, c.slotColor); scene.add(c.label); }
    }
    const S = SPECIES[sp];
    Object.assign(c, { ai, aiName: AI_LEVEL_NAMES[slot.preset], rollT: ROLL_TIME * S.roll / (ai.rollSpeed || 1), walkT: WALK_TIME * S.walk / (ai.walkSpeed || 1),
      jumpT: JUMP_TIME * S.jump / (ai.jumpSpeed || 1), jumpSpd: ai.jumpSpeed || 1, jumpArc: ai.jumpArc || 1, flipArc: ai.flipArc || 1 });
    c.thinkT = Math.min(c.thinkT, 0.3);
  });
  toast('CPUの設定を反映しました');
}
$('aitabs').addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) { aiTab = Number(b.dataset.i); renderAiPanel(); } });
$('aipresets').addEventListener('click', (e) => {
  const b = e.target.closest('button'); if (!b) return;
  const old = settings.aiSlots[aiTab];
  settings.aiSlots[aiTab] = { preset: b.dataset.p, ...AI_LEVELS[b.dataset.p], auto: [...AUTO_DEFAULT], off: [...OFF_DEFAULT], species: old.species ?? -1, color: old.color ?? -1 };
  renderAiPanel();
});
$('aisliders').addEventListener('input', (e) => {
  const slot = settings.aiSlots[aiTab];
  const ak = e.target.dataset.auto;
  if (ak) {
    // 「自動」の切り替え：他の自動の値にも影響するので描き直す
    const auto = (Array.isArray(slot.auto) ? slot.auto : []).filter((x) => x !== ak);
    if (e.target.checked) auto.push(ak);
    slot.auto = auto; slot.preset = 'custom'; renderAiPanel(); return;
  }
  const ok = e.target.dataset.off;
  if (ok) {
    // 「無効」の切り替え（積みたがる度合いは自動の頻度にも効くので描き直す）
    const off = (Array.isArray(slot.off) ? slot.off : []).filter((x) => x !== ok);
    if (e.target.checked) off.push(ok);
    slot.off = off; slot.preset = 'custom'; renderAiPanel(); return;
  }
  const k = e.target.dataset.k; if (!k) return;
  slot[k] = e.target.type === 'checkbox' ? e.target.checked : Number(e.target.value);
  slot.preset = 'custom';
  const def = AI_PARAM_DEFS.find((d) => d.key === k);
  const vEl = $('aisliders').querySelector(`[data-v="${k}"]`);
  if (def.fmt && vEl) vEl.textContent = def.fmt(slot[k]);
  // 自動の項目は他の設定に合わせて変わるので表示を更新
  if (Array.isArray(slot.auto) && slot.auto.length) {
    const eff = resolveAuto(slot, settings);
    for (const a of slot.auto) {
      const d = AI_PARAM_DEFS.find((x) => x.key === a), v = $('aisliders').querySelector(`[data-v="${a}"]`), r = $('aisliders').querySelector(`input[data-k="${a}"]`);
      if (d && v) v.textContent = `自動・${d.fmt(eff[a])}`; if (r) r.value = eff[a];
    }
  }
  $('aitabs').querySelector('.on small').textContent = AI_LEVEL_NAMES.custom;
  $('aipresets').querySelectorAll('button').forEach((b) => b.classList.remove('on'));
  $('aipresets').querySelector('.custom').classList.add('on');
});
// 100% を超えられる項目：スライダーを動かしている間、つまみの上に説明の吹き出しを出す
const aiTip = document.createElement('div'); aiTip.id = 'aitip'; aiTip.hidden = true; document.body.appendChild(aiTip);
let aiTipTimer = 0;
function showAiTip(el) {
  const def = AI_PARAM_DEFS.find((d) => d.key === el.dataset.k);
  if (!def || !def.tip || def.max <= 1 || el.disabled) return;
  clearTimeout(aiTipTimer);
  aiTip.innerHTML = aiTipText(def, Number(el.value)); aiTip.hidden = false;
  const r = el.getBoundingClientRect(), f = (Number(el.value) - def.min) / (def.max - def.min);
  const x = r.left + 8 + f * (r.width - 16), w = aiTip.offsetWidth, h = aiTip.offsetHeight;
  const left = Math.max(6, Math.min(window.innerWidth - w - 6, x - w / 2));
  const below = r.top - h - 12 < 4; // 上に入らない時は下に出す
  aiTip.style.left = `${left}px`; aiTip.style.top = `${below ? r.bottom + 12 : r.top - h - 12}px`;
  aiTip.classList.toggle('below', below);
  aiTip.style.setProperty('--ax', `${Math.max(12, Math.min(w - 12, x - left))}px`);
}
const hideAiTip = (ms = 1200) => { clearTimeout(aiTipTimer); aiTipTimer = setTimeout(() => { aiTip.hidden = true; }, ms); };
$('aisliders').addEventListener('input', (e) => { if (e.target.type === 'range') showAiTip(e.target); });
$('aisliders').addEventListener('pointerdown', (e) => { if (e.target.type === 'range') showAiTip(e.target); });
$('aisliders').addEventListener('focusin', (e) => { if (e.target.type === 'range') showAiTip(e.target); });
for (const ev of ['pointerup', 'pointercancel', 'focusout']) $('aisliders').addEventListener(ev, () => hideAiTip());
$('aisliders').addEventListener('scroll', () => hideAiTip(0), true);
$('aiclose').addEventListener('click', () => hideAiTip(0));
$('aicopy').addEventListener('click', () => {
  const src = settings.aiSlots[aiTab];
  settings.aiSlots = settings.aiSlots.map((o) => ({ ...src, auto: [...(src.auto || [])], off: [...(src.off || [])], species: o.species ?? -1, color: o.color ?? -1 }));
  audio.sfx('ui'); renderAiPanel();
});
$('camfix').addEventListener('change', (e) => { settings.camFix = e.target.value === 'fix'; saveSettings(); });
$('quality').addEventListener('change', (e) => {
  settings.quality = e.target.value; saveSettings(); applyQuality();
  if (state === 'title') setupTitleScene();
});
$('timelimit').addEventListener('input', (e) => { settings.time = Number(e.target.value); syncTitleUI(); });
for (const [id, d] of [['timeminus', -15], ['timeplus', 15]]) {
  $(id).addEventListener('click', () => { settings.time = Math.max(0, Math.min(Number($("timelimit").max), settings.time + d)); audio.sfx('ui'); syncTitleUI(); });
}
bgmSel.addEventListener('change', (e) => {
  settings.bgm = e.target.value; audio.init();
  if (settings.bgm !== 'auto' && settings.bgm !== 'shuffle') audio.play(Number(settings.bgm));
});
$('bgmvol').addEventListener('input', (e) => { settings.bgmVol = Number(e.target.value); syncTitleUI(); });
// BGMの声部ごとの音量（0〜200%）
$('partvols').innerHTML = PARTS.map((k) => `<span class="row2 pv">${PART_NAMES[k]} <input id="pv_${k}" type="range" min="0" max="200" step="5" value="100" style="flex:1" /><b id="pvv_${k}">100%</b></span>`).join('');
$('partvols').addEventListener('input', (e) => { const k = e.target.id.replace('pv_', ''); if (!PARTS.includes(k)) return; settings.partVol[k] = Number(e.target.value); syncTitleUI(); });
$('partvols').addEventListener('change', () => saveSettings());
$('sevol').addEventListener('input', (e) => { settings.seVol = Number(e.target.value); syncTitleUI(); audio.sfx('ui'); });
$('startbtn').addEventListener('click', startGame);
$('retrybtn').addEventListener('click', startGame);
$('titlebtn').addEventListener('click', toTitle);
$('resumebtn').addEventListener('click', togglePause);
$('quitbtn').addEventListener('click', toTitle);
$('nextsongbtn').addEventListener('click', nextSong);
$('shufflebtn').addEventListener('click', toggleShuffle);
$('prevsongbtn').addEventListener('click', prevSong);
// 曲名の上でホイールを回すと曲を切り替える（下へ = 次の曲・上へ = 前の曲）
let songWheelT = 0;
$('pausesong').addEventListener('wheel', (e) => {
  e.preventDefault();
  const now = performance.now();
  if (now - songWheelT < 250 || Math.abs(e.deltaY) < 1) return; // 1回の回転で何曲も飛ばないように
  songWheelT = now;
  if (e.deltaY > 0) nextSong(); else prevSong();
}, { passive: false });

// ---- 生き物選び（プレビュー付き） ----
const pvCanvas = $('preview');
const pvRenderer = new THREE.WebGLRenderer({ canvas: pvCanvas, antialias: true, alpha: true });
pvRenderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
pvRenderer.setSize(160, 160, false);
pvRenderer.outputColorSpace = THREE.SRGBColorSpace;
const pvScene = new THREE.Scene();
pvScene.add(new THREE.HemisphereLight(0xffffff, 0x8899aa, 1.8));
const pvLight = new THREE.DirectionalLight(0xffffff, 1.6); pvLight.position.set(2, 3, 3); pvScene.add(pvLight);
const pvCam = new THREE.PerspectiveCamera(30, 1, 0.1, 20);
pvCam.position.set(0, 1.0, 2.6); pvCam.lookAt(0, 0.42, 0);
let pvMesh = null;
const pvPedestal = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.6, 0.08, 40), new THREE.MeshStandardMaterial({ color: 0xffe9a8 }));
pvPedestal.position.y = -0.04; pvScene.add(pvPedestal);

// 生き物選びのボタンに付けるアイコン（種類と色ごとに1度だけ小さく描いて画像にしておく）
const iconCache = new Map();
let iconR = null, iconScene = null, iconCam = null;
function speciesIcon(i, c = 0) {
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
// 選んでいる生き物は選んだ色で、ほかは1番目の色で
const spIcon = (i, c = 0) => { const u = speciesIcon(i, Math.max(0, c)); return u ? `<img class="ic" src="${u}" alt=""/>` : ''; };

// CPU 設定画面のプレビュー
const aiPvRenderer = new THREE.WebGLRenderer({ canvas: $('aipreview'), antialias: true, alpha: true });
aiPvRenderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
aiPvRenderer.setSize(120, 120, false);
aiPvRenderer.outputColorSpace = THREE.SRGBColorSpace;
const aiPvScene = new THREE.Scene();
aiPvScene.add(new THREE.HemisphereLight(0xffffff, 0x8899aa, 1.8));
const aiPvLight = new THREE.DirectionalLight(0xffffff, 1.6); aiPvLight.position.set(2, 3, 3); aiPvScene.add(aiPvLight);
let aiPvMesh = null, aiPvQ = null;
function aiPreviewSet(sp, col) {
  if (aiPvMesh) aiPvScene.remove(aiPvMesh);
  if (aiPvQ) aiPvScene.remove(aiPvQ);
  aiPvMesh = aiPvQ = null;
  if (sp >= 0) {
    aiPvMesh = buildCreature(sp, col >= 0 ? col : 0);
    aiPvMesh.scale.setScalar(1);
    aiPvScene.add(aiPvMesh);
  } else {
    const c = document.createElement('canvas'); c.width = c.height = 128;
    const g = c.getContext('2d'); g.fillStyle = '#ffe27a'; g.font = 'bold 100px sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('?', 64, 70);
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
    aiPvQ = new THREE.Sprite(new THREE.SpriteMaterial({ map: t })); aiPvQ.position.y = 0.45; aiPvQ.scale.setScalar(0.8);
    aiPvScene.add(aiPvQ);
  }
}

function renderPicker() {
  $('species').innerHTML = SPECIES.map((s, i) => `<button class="sp${i === settings.species ? ' on' : ''}" data-i="${i}">${spIcon(i, i === settings.species ? settings.color : 0)}${s.name}</button>`).join('');
  const sp = SPECIES[settings.species];
  $('colors').innerHTML = sp.colors.map((c, i) =>
    `<button class="sw${i === settings.color ? ' on' : ''}" data-i="${i}" title="${sp.colorNames[i]}" style="background:#${c.toString(16).padStart(6, '0')}"></button>`).join('');
  $('pickname').textContent = `${sp.name}（${sp.colorNames[settings.color]}）`;
  // 能力値（10段階）：10マスのバーと数字で
  const bar = (n) => `<i class="ab">${'<b></b>'.repeat(n)}${'<u></u>'.repeat(10 - n)}</i><em>${n}</em>`;
  $('pickstats').innerHTML = ['ころがし', 'あるき', 'ジャンプ'].map((t, k) => `<span>${t}</span>${bar(sp.ab[k])}`).join('');
  if (pvMesh) pvScene.remove(pvMesh);
  pvMesh = buildCreature(settings.species, settings.color);
  pvMesh.scale.setScalar(1);
  pvScene.add(pvMesh);
  $('picker').classList.toggle('dim', settings.control !== 'human');
}
$('species').addEventListener('click', (e) => {
  const b = e.target.closest('button'); if (!b) return;
  settings.species = Number(b.dataset.i); settings.color = 0; audio.init(); audio.sfx('ui'); renderPicker();
});
$('colors').addEventListener('click', (e) => {
  const b = e.target.closest('button'); if (!b) return;
  settings.color = Number(b.dataset.i); audio.sfx('ui'); renderPicker();
});

window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
  dynRes.cool = 2;
});

// タイトル背景：全種類の生き物が並ぶデモ盤面
function setupTitleScene() {
  const demo = SPECIES.map((s, i) => ({ name: s.name, isAI: true, species: i, color: Math.floor(Math.random() * 5) })).slice(0, 6);
  buildBoard(24, 0.35, demo);
  human = null;
  for (const c of creatures) c.label.visible = false;
  cam.target.set(0, 0, 0); cam.dist = 22;
}

// 初回の操作で音を鳴らし始める
let titleMusicStarted = false;
window.addEventListener('pointerdown', () => {
  if (!titleMusicStarted && state === 'title') {
    titleMusicStarted = true; audio.init();
    if (!audio.timer) audio.play(settings.bgm !== 'auto' && settings.bgm !== 'shuffle' ? Number(settings.bgm) : 0);
  }
});

syncTitleUI();
applyQuality();
setupTitleScene();

let last = performance.now();
let testHold = false; // テスト用：true の間は画面の更新ループがゲームを進めない（テストが step で進める）
function loop(now) {
  const realDt = (now - last) / 1000;
  const dt = Math.min(0.05, realDt);
  last = now;
  autoResolution(realDt);
  if (state === 'title') {
    cam.yawTarget += dt * 0.15;
    // デモの生き物たちをのんびり歩かせる
    for (const c of creatures) {
      if (c.anim && c.anim.type === 'move') { c.anim.t += dt / c.anim.dur; if (c.anim.t >= 1) c.anim = null; }
      else if (!c.anim && Math.random() < dt * 0.8) {
        const dir = Math.floor(Math.random() * 4), [dx, dz] = DIRS[dir];
        c.facing = dir;
        if (at(c.x + dx, c.z + dz) && !creatureAt(c.x + dx, c.z + dz, c)) startMove(c, c.x + dx, c.z + dz, 'walk');
      }
    }
    if (pvMesh) { pvMesh.rotation.y += dt * 0.9; pvMesh.userData.body.scale.y = 1 + Math.sin(now / 300) * 0.03; }
    pvRenderer.render(pvScene, pvCam);
    if (!$('aipanel').classList.contains('hidden')) {
      if (aiPvMesh) aiPvMesh.rotation.y += dt * 0.9;
      aiPvRenderer.render(aiPvScene, pvCam);
    }
  }
  else if (!$('aipanel').classList.contains('hidden') && aiPvMesh) { aiPvMesh.rotation.y += dt * 0.9; aiPvRenderer.render(aiPvScene, pvCam); } // 一時停止中のCPU設定
  if (!testHold) update(dt);
  render(dt);
  requestAnimationFrame(loop);
}
requestAnimationFrame(loop);

// テスト用
window.__game = { renderer, scene, camera,
  get state() { return state; }, get cam() { return cam; }, get creatures() { return creatures; }, get human() { return human; },
  at, get N() { return N; }, dice: () => dice, act, startGame, createDie, removeDie, checkMatch, topValue, faceToward,
  settings, audio, aiStats, psStats, startTutorial, get pz() { return pz; }, startPuzzle, humanTrick, PUZZLES, pzSteps, pzUndo, get tut() { return tut; }, LESSONS, setState: (s) => { state = s; }, step: (dt) => update(dt), draw: (dt) => render(dt), seed: seedRandom, hold: (v) => { testHold = !!v; }, get elapsed() { return elapsed; }, get fill() { return fill; },
};
