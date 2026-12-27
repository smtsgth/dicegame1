// 一時停止の窓：音量・声部ごとの音量・サイコロの速さの小窓と、再開ボタンの絵
import * as THREE from '../../vendor/three.module.min.js';
import { PARTS, PART_NAMES } from '../data/songs.js';
import { settings, snap } from '../game/settings.js';
import { creatures } from '../game/board.js';
import { G } from './state.js';
import { $, audio, cam, camera, renderer, saveSettings, scene } from './core.js';
import { bindParts, partPic, partReset, partSlider, syncParts } from './part-volume.js';
import { RST_DEFAULT, syncTitleUI } from './settings-ui.js';

// 一時停止中の音量（タイトルの設定と同じ値）
export function syncPauseVol() {
  $('pbgmvol').value = settings.bgmVol; $('pbgmval').textContent = `${settings.bgmVol}%`;
  $('psevol').value = settings.seVol; $('pseval').textContent = `${settings.seVol}%`;
  syncParts('ppv');
  // サイコロの速さ（表示の書き方はタイトルの設定と同じものを写す）
  $('pspawn').value = settings.spawn; $('pspawnval').textContent = $('spawnval').textContent;
  $('priseTime').value = settings.riseTime; $('priseval').textContent = $('riseval').textContent;
  $('psinkTime').value = settings.sinkTime; $('psinkval').textContent = $('sinkval').textContent;
  $('pchainrate').value = settings.chainRate; $('pchainval').textContent = $('chainval').textContent; $('pchainhint').textContent = $('chainhint').textContent;
  $('ponerange').value = settings.oneRange === 'all' ? 'all' : 'link';
}
// タイトルの設定と一時停止の窓の両方の表示を合わせる
const syncBoth = () => { syncTitleUI(); syncPauseVol(); };
// 一時停止から開く小窓：声部ごとの音量・サイコロの速さと画面（お題解き・チュートリアルではサイコロの速さは決まっているので画面の設定だけ出す）
function openSub(id) { audio.sfx('ui'); syncPauseVol(); $(id).classList.remove('hidden'); }
export function closeSub() { closePart(); $('dicepanel').classList.add('hidden'); saveSettings(); } // 横の窓と「サイコロの速さ・画面」を閉じて、設定を残す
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
  if (partOpen()) { closePart(); saveSettings(); return; }
  syncPauseVol(); $('partpanel').classList.remove('hidden'); $('ppartbtn').classList.add('on'); placePart();
}
export function closePart() { $('partpanel').classList.add('hidden'); $('ppartbtn').classList.remove('on'); } // 声部の窓を閉じる
window.addEventListener('resize', placePart);
$('ppartbtn').addEventListener('click', togglePart);
$('pdicebtn').addEventListener('click', () => openSub('dicepanel'));
$('partclose').addEventListener('click', togglePart);
$('diceclose').addEventListener('click', () => { audio.sfx('ui'); $('dicepanel').classList.add('hidden'); saveSettings(); });
// 一時停止中の声部ごとの音量（すぐに鳴っている曲へ反映）
$('ppartvols').innerHTML = PARTS.map((k) => `<label><b>${partPic(k)}${PART_NAMES[k]}</b>${partSlider('ppv', k)}<span id="ppvv_${k}">100%</span>${partReset(k)}</label>`).join('');
bindParts('ppartvols', 'ppv', 'partreset', syncBoth);
// つまみ：[id, 設定の項目]。サイコロの湧く速さ・湧き上がる速さ・消える速さ・連鎖の倍率は、再開した瞬間から新しい値で動く
const SLIDERS = [['pspawn', 'spawn'], ['priseTime', 'riseTime'], ['psinkTime', 'sinkTime'], ['pchainrate', 'chainRate'], ['pbgmvol', 'bgmVol'], ['psevol', 'seVol']];
const done = (e) => { saveSettings(); e.target.blur(); }; // つまみを離したら保存し、キー操作がゲームに戻るようにする
for (const [id, key] of SLIDERS) {
  $(id).addEventListener('input', (e) => { settings[key] = Number(e.target.value); syncBoth(); if (key === 'seVol') audio.sfx('ui'); });
  $(id).addEventListener('change', done);
}
$('ppartvols').addEventListener('change', done);
// −／＋ボタン：1目盛りずつ動かす（タイトルの設定と同じ刻み）
$('dicepanel').addEventListener('click', (e) => {
  // −・＋ を押したつまみを、1目盛り動かす
  const b = e.target.closest('.pm'); if (!b) return;
  const k = b.dataset.k, d = Number(b.dataset.d), el = $(SLIDERS.find(([, key]) => key === k)[0]);
  settings[k] = snap(settings[k] + d, Math.abs(d), Number(el.min), Number(el.max));
  audio.sfx('ui'); syncBoth(); saveSettings();
});
$('ponerange').addEventListener('change', (e) => { settings.oneRange = e.target.value; syncTitleUI(); saveSettings(); e.target.blur(); });
const shotCam = new THREE.PerspectiveCamera(38, 1, 0.1, 200); // 「続ける」の後ろに見せる、今の場面を撮るカメラ
let shotCv = null; // 撮った絵を描く画面
// 再開ボタンの絵：止めた瞬間のゲームの1場面を小さく切り取る（名札は写さない。失敗したら絵なし）
export function pauseShot() {
  const img = $('resumeshot');
  try {
    const c = G.human || creatures[0];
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
// 湧き上がる・消える速さの「初期値」釦（設定の窓とこの窓の両方）
document.addEventListener('click', (e) => {
  const b = e.target.closest('[data-rst]'); if (!b || b.disabled) return;
  e.preventDefault();
  settings[b.dataset.rst] = RST_DEFAULT[b.dataset.rst];
  audio.sfx('ui'); syncBoth(); saveSettings();
});
