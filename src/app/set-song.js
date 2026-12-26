// 設定の窓の BGM 選び：曲名の表示・前と次・シャッフル・プルダウン
import { SONGS } from '../data/songs.js';
import { settings } from '../game/settings.js';
import { $, audio, saveSettings } from './core.js';
import { esc } from './html.js';

export const bgmSel = $('bgmsel');
bgmSel.innerHTML = '<option value="auto">おまかせ（順番）</option><option value="shuffle">シャッフル</option>' +
  SONGS.map((s, i) => `<option value="${i}">${i + 1}. ${s.title}</option>`).join('');
// 曲を 1 つに決めていないか（おまかせ・シャッフル）
export const songIsOpen = () => settings.bgm === 'auto' || settings.bgm === 'shuffle';

bgmSel.addEventListener('change', (e) => {
  settings.bgm = e.target.value; audio.init();
  if (!songIsOpen()) audio.play(Number(settings.bgm));
  syncSetSong(); saveSettings();
});
// 設定の BGM：一時停止中と同じ見た目の曲名と、前・次・シャッフルのボタン。曲名の上のホイールでも曲を切り替える。
// 前・次で選んだ曲はその曲に決まる（プルダウンも同じ曲になる）。シャッフルは押すたびにオン・オフ
export function syncSetSong() {
  const b = settings.bgm, on = b === 'shuffle', sb = $('setshufflebtn');
  if (songIsOpen()) {
    // おまかせ・シャッフルでも、いま流れている曲の名前を出す（まだ流れていなければ流れ方を出す）
    const i = audio.song, mode = on ? '🔀 シャッフル' : '🔁 おまかせ（順番）';
    $('setsong').innerHTML = i >= 0 ? `<small>${mode}　♪ ${i + 1} / ${SONGS.length}</small>${esc(SONGS[i].title)}` : `<small>${mode}</small>${on ? 'ばらばらの順に流れる' : '曲順どおりに流れる'}`;
  } else { const i = Number(b); $('setsong').innerHTML = `<small>♪ ${i + 1} / ${SONGS.length}</small>${esc(SONGS[i].title)}`; }
  sb.classList.toggle('on', on); sb.setAttribute('aria-pressed', String(on)); sb.title = `シャッフル：${on ? 'オン' : 'オフ'}`;
}
// 曲選びの前後の釦：いまの曲から d 曲ずらして選ぶ（おまかせ・シャッフルの時は、鳴っている曲から）
function stepSetSong(d) {
  audio.init();
  const cur = songIsOpen() ? (audio.song >= 0 ? audio.song : (d > 0 ? -1 : 0)) : Number(settings.bgm);
  const i = (((cur + d) % SONGS.length) + SONGS.length) % SONGS.length;
  settings.bgm = String(i); bgmSel.value = settings.bgm; audio.play(i);
  syncSetSong(); saveSettings();
}
$('setprevbtn').addEventListener('click', () => stepSetSong(-1));
$('setnextbtn').addEventListener('click', () => stepSetSong(1));
$('setshufflebtn').addEventListener('click', () => {
  settings.bgm = settings.bgm === 'shuffle' ? 'auto' : 'shuffle'; bgmSel.value = settings.bgm;
  audio.sfx('ui'); syncSetSong(); saveSettings();
});
// 曲名 id の上でホイールを回すと曲を切り替える（下へ = 次の曲・上へ = 前の曲）。1回の回転で何曲も飛ばないように間をあける
export function onSongWheel(id, step) {
  let last = 0;
  $(id).addEventListener('wheel', (e) => {
    e.preventDefault();
    const now = performance.now();
    if (now - last < 250 || Math.abs(e.deltaY) < 1) return;
    last = now; step(e.deltaY > 0 ? 1 : -1);
  }, { passive: false });
}
onSongWheel('setsongwrap', stepSetSong);
