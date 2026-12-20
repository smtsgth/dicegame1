// 描画の土台：レンダラー・シーン・カメラ・光・演出・音・サイコロの形と材質・視点・画質・DOM の取り出し
import * as THREE from '../../vendor/three.module.min.js';
import { AudioSys } from '../audio.js';
import '../audio-synth.js'; // 楽器の合成を AudioSys に差し込む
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
export const TOUCH = typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches;
export const renderer = new THREE.WebGLRenderer({ antialias: !(TOUCH && window.devicePixelRatio >= 2), powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.outputColorSpace = THREE.SRGBColorSpace;
app.appendChild(renderer.domElement);

export const scene = new THREE.Scene();
scene.background = new THREE.Color(0x9fd4f0);
scene.fog = new THREE.Fog(0xcfe6ee, 60, 165);
export const camera = new THREE.PerspectiveCamera(45, window.innerWidth / window.innerHeight, 0.1, 400);

scene.add(new THREE.HemisphereLight(0xfff6e8, 0x6a7a99, 1.4));
export const sun = new THREE.DirectionalLight(0xffffff, 2.0);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
sun.shadow.camera.near = 1; sun.shadow.camera.far = 80;
sun.shadow.bias = -0.0008;
scene.add(sun, sun.target);

export const fx = new FX(scene, renderer.getPixelRatio());
fx.camera = camera;
export const audio = new AudioSys();

// ---------------------------------------------------------------------------
// サイコロのテクスチャとジオメトリ
// ---------------------------------------------------------------------------
export const diceGeo = makeDiceGeometry();
export const diceMat = new THREE.MeshStandardMaterial({ map: makeDiceAtlas(renderer), roughness: 0.45 });

export { COUNT_STEP } from '../game/constants.js';

// ---------------------------------------------------------------------------
// 画質（自動のときはフレームの重さを見て解像度を上げ下げする）
// ---------------------------------------------------------------------------
export const saveSettings = () => saveSettingsWith(G.tut ? G.tut.saved : G.pz ? G.pz.saved : null);
export const { qcfg, applyQuality, autoResolution, dynRes, maxPR } = createQuality(renderer, scene, sun);

export const cam = { yaw: 0, yawTarget: 0, dist: 13, pitch: 0.95, pitchAdj: 0, target: new THREE.Vector3() };
// 入力方向の基準にする、カメラに一番近い 90° の向き
export const camQuadrant = () => ((Math.round(cam.yawTarget / (Math.PI / 2)) % 4) + 4) % 4;
export const $ = (id) => document.getElementById(id);
