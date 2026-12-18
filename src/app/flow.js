// 画面の流れ：生き物の並べ方・ゲームの開始と終わり・一時停止・タイトルへ戻る
import * as THREE from '../../vendor/three.module.min.js';
import { AI_LEVEL_NAMES, resolveAuto } from '../ai.js';
import { PARTS, PART_NAMES } from '../audio.js';
import { PART_ICONS } from './part-icons.js';
import { MAX_PLAYERS } from '../game/constants.js';
import { rand } from '../game/rng.js';
import { settings, snap } from '../game/settings.js';
import { N, creatures } from '../game/board.js';
import { SPECIES } from '../creatures.js';
import { G } from './state.js';
import { $, COUNT_STEP, audio, cam, camera, fx, renderer, saveSettings, scene } from './core.js';
import { buildBoard } from './build.js';
import { fixDist, held } from './input.js';
import { avatar, bigText, fmtTime } from './hud.js';
import { startGameMusic, syncShuffleBtn } from './music.js';
import { endTutorial } from './tutorial-mode.js';
import { endPuzzle } from './puzzle-mode.js';
import { setupTitleScene, syncTitleUI } from './title.js';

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
      ai: { ...resolveAuto(slot, settings), nn: !!slot.nn, nnw: slot.nn ? slot.nnw || '' : '' }, aiName: slot.nn ? 'ニューラル' : AI_LEVEL_NAMES[slot.preset] });
    k++;
  }
  return list;
}

export function startGame() {
  if (!G.training) { audio.init(); audio.sfx('ui'); saveSettings(); }
  fx.clear();
  buildBoard(settings.size, settings.dens / 100, makeSetups());
  $('endtxt').textContent = `${settings.endFill}%`;
  G.human = creatures.find((c) => !c.isAI) || null;
  G.followIdx = 0;
  G.elapsed = 0; G.spawnTimer = 0; G.level = 1; G.fill = 0; G.shake = 0;
  cam.yaw = cam.yawTarget = 0; cam.dist = settings.camFix ? fixDist() : 13; cam.pitchAdj = 0;
  if (settings.camFix) cam.target.set(0, 0, 0); else cam.target.copy(creatures[0].mesh.position);
  $('camfixbtn').classList.toggle('on', settings.camFix);
  held.clear();
  // カウントダウン（設定の秒数。0 ならすぐ始まる）
  G.state = 'ready'; G.readyT = settings.countdown * COUNT_STEP;
  if (G.readyT > 0) { bigText(String(settings.countdown), 2); audio.sfx('ui', 0.9); }
  for (const id of ['title', 'over', 'pause']) $(id).classList.add('hidden');
  $('hud').classList.remove('hidden');
  $('compass').classList.toggle('hidden', !G.human);
  if (!G.training) startGameMusic();
}

export function endGame(reason) {
  G.state = 'over';
  held.clear();
  if (G.training) return; // 学習中は結果の窓を出さない（train.js が盤面を読む）
  const sorted = [...creatures].sort((a, b) => b.score - a.score);
  const win = G.human && sorted[0] === G.human && creatures.length > 1;
  let title = reason === 'time' ? 'タイムアップ！' : '盤面がいっぱい！';
  if (win) title = 'あなたの勝ち！🎉';
  else if (creatures.length > 1 && G.human) title += `　あなたは ${sorted.indexOf(G.human) + 1} 位`;
  $('overtitle').textContent = title;
  // 名前の前に、得点・名前の窓と同じ生き物の顔（輪は 1P〜 の色）。得点の字も同じ
  $('ranking').innerHTML = '<tr><th></th><th>なまえ</th><th>スコア</th><th>最大チェイン</th><th>消した数</th></tr>' +
    sorted.map((c, i) => `<tr class="${c === G.human ? 'me' : ''}"><td>${i + 1}</td>
      <td class="who"><span class="av" style="--c:${c.slotColor}">${avatar(c)}</span>${c.name}</td>
      <td class="num sc">${c.score.toLocaleString()}</td><td class="num">${c.maxChain}</td><td class="num">${c.cleared}</td></tr>`).join('');
  $('fdetail').textContent = `${N}×${N}　${fmtTime(G.elapsed)}`;
  $('over').classList.remove('hidden');
  if (win || (!G.human) || creatures.length === 1) {
    audio.sfx('win');
    fx.confetti(creatures[0].mesh.position.clone().setY(2), 150, 1.5);
  } else audio.sfx('over');
}

