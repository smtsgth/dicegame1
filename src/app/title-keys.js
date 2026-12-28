// タイトル画面のキー操作：矢印（WASD）でメニューと生き物選びの盤面の上を動き、Enter で決める
import { MOVE_KEYS } from '../data/keys.js';
import { $, audio } from './core.js';
import { G } from './state.js';
import { pick, pickSpecies } from './picker.js';
import { menu } from './title-menu.js';

// タイトルの上に、別の窓（設定・一覧など）が開いているか
const covered = () => !!document.querySelector('.overlay:not(.hidden):not(#title)');
// 生き物選び（奥）から dir の向きへ。下へはみ出したら、メニューへ戻る
function moveInPick(dir) {
  const to = pick.step(pick.chosen, dir);
  if (to >= 0) { pickSpecies(to); pick.buttons[to].focus(); }
  else if (dir === 2) menu.buttons[menu.chosen].focus();
}
// メニュー（手前）から dir の向きへ（跳び移るのは、釦が選ばれた時に title-menu.js が行う）。上へはみ出したら、生き物選びへ
function moveInMenu(dir) {
  const to = menu.step(menu.chosen, dir);
  if (to >= 0) menu.buttons[to].focus();
  else if (dir === 0 && !$('picker').inert) pick.buttons[pick.chosen].focus();
}
window.addEventListener('keydown', (e) => {
  if (G.state !== 'title' || covered() || e.ctrlKey || e.metaKey || e.altKey) return;
  const dir = MOVE_KEYS[e.code], now = document.activeElement;
  if (dir !== undefined) {
    e.preventDefault(); // 窓が送られないように
    audio.sfx('ui');
    if ($('species').contains(now)) moveInPick(dir); else moveInMenu(dir);
  } else if (e.code === 'Enter' && !e.repeat && (!now || now === document.body)) {
    e.preventDefault(); menu.buttons[menu.chosen].click(); // どの釦も選んでいなければ、生き物が乗っている項目を決める
  }
});
