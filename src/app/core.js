// 描画の土台：レンダラー・シーン・カメラ・光・演出・音・サイコロの形と材質・視点・画質・DOM の取り出し
import * as THREE from '../../vendor/three.module.min.js';
import { CAMERA_FAR, WORLD } from '../data/display.js';
import { AudioSys } from '../audio.js';
import { FX } from '../fx.js';
import { saveSettingsWith } from '../game/settings.js';
import { createQuality } from '../gfx/quality.js';
import { makeDiceAtlas, makeDiceGeometry } from '../gfx/dice-gfx.js';
import { G } from './state.js';

// ---------------------------------------------------------------------------
// レンダラー・シーン
// ---------------------------------------------------------------------------
const app = document.getElementById('app');
// スマートフォン・タブレット（指で触る画面）。画素の細かい画面ではふちのなめらか処理（MSAA）の差がほとんど見えないので止めて軽くする
// TOUCH：指で触る画面か（スマホ・タブレット。軽くするための分かれ道に使う）
export const TOUCH = typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches;
// 画素の細かいスマホでは、ふちのなめらか処理を省いて軽くする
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
export const camera = new THREE.PerspectiveCamera(45, window.innerWidth / window.innerHeight, 0.1, CAMERA_FAR); // カメラ（画角 45 度）

scene.add(new THREE.HemisphereLight(...WORLD.sky));
// 光：空と地面から回り込む柔らかい光（Hemisphere）と、影を作る太陽（Directional）
export const sun = new THREE.DirectionalLight(0xffffff, WORLD.sun);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
sun.shadow.camera.near = 1; sun.shadow.camera.far = 80;
sun.shadow.bias = -0.0008;
scene.add(sun, sun.target);

// fx 粒・かけら・光の演出／audio 効果音と音楽
export const fx = new FX(scene, renderer.getPixelRatio());
fx.camera = camera;
export const audio = new AudioSys(); // 音

// ---------------------------------------------------------------------------
// サイコロのテクスチャとジオメトリ
// ---------------------------------------------------------------------------
// サイコロの形（角が丸い立方体）と、目の絵を並べたテクスチャ（アトラス）。全部のサイコロで共有する
export const diceGeo = makeDiceGeometry();
export const diceMat = new THREE.MeshStandardMaterial({ map: makeDiceAtlas(renderer), roughness: 0.45 }); // サイコロの材質（6つの目を1枚にまとめた絵）

export { COUNT_STEP } from '../game/constants.js';

// ---------------------------------------------------------------------------
// 画質（自動のときはフレームの重さを見て解像度を上げ下げする）
// ---------------------------------------------------------------------------
// 設定を保存する。チュートリアル・お題の間は、遊ぶ前の設定の方を保存する（お題用の設定を残さない）
export const saveSettings = () => saveSettingsWith(G.tut ? G.tut.saved : G.pz ? G.pz.saved : null);
export const { qcfg, applyQuality, autoResolution, dynRes, maxPR } = createQuality(renderer, scene, sun);

// cam：視点の状態。yaw 横の回転（Target は目標値で、そこへなめらかに近づく）／dist 距離／pitch 見下ろす角／target 見ている点
export const cam = { yaw: 0, yawTarget: 0, dist: 13, pitch: 0.95, pitchAdj: 0, target: new THREE.Vector3() };
// 入力方向の基準にする、カメラに一番近い 90° の向き
export const camQuadrant = () => ((Math.round(cam.yawTarget / (Math.PI / 2)) % 4) + 4) % 4;
// DOM の取り出し
export const $ = (id) => document.getElementById(id);
