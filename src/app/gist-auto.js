// 設定と成績の自動の同期をいつ行うか：開いた時・この端末で変わった時・ページに戻った時と、ときどき。
// この端末の記録を書き換えるのは、題名画面で窓を閉じている時だけ。書き換えたら、ページを読み込み直して使う
import { AUTO_CHECK, AUTO_PULL, AUTO_TICK } from '../data/gist.js';
import { $ } from './core.js';
import { locked, readLogin, snapshot, syncOnce } from './gist.js';
import { G } from './state.js';
import { windowOpen } from './windows.js';

const idle = () => G.state === 'title' && !windowOpen();
let seen = '', checked = 0, pulled = 0, pending = false, running = false;

// 同期の様子を、設定の窓の欄に出す
const note = (text) => { $('syncstatus').textContent = text; };
export async function syncNow() {
  if (running || !readLogin(localStorage)) return;
  running = true; checked = pulled = Date.now();
  try {
    const r = await locked(() => syncOnce(localStorage, idle));
    pending = r.pending; seen = snapshot(localStorage);
    if (r.changed) { location.reload(); return; }
    note(`自動同期：${new Date().toLocaleTimeString('ja-JP')} に同期しました。`);
  } catch (e) { note(`自動同期できませんでした：${e.message}`); }
  running = false;
}
function tick() {
  if (document.hidden || !readLogin(localStorage)) return;
  const now = Date.now();
  if ((pending && idle()) || now - pulled > AUTO_PULL) syncNow();
  else if (now - checked > AUTO_CHECK) {
    checked = now;
    if (snapshot(localStorage) !== seen) syncNow();
  }
}
// Claude のアーティファクトの中からは GitHub へ通信できないので、何もしない
if (!window.claude?.use) {
  syncNow();
  setInterval(tick, AUTO_TICK);
  // ページを離れる時は送り、戻った時は受け取る
  document.addEventListener('visibilitychange', syncNow);
}
