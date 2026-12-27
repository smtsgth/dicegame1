// 設定の窓の BGM 選び：曲名の表示・前と次・シャッフル・プルダウン
import { SONGS } from '../data/songs.js';
import { $, audio } from './core.js';
import { esc } from './html.js';
import { change, opt } from './options.js';
import { effect, signal } from './signal.js';

export const playing = signal(-1); // いま流れている曲の番号（まだ流れていなければ -1）。曲が替わるたびに music.js が入れる
const bgmSel = $('bgmsel'); // 曲を選ぶ欄
bgmSel.innerHTML = '<option value="auto">おまかせ（順番）</option><option value="shuffle">シャッフル</option>' +
  SONGS.map((s, i) => `<option value="${i}">${i + 1}. ${s.title}</option>`).join('');
// 曲を 1 つに決めていないか（おまかせ・シャッフル）
export const songIsOpen = () => opt('bgm') === 'auto' || opt('bgm') === 'shuffle';
// シャッフルの入／切（切ると曲順どおり＝おまかせに）
export const flipShuffle = () => change({ bgm: opt('bgm') === 'shuffle' ? 'auto' : 'shuffle' });
// シャッフルの釦 b の見た目を、設定に追従させる。hint：説明の後ろに足す文字
export const bindShuffle = (b, hint = '') => effect(() => {
  const on = opt('bgm') === 'shuffle';
  b.classList.toggle('on', on); b.setAttribute('aria-pressed', String(on)); b.title = `シャッフル：${on ? 'オン' : 'オフ'}${hint}`;
});

bgmSel.addEventListener('change', (e) => {
  change({ bgm: e.target.value }); audio.init();
  if (!songIsOpen()) audio.play(Number(opt('bgm')));
});
effect(() => { bgmSel.value = opt('bgm'); });
// 設定の BGM：一時停止中と同じ見た目の曲名と、前・次・シャッフルのボタン。曲名の上のホイールでも曲を切り替える。
// 前・次で選んだ曲はその曲に決まる（プルダウンも同じ曲になる）。シャッフルは押すたびにオン・オフ
effect(() => {
  const on = opt('bgm') === 'shuffle', i = songIsOpen() ? playing.get() : Number(opt('bgm'));
  // おまかせ・シャッフルでも、いま流れている曲の名前を出す（まだ流れていなければ流れ方を出す）
  const mode = !songIsOpen() ? '' : on ? '🔀 シャッフル' : '🔁 おまかせ（順番）';
  $('setsong').innerHTML = i >= 0 ? `<small>${mode && mode + '　'}♪ ${i + 1} / ${SONGS.length}</small>${esc(SONGS[i].title)}` : `<small>${mode}</small>${on ? 'ばらばらの順に流れる' : '曲順どおりに流れる'}`;
});
bindShuffle($('setshufflebtn'));
// 曲選びの前後の釦：いまの曲から d 曲ずらして選ぶ（おまかせ・シャッフルの時は、鳴っている曲から）
function stepSetSong(d) {
  audio.init();
  // 今流れている曲から前後へ。端まで来たら反対の端へ回る
  const cur = songIsOpen() ? (audio.song >= 0 ? audio.song : (d > 0 ? -1 : 0)) : Number(opt('bgm'));
  const i = (((cur + d) % SONGS.length) + SONGS.length) % SONGS.length;
  change({ bgm: String(i) }); audio.play(i);
}
$('setprevbtn').addEventListener('click', () => stepSetSong(-1));
$('setnextbtn').addEventListener('click', () => stepSetSong(1));
$('setshufflebtn').addEventListener('click', () => { flipShuffle(); audio.sfx('ui'); });
// 曲名 id の上でホイールを回すと曲を切り替える（下へ = 次の曲・上へ = 前の曲）。1回の回転で何曲も飛ばないように間をあける
export function onSongWheel(id, step) {
  // 前に曲を替えた時刻
  let last = 0;
  $(id).addEventListener('wheel', (e) => {
    e.preventDefault();
    const now = performance.now();
    if (now - last < 250 || Math.abs(e.deltaY) < 1) return;
    last = now; step(e.deltaY > 0 ? 1 : -1);
  }, { passive: false });
}
onSongWheel('setsongwrap', stepSetSong);
