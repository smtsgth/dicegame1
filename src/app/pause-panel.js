// 一時停止の窓：音量・声部ごとの音量・サイコロの速さの小窓と、再開ボタンの絵
import * as THREE from '../../vendor/three.module.min.js';
import { PAUSE_SHOT } from '../data/display.js';
import { PARTS, PART_NAMES } from '../data/songs.js';
import { creatures } from '../game/board.js';
import { G } from './state.js';
import { $, audio, cam, camera, renderer, scene } from './core.js';
import { change } from './options.js';
import { bindParts, partPic, partReset, partSlider } from './part-volume.js';
import { RST_DEFAULT, bindSelect, bindSlider, bindText, chainHint, stepOption } from './settings-ui.js';

// 一時停止から開く小窓：声部ごとの音量・サイコロの速さと画面（お題解き・チュートリアルではサイコロの速さは決まっているので画面の設定だけ出す）
function openSub(id) { audio.sfx('ui'); $(id).classList.remove('hidden'); }
export function closeSub() { closePart(); $('dicepanel').classList.add('hidden'); } // 横の窓と「サイコロの速さ・画面」を閉じる
// サイコロの速さの窓は一時停止の窓の前に重ねて出す（開いている間は一時停止の窓を触れない）
export const subOpen = () => !$('dicepanel').classList.contains('hidden');
// 声部ごとの音量の小窓は、BGM・効果音のつまみの右横に出す。一時停止の窓とどちらも同時に触れる
export const partOpen = () => !$('partpanel').classList.contains('hidden');
// 声部の窓を、開いた釦の右どなりに置く。画面からはみ出すときは内側へ寄せる
function placePart() {
  const el = $('partpanel'); if (!partOpen()) return;
  // V のつまみボタンのすぐ右から出して、一時停止の窓に重ねる（BGM・効果音のつまみは隠さない。狭い画面では画面の右端に寄せる）
  const row = $('ppartbtn').getBoundingClientRect(), w = el.offsetWidth, h = el.offsetHeight, W = window.innerWidth, H = window.innerHeight;
  const x = Math.max(8, Math.min(row.right + 10, W - w - 8));
  const y = Math.max(8, Math.min(row.top + row.height / 2 - h / 2, H - h - 8));
  el.style.left = `${x}px`; el.style.top = `${y}px`;
}
// 開く・閉じる。開いた釦には印を付ける
export function togglePart() {
  audio.sfx('ui');
  if (partOpen()) { closePart(); return; }
  $('partpanel').classList.remove('hidden'); $('ppartbtn').classList.add('on'); placePart();
}
export function closePart() { $('partpanel').classList.add('hidden'); $('ppartbtn').classList.remove('on'); } // 声部の窓を閉じる
window.addEventListener('resize', placePart);
$('ppartbtn').addEventListener('click', togglePart);
$('pdicebtn').addEventListener('click', () => openSub('dicepanel'));
$('partclose').addEventListener('click', togglePart);
$('diceclose').addEventListener('click', () => { audio.sfx('ui'); $('dicepanel').classList.add('hidden'); });
// 一時停止中の声部ごとの音量（すぐに鳴っている曲へ反映）
$('ppartvols').innerHTML = PARTS.map((k) => `<label><b>${partPic(k)}${PART_NAMES[k]}</b>${partSlider('ppv', k)}<span id="ppvv_${k}">100%</span>${partReset(k)}</label>`).join('');
bindParts('ppartvols', 'ppv', 'partreset');
// つまみ：[id, 設定の項目, 値を書く所の id]。設定の窓と同じ設定につなぐので、どちらで変えても両方の表示が変わる。
// サイコロの湧く速さ・湧き上がる速さ・消える速さ・連鎖の倍率は、再開した瞬間から新しい値で動く
const SLIDERS = [
  ['pspawn', 'spawn', 'pspawnval'], ['priseTime', 'riseTime', 'priseval'], ['psinkTime', 'sinkTime', 'psinkval'], ['pchainrate', 'chainRate', 'pchainval'],
  ['pbgmvol', 'bgmVol', 'pbgmval'], ['psevol', 'seVol', 'pseval'],
];
for (const row of SLIDERS) bindSlider(...row);
bindText('pchainhint', chainHint);
bindSelect('ponerange', 'oneRange');
// 操作し終えた部品から離れ、キー操作がゲームに戻るようにする
for (const id of [...SLIDERS.map(([id]) => id), 'ppartvols', 'ponerange']) $(id).addEventListener('change', (e) => e.target.blur());
// −／＋ボタン：1目盛りずつ動かす（タイトルの設定と同じ刻み）
$('dicepanel').addEventListener('click', (e) => {
  const b = e.target.closest('.pm'); if (!b) return;
  const k = b.dataset.k;
  stepOption(SLIDERS.find(([, key]) => key === k)[0], k, Number(b.dataset.d));
});
const shotCam = new THREE.PerspectiveCamera(PAUSE_SHOT.fov, 1, 0.1, 200); // 「続ける」の後ろに見せる、今の場面を撮るカメラ
let shotCv = null; // 撮った絵を描く画面
// 再開ボタンの絵：止めた瞬間のゲームの1場面を小さく切り取る（名札は写さない。失敗したら絵なし）
export function pauseShot() {
  const img = $('resumeshot');
  try {
    const c = G.human || creatures[0];
    const t = c ? c.mesh.position : cam.target;
    const { turn, tilt: el, dist: D, up, size, jpeg } = PAUSE_SHOT, yaw = cam.yaw + turn;
    shotCam.position.set(t.x + Math.sin(yaw) * Math.cos(el) * D, t.y + Math.sin(el) * D, t.z + Math.cos(yaw) * Math.cos(el) * D);
    shotCam.lookAt(t.x, t.y + up, t.z);
    const pr = renderer.getPixelRatio(), H = window.innerHeight, S = Math.min(size, H, window.innerWidth);
    renderer.setViewport(0, 0, S, S); renderer.setScissor(0, 0, S, S); renderer.setScissorTest(true);
    const tags = creatures.filter((x) => x.label && x.label.visible); // 名札は写さない
    for (const x of tags) x.label.visible = false;
    try { renderer.render(scene, shotCam); } finally { for (const x of tags) x.label.visible = true; }
    renderer.setScissorTest(false); renderer.setViewport(0, 0, window.innerWidth, H);
    if (!shotCv) shotCv = document.createElement('canvas');
    const P = Math.round(S * pr); shotCv.width = shotCv.height = P;
    shotCv.getContext('2d').drawImage(renderer.domElement, 0, Math.round((H - S) * pr), P, P, 0, 0, P, P);
    img.src = shotCv.toDataURL('image/jpeg', jpeg);
    renderer.render(scene, camera);
    $('resumebtn').classList.add('shot');
  } catch (e) { $('resumebtn').classList.remove('shot'); }
}
// 湧き上がる・消える速さの「初期値」釦（設定の窓とこの窓の両方）
document.addEventListener('click', (e) => {
  const b = e.target.closest('[data-rst]'); if (!b || b.disabled) return;
  e.preventDefault();
  change({ [b.dataset.rst]: RST_DEFAULT[b.dataset.rst] });
  audio.sfx('ui');
});