// 一時停止中の音量（タイトルの設定と同じ値）
export function syncPauseVol() {
  $('pbgmvol').value = settings.bgmVol; $('pbgmval').textContent = `${settings.bgmVol}%`;
  $('psevol').value = settings.seVol; $('pseval').textContent = `${settings.seVol}%`;
  for (const k of PARTS) { const v = settings.partVol[k] ?? 100; $('ppv_' + k).value = v; $('ppvv_' + k).textContent = `${v}%`; const b = $('ppv_' + k).parentElement.querySelector('.pv1'); if (b) b.disabled = v === 100; }
  // サイコロの速さ（表示の書き方はタイトルの設定と同じものを写す）
  $('pspawn').value = settings.spawn; $('pspawnval').textContent = $('spawnval').textContent;
  $('priseTime').value = settings.riseTime; $('priseval').textContent = $('riseval').textContent;
  $('psinkTime').value = settings.sinkTime; $('psinkval').textContent = $('sinkval').textContent;
  $('pchainrate').value = settings.chainRate; $('pchainval').textContent = $('chainval').textContent; $('pchainhint').textContent = $('chainhint').textContent;
  $('ponerange').value = settings.oneRange === 'all' ? 'all' : 'link';
}
// 一時停止から開く小窓：声部ごとの音量・サイコロの速さと画面（お題解き・チュートリアルではサイコロの速さは決まっているので画面の設定だけ出す）
function openSub(id) { audio.sfx('ui'); syncPauseVol(); $(id).classList.remove('hidden'); }
export function closeSub() { closePart(); $('dicepanel').classList.add('hidden'); saveSettings(); }
// サイコロの速さの窓は一時停止の窓の前に重ねて出す（開いている間は一時停止の窓を触れない）
export const subOpen = () => !$('dicepanel').classList.contains('hidden');
// 声部ごとの音量の小窓は、BGM・効果音のつまみの右横に出す。一時停止の窓とどちらも同時に触れる
export const partOpen = () => !$('partpanel').classList.contains('hidden');
function placePart() {
  const el = $('partpanel'); if (!partOpen()) return;
  // V のつまみボタンのすぐ右から出して、一時停止の窓に重ねる（BGM・効果音のつまみは隠さない。狭い画面では画面の右端に寄せる）
  const row = $('ppartbtn').getBoundingClientRect(), w = el.offsetWidth, h = el.offsetHeight, W = window.innerWidth, H = window.innerHeight;
  const x = Math.max(8, Math.min(row.right + 10, W - w - 8));
  const y = Math.max(8, Math.min(row.top + row.height / 2 - h / 2, H - h - 8));
  el.style.left = `${x}px`; el.style.top = `${y}px`;
}
export function togglePart() {
  audio.sfx('ui');
  if (partOpen()) { closePart(); saveSettings(); return; }
  syncPauseVol(); $('partpanel').classList.remove('hidden'); $('ppartbtn').classList.add('on'); placePart();
}
function closePart() { $('partpanel').classList.add('hidden'); $('ppartbtn').classList.remove('on'); }
window.addEventListener('resize', placePart);
$('ppartbtn').addEventListener('click', togglePart);
$('pdicebtn').addEventListener('click', () => openSub('dicepanel'));
$('partclose').addEventListener('click', togglePart);
$('diceclose').addEventListener('click', () => { audio.sfx('ui'); $('dicepanel').classList.add('hidden'); saveSettings(); });
// 一時停止中の声部ごとの音量（すぐに鳴っている曲へ反映）
$('ppartvols').innerHTML = PARTS.map((k) => `<label><b><i class="pic" aria-hidden="true">${PART_ICONS[k]}</i>${PART_NAMES[k]}</b><input id="ppv_${k}" type="range" min="0" max="200" step="5" value="100" /><span id="ppvv_${k}">100%</span><button type="button" class="pv1" data-k="${k}" title="${PART_NAMES[k]}を 100%（そのまま）に戻す" aria-label="${PART_NAMES[k]}を 100% に戻す">↺</button></label>`).join('');
$('ppartvols').addEventListener('input', (e) => {
  const k = e.target.id.replace('ppv_', ''); if (!PARTS.includes(k)) return;
  settings.partVol[k] = Number(e.target.value); syncTitleUI(); syncPauseVol();
});
// 声部ごとに 100%（そのまま）に戻す
$('ppartvols').addEventListener('click', (e) => {
  const b = e.target.closest('.pv1'); if (!b) return;
  e.preventDefault(); settings.partVol[b.dataset.k] = 100;
  audio.sfx('ui'); syncTitleUI(); syncPauseVol(); saveSettings();
});
// すべての声部を 100%（そのまま）に戻す
$('partreset').addEventListener('click', () => {
  for (const k of PARTS) settings.partVol[k] = 100;
  audio.sfx('ui'); syncTitleUI(); syncPauseVol(); saveSettings();
});
// 一時停止中のサイコロの湧く速さ・湧き上がる速さ・消える速さ（再開した瞬間から新しい速さで動く）
for (const [id, key] of [['pspawn', 'spawn'], ['priseTime', 'riseTime'], ['psinkTime', 'sinkTime'], ['pchainrate', 'chainRate']]) {
  $(id).addEventListener('input', (e) => { settings[key] = Number(e.target.value); syncTitleUI(); syncPauseVol(); });
}
$('pbgmvol').addEventListener('input', (e) => { settings.bgmVol = Number(e.target.value); syncTitleUI(); syncPauseVol(); });
$('psevol').addEventListener('input', (e) => { settings.seVol = Number(e.target.value); syncTitleUI(); syncPauseVol(); audio.sfx('ui'); });
// −／＋ボタン：1目盛りずつ動かす（タイトルの設定と同じ刻み）
const PM_EL = { spawn: 'pspawn', riseTime: 'priseTime', sinkTime: 'psinkTime', chainRate: 'pchainrate' };
$('dicepanel').addEventListener('click', (e) => {
  const b = e.target.closest('.pm'); if (!b) return;
  const k = b.dataset.k, d = Number(b.dataset.d), el = $(PM_EL[k]);
  settings[k] = snap(settings[k] + d, Math.abs(d), Number(el.min), Number(el.max));
  audio.sfx('ui'); syncTitleUI(); syncPauseVol(); saveSettings();
});
$('ponerange').addEventListener('change', (e) => { settings.oneRange = e.target.value; syncTitleUI(); saveSettings(); e.target.blur(); });
for (const id of ['pbgmvol', 'psevol', 'pspawn', 'priseTime', 'psinkTime', 'pchainrate']) $(id).addEventListener('change', (e) => { saveSettings(); e.target.blur(); });
$('ppartvols').addEventListener('change', (e) => { saveSettings(); e.target.blur(); });
// 再開ボタンの絵：止めた瞬間のゲームの1場面（自分の生き物のまわり）を小さく切り取る
const shotCam = new THREE.PerspectiveCamera(38, 1, 0.1, 200);
let shotCv = null;
function pauseShot() {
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
export function togglePause() {
  if (G.state === 'play') { pauseShot(); syncPauseVol(); syncShuffleBtn(); G.state = 'pause'; $('pause').classList.remove('hidden'); held.clear(); $('pauseaibtn').classList.toggle('hidden', !!(G.tut || G.pz || !creatures.some((c) => c.isAI))); $('pdicesec').classList.toggle('hidden', !!(G.tut || G.pz)); }
  else if (G.state === 'pause') { closeSub(); G.state = 'play'; $('pause').classList.add('hidden'); }
}
export function toTitle() {
  if (G.tut) endTutorial();
  if (G.pz) endPuzzle();
  G.state = 'title';
  for (const id of ['over', 'pause', 'hud', 'dicepanel']) $(id).classList.add('hidden'); closePart();
  $('title').classList.remove('hidden');
  setupTitleScene();
  if (audio.ctx) audio.play(settings.bgm !== 'auto' && settings.bgm !== 'shuffle' ? Number(settings.bgm) : 0);
}
