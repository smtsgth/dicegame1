// 入口：画面の部品（src/app/）を読み込み、タイトル画面を出して、毎フレーム ゲームを進めて描く
// 部品の分け方は README の「ファイル構成」を参照
// ---- ゲームの決まり（画面に触れない部分） ----
import { AI_PREVIEW, DEMO_WALK, FRAME_CAP } from './data/display.js';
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
// ---- 画面とゲームの進行 ----
import { G } from './app/state.js';
// 変数を受け取らない読み込みは、読むだけで画面の部品が動き始めるもの（釦や窓に動きを付ける）
import './app/icon-sprite.js';
import './app/seg.js';
import { $, audio, autoResolution, cam, camera, renderer, scene } from './app/core.js';
import { removeDie } from './app/setup.js';
import { checkMatch } from './app/match.js';
import { act, startMove } from './app/actions.js';
import { update } from './app/update.js';
import { humanTrick } from './app/creature-pose.js';
import { render } from './app/render.js';
import { startGame } from './app/flow.js';
import { startTutorial } from './app/tutorial-mode.js';
import { pzUndo, startPuzzle } from './app/puzzle-mode.js';
import './app/settings-ui.js';
import { setupTitleScene } from './app/title-stage.js';
import './app/title.js';
import './app/ai-panel.js';
import { menuTick } from './app/title-menu.js';
import { pickTick } from './app/picker.js';
import './app/title-keys.js';
import { aiPvCam, aiPvMesh, aiPvRenderer, aiPvScene } from './app/preview.js';
import './app/wire.js'; // 盤面を進める部分に、画面と音をつなぐ
import { loadBrain } from './app/train.js';
import { rep, quantize, replayAdvance } from './app/replay.js';
import './app/replay-ui.js';
import './app/transfer-ui.js';
import './app/gist-ui.js';
import './app/gist-auto.js';
import { windowOpen } from './app/windows.js';
import { firstFrameDone, later } from './app/later.js';
import { ghostTick } from './app/ghost.js';
later(loadBrain); // 学習した重みを読み込む（終わるのを待たない）

// 初回の操作で音を鳴らし始める
let titleMusicStarted = false;
window.addEventListener('pointerdown', () => {
  if (!titleMusicStarted && G.state === 'title') {
    titleMusicStarted = true; audio.init();
    if (!audio.timer) audio.play(settings.bgm !== 'auto' && settings.bgm !== 'shuffle' ? Number(settings.bgm) : 0);
  }
});

setupTitleScene();

let last = performance.now(); // 前のコマの時刻
let skipped = false; // 前のコマを、描かずに飛ばしたか
let testHold = false; // テスト用：true の間は画面の更新ループがゲームを進めない（テストが step で進める）
// CPU 設定の窓が開いているか
const aiPanelOpen = () => !$('aipanel').classList.contains('hidden');
// CPU 設定の窓の、回る生き物
function aiPreviewTick(dt) {
  if (aiPvMesh) aiPvMesh.rotation.y += dt * AI_PREVIEW.spin;
  aiPvRenderer.render(aiPvScene, aiPvCam);
}
// タイトルの生き物をのんびり歩かせる：止まっていたら、時々となりのサイコロの上へ
function demoWalk(c, dt) {
  if (c.anim && c.anim.type === 'move') { c.anim.t += dt / c.anim.dur; if (c.anim.t >= 1) c.anim = null; }
  else if (!c.anim && Math.random() < dt * DEMO_WALK) {
    const dir = Math.floor(Math.random() * 4), [dx, dz] = DIRS[dir];
    c.facing = dir;
    if (at(c.x + dx, c.z + dz) && !creatureAt(c.x + dx, c.z + dz, c)) startMove(c, c.x + dx, c.z + dz, 'walk');
  }
}
// タイトル画面の毎フレーム：まわりの生き物と、メニュー・生き物選びのサイコロの上の生き物を動かす
function titleTick(dt) {
  for (const c of creatures) demoWalk(c, dt);
  menuTick(dt); pickTick(dt);
  if (aiPanelOpen()) aiPreviewTick(dt);
}
// 毎フレームの本体：学習中・設定窓が開いている間は何もせず、そうでなければ ゲームを進める → 描く → HUD を更新、の順に動かす。タイトルでは、デモの生き物をのんびり歩かせる
function loop(now) {
  // 窓が盤面をおおっている間（設定・一時停止・結果など）は、2コマに1回だけ描いて、描く負荷と電池の減りを抑える
  const covered = windowOpen();
  skipped = covered && !skipped;
  if (skipped) { requestAnimationFrame(loop); return; }
  const realDt = (now - last) / 1000; // 前のコマからの本当の秒数（時計やコマ数の計測に使う）
  const dt = quantize(Math.min(FRAME_CAP.play, realDt)); // 記録できるよう 1/10000 秒に丸める
  last = now;
  if (G.training || G.panelOpen) { requestAnimationFrame(loop); return; } // 学習中は描かず、ゲームも進めない（学習が自分で進める）
  if (!covered) autoResolution(realDt); // 間を空けて描いている間は、重さを測らない
  if (G.state === 'title') titleTick(dt);
  else if (aiPanelOpen() && aiPvMesh) aiPreviewTick(dt); // 一時停止中のCPU設定
  // リプレイ中は記録のとおりに、ふだんは dt 秒だけ進める
  if (rep.play) replayAdvance(Math.min(FRAME_CAP.replay, realDt), update);
  else if (!testHold) { rep.inUpd = true; update(dt); rep.inUpd = false; }
  ghostTick();
  render(dt);
  requestAnimationFrame(loop);
}
// 使うシェーダーの準備を、描く前にまとめて頼んでおく（1つずつ頼んで待つより、GPU の側で並行して進む）
renderer.compile(scene, camera);
requestAnimationFrame((now) => { loop(now); firstFrameDone(); });

// テスト用の出口：tests/ が、ここからゲームの中を見て、決めた秒数ずつ進める（ふだんの遊びでは使わない）
window.__game = { renderer, scene, camera,
  get state() { return G.state; }, get cam() { return cam; }, get creatures() { return creatures; }, get human() { return G.human; },
  at, get N() { return N; }, dice: () => dice, act, startGame, createDie, removeDie, checkMatch, topValue, faceToward,
  settings, audio, aiStats, psStats, humanTrick,
  // チュートリアルとお題解き
  startTutorial, get tut() { return G.tut; }, LESSONS,
  get pz() { return G.pz; }, startPuzzle, PUZZLES, pzSteps, pzUndo,
  // 場面を切り替える／dt 秒進める／1コマ描く／乱数の種を決める／画面の更新ループにはゲームを進めさせない
  setState: (s) => { G.state = s; }, step: (dt) => update(dt), draw: (dt) => render(dt), seed: seedRandom, hold: (v) => { testHold = !!v; },
  get elapsed() { return G.elapsed; }, get fill() { return G.fill; },
};
