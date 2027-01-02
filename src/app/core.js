// 描画の土台：レンダラー・シーン・カメラ・光・演出・音・サイコロの形と材質・視点・画質・DOM の取り出し
import * as THREE from '../../vendor/three.module.min.js';
import { CAMERA_FAR, DIE_FACE, LENS, QUALITY, SUN, WORLD } from '../data/display.js';
import { AudioSys } from '../audio.js';
import { FX } from '../fx.js';
import { saveExactSettings, saveSettingsWith, settings } from '../game/settings.js';
import { TOUCH } from '../gfx/device.js';
import { createQuality } from '../gfx/quality.js';
import { makeDiceAtlas, makeDiceGeometry } from '../gfx/dice-gfx.js';
import { G } from './state.js';

// ---------------------------------------------------------------------------
// レンダラー・シーン
// ---------------------------------------------------------------------------
const app = document.getElementById('app');
// 画素の細かいスマホでは、ふちのなめらか処理（MSAA）の差がほとんど見えないので、省いて軽くする
export const renderer = new THREE.WebGLRenderer({ antialias: !(TOUCH && window.devicePixelRatio >= 2), powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.outputColorSpace = THREE.SRGBColorSpace;
app.appendChild(renderer.domElement);

// scene 3D の世界／camera 視点（遠近法）。霧は遠くを空の色に溶かして、盤の外の端を目立たなくする
export const scene = new THREE.Scene();
scene.background = new THREE.Color(WORLD.back);
scene.fog = new THREE.Fog(...WORLD.fog);
export const camera = new THREE.PerspectiveCamera(LENS.fov, window.innerWidth / window.innerHeight, LENS.near, CAMERA_FAR);

scene.add(new THREE.HemisphereLight(...WORLD.sky));
// 光：空と地面から回り込む柔らかい光（Hemisphere）と、影を作る太陽（Directional）
export const sun = new THREE.DirectionalLight(0xffffff, WORLD.sun);
sun.castShadow = true;
sun.shadow.mapSize.set(QUALITY.auto.shadow, QUALITY.auto.shadow); // 絵の大きさは画質で変わる（gfx/quality.js）
[sun.shadow.camera.near, sun.shadow.camera.far] = SUN.shadow.reach;
sun.shadow.bias = SUN.shadow.bias;
scene.add(sun, sun.target);

// fx 粒・かけら・光の演出／audio 効果音と音楽
export const fx = new FX(scene, renderer.getPixelRatio());
fx.camera = camera;
export const audio = new AudioSys(); // 音

// ---------------------------------------------------------------------------
// サイコロのテクスチャとジオメトリ
// ---------------------------------------------------------------------------
// サイコロの形（立方体。角の形は設定で選ぶ）と、目の絵を並べたテクスチャ（アトラス）。全部のサイコロで共有する
export const diceGeo = makeDiceGeometry();
// 角の形を切り替える。全部の入れ物が同じ形を使っているので、中身だけを差し替える
let rounded = false;
export function setDiceRound(on) {
  if (on === rounded) return;
  rounded = on;
  const src = makeDiceGeometry(on);
  diceGeo.dispose(); // GPU に送ってある前の形を捨てる（次に描く時に送り直される）
  diceGeo.setIndex(src.index);
  for (const [name, attr] of Object.entries(src.attributes)) diceGeo.setAttribute(name, attr);
  diceGeo.boundingBox = diceGeo.boundingSphere = null;
}
export const diceMat = new THREE.MeshStandardMaterial({ map: makeDiceAtlas(renderer), roughness: DIE_FACE.rough }); // サイコロの材質（6つの目を1枚にまとめた絵）

// ---------------------------------------------------------------------------
// 画質（自動のときはフレームの重さを見て解像度を上げ下げする）
// ---------------------------------------------------------------------------
// 設定を保存する。チュートリアル・お題の間は、遊ぶ前の設定の方を保存する（お題用の設定を残さない）
// 再生の間は、記録の設定を端末に残さないように、遊ぶ前の設定を書く（音量と画質は、いまの値）
const replaySaved = () => { const { bgmVol, seVol, partVol, quality, shadows } = settings; return { ...G.replayKeep, bgmVol, seVol, partVol, quality, shadows }; }; // 記録の設定は 1 つも混ぜない
export const saveSettings = () => (G.replayKeep ? saveExactSettings(replaySaved()) : saveSettingsWith(G.tut ? G.tut.saved : G.pz ? G.pz.saved : null));
export const { qcfg, applyQuality, autoResolution, dynRes, maxPR } = createQuality(renderer, scene, sun);

// cam：視点の状態。yaw 横の回転（Target は目標値で、そこへなめらかに近づく）／dist 距離／pitch 見下ろす角／target 見ている点
export const cam = { yaw: 0, yawTarget: 0, dist: 13, pitch: 0.95, pitchAdj: 0, target: new THREE.Vector3() };
// 入力方向の基準にする、カメラに一番近い 90° の向き
export const camQuadrant = () => ((Math.round(cam.yawTarget / (Math.PI / 2)) % 4) + 4) % 4;
// DOM の取り出し
export const $ = (id) => document.getElementById(id);

// 画面をおおう窓（設定・一覧・一時停止・結果など）が1つでも開いているか（タイトルは窓ではなく盤面なので除く）
export const windowOpen = () => !!document.querySelector('.overlay:not(.hidden):not(#title)');
