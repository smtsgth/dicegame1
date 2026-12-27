// チュートリアルの上の窓：レッスンの選択・お手本と自分の説明・釦
import { LESSONS } from '../data/lessons.js';
import { TUT_FIRST, TUT_NEXT } from '../data/texts.js';
import { creatures } from '../game/board.js';
import { $ } from './core.js';
import { G } from './state.js';

// できた後の一言：次のレッスンまでの秒数か、全部終わったこと
function tutNextText() {
  if (G.tut.i + 1 >= LESSONS.length) return 'これで全部のレッスンが終わり！';
  return G.tut.shown ? `${Math.max(1, G.tut.left)}秒後に次のレッスンへ…` : '';
}
// 上の窓の2行の説明。名前の札は、生き物の頭の上の名前と同じ色
function capHtml(demo, mine) {
  const who = (c, text) => `<span class="who" style="background:${c.slotColor}">${text}</span>`; // 「お手本」「あなた」の札（頭の上の名札と同じ色）
  return `${who(creatures[0], '👀 お手本（左）')}${demo}<br>${who(creatures[1], '✋ あなた（右）')}${mine}`;
}
// 上の窓の高さを、全レッスンの中で一番高くなる時に固定する（説明の長さで窓や盤面の大きさが変わらないように）
const viewKey = () => `${window.innerWidth}x${window.innerHeight} ${document.fonts?.status}`;
// 窓の大きさを固定にする：全部の説明を順に入れてみて、いちばん高いものに合わせる
function fixPanel() {
  const panel = $('tutpanel'), cap = $('tutcap'), next = $('tutnext'), skip = $('tutskip');
  G.tut.fitKey = viewKey();
  next.firstElementChild.textContent = TUT_NEXT; next.hidden = false; skip.hidden = true; // 釦の並びが一番広い時
  panel.style.height = '';
  let height = 0;
  for (const L of LESSONS) for (const demo of [TUT_FIRST, ...L.steps.map((s) => s.cap)]) {
    cap.innerHTML = capHtml(demo, L.task);
    height = Math.max(height, panel.offsetHeight);
  }
  panel.style.height = `${height}px`;
}
// レッスンの選択・説明・進み具合の表示を更新する
export function tutUI() {
  if (!G.tut) return;
  const L = LESSONS[G.tut.i];
  $('tutlesson').innerHTML = LESSONS.map((l, k) => `<option value="${k}"${k === G.tut.i ? ' selected' : ''}>${G.tut.done.has(k) ? '✔ ' : ''}${k + 1}. ${l.title}</option>`).join('');
  $('tutcap').innerHTML = capHtml(G.tut.cap, G.tut.cleared ? `<b class="ok">できた！ ${tutNextText()}</b>` : L.task);
  if (G.tut.fitKey !== viewKey()) fixPanel(); // 画面の大きさが変わったら測り直す
  const last = G.tut.i + 1 >= LESSONS.length, next = $('tutnext');
  next.hidden = !G.tut.cleared && !G.tut.done.has(G.tut.i);
  next.firstElementChild.textContent = last ? 'おわる' : TUT_NEXT;
  next.classList.toggle('glow', G.tut.cleared);
  $('tutskip').hidden = last || !next.hidden; // 「次のレッスン」が出ている間は、同じ動きなので出さない
}
