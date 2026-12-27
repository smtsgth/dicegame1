// 入口：画面の部品（src/app/）を読み込み、タイトル画面を出して、毎フレーム ゲームを進めて描く
// 部品の分け方は README の「ファイル構成」を参照
import { aiStats } from './ai.js';
import { DIRS } from './game/constants.js';
import { seedRandom } from './game/rng.js';
import { settings } from './game/settings.js';
import { faceToward, topValue } from './game/orient.js';
import { N, at, createDie, creatureAt, creatures, dice } from './game/board.js';
import { psStats } from './game/cpu.js';
import { pzSteps } from './game/puzzle-data.js';
import { LESSONS } from './data/lessons.js';
import { PUZZLES } from './data/puzzles.js';
import { G } from './app/state.js';
import './app/icon-sprite.js';
import './app/seg.js';
import { $, applyQuality, audio, autoResolution, cam, camera, renderer, scene } from './app/core.js';
import { removeDie } from './app/setup.js';
import { checkMatch } from './app/match.js';
import { act, startMove } from './app/actions.js';
import { update } from './app/update.js';
import { humanTrick } from './app/creature-pose.js';
import { render } from './app/render.js';
import { startGame } from './app/flow.js';
import { startTutorial } from './app/tutorial-mode.js';
import { pzUndo, startPuzzle } from './app/puzzle-mode.js';
import { syncTitleUI } from './app/settings-ui.js';
import { setupTitleScene } from './app/title-scene.js';
import './app/title.js';
import './app/ai-panel.js';
import { aiPvMesh, aiPvRenderer, aiPvScene, pvCam, pvMesh, pvRenderer, pvScene } from './app/preview.js';
import './app/wire.js';
import { loadBrain } from './app/train.js';
import { rep, quantize, replayAdvance } from './app/replay.js';
import './app/replay-ui.js';
import { ghostTick } from './app/ghost.js';
loadBrain(); // 学習した重みを読み込む（終わるのを待たない）

// 初回の操作で音を鳴らし始める
let titleMusicStarted = false;
window.addEventListener('pointerdown', () => {
  if (!titleMusicStarted && G.state === 'title') {
    titleMusicStarted = true; audio.init();
    if (!audio.timer) audio.play(settings.bgm !== 'auto' && settings.bgm !== 'shuffle' ? Number(settings.bgm) : 0);
  }
});

syncTitleUI();
applyQuality();
setupTitleScene();

let last = performance.now(); // 前のコマの時刻
let testHold = false; // テスト用：true の間は画面の更新ループがゲームを進めない（テストが step で進める）
const aiPanelOpen = () => !$('aipanel').classList.contains('hidden');
// CPU 設定の窓の、回る生き物
function aiPreviewTick(dt) {
  if (aiPvMesh) aiPvMesh.rotation.y += dt * 0.9;
  aiPvRenderer.render(aiPvScene, pvCam);
}
// タイトルの生き物をのんびり歩かせる：止まっていたら、時々となりのサイコロの上へ
function demoWalk(c, dt) {
  if (c.anim && c.anim.type === 'move') { c.anim.t += dt / c.anim.dur; if (c.anim.t >= 1) c.anim = null; }
  else if (!c.anim && Math.random() < dt * 0.8) {
    const dir = Math.floor(Math.random() * 4), [dx, dz] = DIRS[dir];
    c.facing = dir;
    if (at(c.x + dx, c.z + dz) && !creatureAt(c.x + dx, c.z + dz, c)) startMove(c, c.x + dx, c.z + dz, 'walk');
  }
}
// タイトル画面の毎フレーム：視点をゆっくり回し、背景の生き物と、選んでいる生き物の見本を動かす
function titleTick(dt, now) {
  cam.yawTarget += dt * 0.15;
  for (const c of creatures) demoWalk(c, dt);
  if (pvMesh) { pvMesh.rotation.y += dt * 0.9; pvMesh.userData.body.scale.y = 1 + Math.sin(now / 300) * 0.03; }
  pvRenderer.render(pvScene, pvCam);
  if (aiPanelOpen()) aiPreviewTick(dt);
}
// 毎フレームの本体：学習中・設定窓が開いている間は何もせず、そうでなければ ゲームを進める → 描く → HUD を更新、の順に動かす。タイトルでは、デモの生き物をのんびり歩かせる
function loop(now) {
  const realDt = (now - last) / 1000; // 前のコマからの本当の秒数（時計やコマ数の計測に使う）
  const dt = quantize(Math.min(0.05, realDt)); // 記録できるよう 1/10000 秒に丸める
  last = now;
  if (G.training || G.panelOpen) { requestAnimationFrame(loop); return; } // 学習中は描かず、ゲームも進めない（学習が自分で進める）
  autoResolution(realDt);
  if (G.state === 'title') titleTick(dt, now);
  else if (aiPanelOpen() && aiPvMesh) aiPreviewTick(dt); // 一時停止中のCPU設定
  if (rep.play) replayAdvance(realDt > 0.1 ? 0.1 : realDt, update);
  else if (!testHold) { rep.inUpd = true; update(dt); rep.inUpd = false; }
  ghostTick();
  render(dt);
  requestAnimationFrame(loop);
}
requestAnimationFrame(loop);

// テスト用
window.__game = { renderer, scene, camera,
  get state() { return G.state; }, get cam() { return cam; }, get creatures() { return creatures; }, get human() { return G.human; },
  at, get N() { return N; }, dice: () => dice, act, startGame, createDie, removeDie, checkMatch, topValue, faceToward,
  settings, audio, aiStats, psStats, humanTrick,
  startTutorial, get tut() { return G.tut; }, LESSONS,
  get pz() { return G.pz; }, startPuzzle, PUZZLES, pzSteps, pzUndo,
  setState: (s) => { G.state = s; }, step: (dt) => update(dt), draw: (dt) => render(dt), seed: seedRandom, hold: (v) => { testHold = !!v; },
  get elapsed() { return G.elapsed; }, get fill() { return G.fill; },
};
