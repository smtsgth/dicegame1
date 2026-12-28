// チュートリアルの進み方：レッスンの始まり・お手本の動き・できたかどうか（盤面は tutorial-board.js、上の窓は tutorial-panel.js）
import { settings } from '../game/settings.js';
import { creatures, dice } from '../game/board.js';
import { LESSONS, TUT_PACE, TUT_SETTINGS } from '../data/lessons.js';
import { TUT_FIRST } from '../data/texts.js';
import { G } from './state.js';
import { $, audio, fx } from './core.js';
import { buildBoard } from './build.js';
import { act } from './actions.js';
import { held } from './input-state.js';
import { tutKey } from './key-caps.js';
import { bigText } from './messages.js';
import { startGameMusic } from './music.js';
import { toTitle } from './flow.js';
import { TUT_BOARD, tutLayout, tutPlace, tutSide } from './tutorial-board.js';
import { tutUI } from './tutorial-panel.js';
import { blurActive, clearDice, demoCast, enterSpecial, myCast, resetCam, resetClock } from './special-mode.js';

// レッスンの目標になる出来事（移動・転がし・消した、など）が起きたか確かめる。達成したらレッスンを終える
export function tutEvent(c, e) {
  if (!G.tut || c !== G.human || G.tut.cleared) return;
  if (LESSONS[G.tut.i].goal(e)) {
    G.tut.cleared = true; G.tut.done.add(G.tut.i); G.tut.doneT = 0; G.tut.shown = false;
  }
}
// 操作中の生き物が動いた時に、その動きを tutEvent に知らせる
export function tutRecord(c) {
  const a = c.anim; if (!a) return;
  if (a.type === 'move') tutEvent(c, { type: 'move', kind: a.kind });
  else if (a.type === 'ride') tutEvent(c, { type: a.die.anim?.type === 'flip' ? 'flip' : 'roll' });
  for (const d of dice) if (d.anim && d.anim.type === 'slide' && d.anim.t === 0 && d.owner === c.id) { tutEvent(c, { type: 'slide' }); break; }
}
// レッスン i を始める：盤・サイコロ・お手本の動きを用意する
function tutSetup(i) {
  const L = LESSONS[i];
  blurActive();
  G.tut.i = i; G.tut.step = 0; G.tut.wait = TUT_PACE.first; G.tut.cleared = false; G.tut.shown = false; G.tut.left = 0; G.tut.cap = TUT_FIRST;
  settings.sinkTime = L.sink ?? TUT_SETTINGS.sinkTime;
  fx.clear(); $('popups').innerHTML = '';
  G.tut.lay = tutLayout(L);
  // 盤面・景色・視点はそのまま。サイコロと生き物だけ置き直す
  clearDice();
  tutPlace(0); tutPlace(1);
  G.human = creatures[1];
  resetClock(1);
  $('compass').classList.remove('hidden');
  G.state = 'play';
  tutKey('');
  tutUI();
}
// お手本をもう一度（左半分だけ置き直す）
function tutReplay() { tutPlace(0); G.tut.step = 0; G.tut.wait = TUT_PACE.again; G.tut.cap = TUT_FIRST; tutKey(''); tutUI(); }
// 自分の側をやり直す（右半分だけ置き直す）
function tutRetry() { tutPlace(1); G.tut.cleared = false; held.clear(); tutUI(); }
// できた後：「できた！」を出し、秒を数えて次のレッスンへ。次へ移ったら true
function tutDone(dt) {
  G.tut.doneT += dt;
  if (!G.tut.shown && G.tut.doneT >= TUT_PACE.cheer) { G.tut.shown = true; bigText('できた！', 2.5); audio.sfx('win', 0.8); tutUI(); }
  if (!G.tut.shown || G.tut.i + 1 >= LESSONS.length) return false;
  // できた後、数秒で次のレッスンへ
  const left = Math.ceil(TUT_PACE.next - G.tut.doneT);
  if (left !== G.tut.left) { G.tut.left = left; tutUI(); }
  if (G.tut.doneT < TUT_PACE.next) return false;
  tutSetup(G.tut.i + 1); return true;
}
// 毎フレーム：できた後は少し見せて次のレッスンへ。その間も、お手本の手を1手ずつ自動で見せ（キーの案内つき）、終わったら最初から繰り返す
export function tutUpdate(dt) {
  if (G.tut.cleared && tutDone(dt)) return;
  const c = creatures[0];
  if (c.anim || [...dice].some((d) => d.anim && tutSide(d.x) === 0)) return;
  G.tut.wait -= dt;
  if (G.tut.wait > 0) return;
  const L = LESSONS[G.tut.i];
  if (G.tut.step >= L.steps.length) { tutReplay(); return; } // 終わったら少し待って最初から繰り返す
  const st = L.steps[G.tut.step++];
  G.tut.cap = st.cap;
  tutKey(st.key || '');
  if (st.dir != null) act(c, st.dir, st.mode || 'normal', st.dist ?? 2);
  G.tut.wait = st.wait ?? TUT_PACE.step;
  if (G.tut.step >= L.steps.length) G.tut.wait += TUT_PACE.tail;
  tutUI();
}
// チュートリアルを始める：遊ぶ前の設定を預かり、専用の設定・盤で始める
export function startTutorial(i = 0) {
  audio.init(); audio.sfx('ui');
  enterSpecial('tut', TUT_SETTINGS, 'tutpanel', { done: new Set(), i });
  // 盤面はチュートリアルの最初に1回だけ作る
  buildBoard(TUT_BOARD, 0, [demoCast(), myCast()]); // 左が手本、右が自分
  const cpu = creatures[0];
  // 手本は、少しゆっくり動かす
  cpu.scripted = true; for (const k of ['walkT', 'rollT', 'jumpT']) cpu[k] *= TUT_PACE.slow;
  for (const c of creatures) c.label.visible = true;
  resetCam();
  tutSetup(i);
  startGameMusic();
}
// 窓の大きさが変わったら、説明の高さを測り直す
window.addEventListener('resize', tutUI);
$('tutdemo').addEventListener('click', () => { audio.sfx('ui'); tutReplay(); blurActive(); });
$('tuttry').addEventListener('click', () => { audio.sfx('ui'); tutRetry(); blurActive(); });
// 最後のレッスンの後はタイトルへ
$('tutnext').addEventListener('click', () => { audio.sfx('ui'); if (G.tut.i + 1 < LESSONS.length) tutSetup(G.tut.i + 1); else toTitle(); });
$('tutskip').addEventListener('click', () => { audio.sfx('ui'); tutSetup(G.tut.i + 1); });
$('tutlesson').addEventListener('change', (e) => { audio.sfx('ui'); tutSetup(Number(e.target.value)); e.target.blur(); });
$('tutquit').addEventListener('click', () => { audio.sfx('ui'); toTitle(); });
$('tutbtn').addEventListener('click', () => startTutorial(0));
