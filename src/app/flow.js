// 画面の流れ：生き物の並べ方・ゲームの開始と終わり・一時停止・タイトルへ戻る
import { settings } from '../game/settings.js';
import { N, creatures } from '../game/board.js';
import { G } from './state.js';
import { $, audio, cam, fx, saveSettings } from './core.js';
import { buildBoard } from './build.js';
import { initSession, makeSetups } from './session.js';
import { fixDist } from './camera.js';
import { held } from './input-state.js';
import { avatar, fmtTime } from './hud.js';
import { bigText } from './messages.js';
import { startGameMusic, syncShuffleBtn } from './music.js';
import { endTutorial } from './tutorial-mode.js';
import { closePart, closeSub, pauseShot, syncPauseVol } from './pause-panel.js';
import { endPuzzle } from './puzzle-mode.js';
import { songIsOpen } from './set-song.js';
import { setupTitleScene } from './title.js';
import { randomState, setRandomState } from '../game/rng.js';
import { rep, recAbort, recBegin, recFinish } from './replay.js';

// 試合を始める：乱数の種を決め（再現用に記録）、盤を作り、カウントダウンへ。画面は タイトル → HUD に切り替える
export function startGame() {
  if (!G.training) { audio.init(); audio.sfx('ui'); if (!rep.play) saveSettings(); }
  // 始めの乱数の状態：再生なら記録どおり、同じ盤面でもう一度なら前回どおり。それ以外は今の状態（記録しておく）
  if (rep.play) setRandomState(rep.play.p.seed); else if (rep.rematch) setRandomState(rep.rematch);
  const seed = randomState(); rep.rematch = 0;
  fx.clear();
  buildBoard(settings.size, settings.dens / 100, makeSetups());
  $('endtxt').textContent = `${settings.endFill}%`;
  initSession();
  recAbort(); if (!rep.play && !G.training) { recBegin(seed); if (rep.onStart) rep.onStart(seed); }
  cam.yaw = cam.yawTarget = 0; cam.dist = settings.camFix ? fixDist() : 13; cam.pitchAdj = 0;
  if (settings.camFix) cam.target.set(0, 0, 0); else cam.target.copy(creatures[0].mesh.position);
  $('camfixbtn').classList.toggle('on', settings.camFix);
  held.clear();
  // カウントダウン（設定の秒数。0 ならすぐ始まる）
  if (G.readyT > 0) { bigText(String(settings.countdown), 2); audio.sfx('ui', 0.9); }
  for (const id of ['title', 'over', 'pause']) $(id).classList.add('hidden');
  $('hud').classList.remove('hidden');
  $('compass').classList.toggle('hidden', !G.human);
  if (!G.training) startGameMusic();
}

// 試合を終える：結果の窓（順位・成績）を作って出す。reason は 'time'（時間切れ）か 'fill'（盤面が埋まった）。学習中は何も出さない
export function endGame(reason) {
  G.state = 'over';
  held.clear();
  if (G.training) return;
  const want = rep.play?.p.scores; // 再生なら、記録した得点（ゲームの更新で、展開が変わることがある）
  if (rep.play && rep.onEnd) rep.onEnd(); // 再生が終わったら、設定を元に戻す
  const rec = recFinish(); if (rec && rep.onFinish) rep.onFinish(rec); // 学習中は結果の窓を出さない（train.js が盤面を読む）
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
  const changed = want && want.some((s, i) => creatures[i]?.score !== s);
  $('fdetail').textContent = `${N}×${N}　${fmtTime(G.elapsed)}${changed ? '　※ゲームの更新で、記録した時と違う展開になりました' : ''}`;
  $('over').classList.remove('hidden');
  if (win || (!G.human) || creatures.length === 1) {
    audio.sfx('win');
    fx.confetti(creatures[0].mesh.position.clone().setY(2), 150, 1.5);
  } else audio.sfx('over');
}

// 一時停止の切り替え（止める時は、その場面を再開ボタンの絵にする）
export function togglePause() {
  if (G.state === 'play') {
    pauseShot(); syncPauseVol(); syncShuffleBtn(); held.clear();
    G.state = 'pause'; $('pause').classList.remove('hidden');
    const special = !!(G.tut || G.pz); // チュートリアル・お題では、CPU とサイコロの速さは決まっている
    $('pauseaibtn').classList.toggle('hidden', special || !creatures.some((c) => c.isAI));
    $('pdicesec').classList.toggle('hidden', special);
  } else if (G.state === 'pause') { closeSub(); G.state = 'play'; $('pause').classList.add('hidden'); }
}
// タイトルへ戻る：チュートリアル・お題・記録を終わらせて、画面を切り替える
export function toTitle() {
  recAbort(); if (rep.play && rep.onEnd) rep.onEnd(); if (rep.onStart) rep.onStart(0);
  if (G.tut) endTutorial();
  if (G.pz) endPuzzle();
  G.state = 'title';
  for (const id of ['over', 'pause', 'hud', 'dicepanel']) $(id).classList.add('hidden'); closePart();
  $('title').classList.remove('hidden');
  setupTitleScene();
  if (audio.ctx) audio.play(songIsOpen() ? 0 : Number(settings.bgm));
}
