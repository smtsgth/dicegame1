// BGM：曲の順番・シャッフル・ゲーム開始時の曲選び
import { SONGS } from '../data/songs.js';
import { settings } from '../game/settings.js';
import { $, audio, saveSettings } from './core.js';
import { toast } from './messages.js';
import { bgmSel, songIsOpen, syncSetSong } from './set-song.js';

let songQueuePos = Math.floor(Math.random() * SONGS.length); // 「おまかせ」で次に流す曲（始まりは毎回ちがう）
// 聞いた曲の順番（前の曲へ戻るため。シャッフルでも聞いた順に戻る）
const songHist = [];
let songBack = false; // 「前の曲」で戻っている時の印（聞いた順の記録に足さない）
audio.onSongChange = (i, title) => {
  if (!songBack && songHist[songHist.length - 1] !== i) { songHist.push(i); if (songHist.length > 50) songHist.shift(); }
  songBack = false;
  toast(`♪ ${i + 1}. ${title}`);
  $('pausesong').innerHTML = `<small>♪ ${i + 1} / ${SONGS.length}</small>${title}`;
  syncSetSong(); // 設定の窓の曲名も、おまかせ・シャッフルなら流れている曲にする
};
audio.onSongEnd = () => {
  if (songIsOpen()) nextSong();
  else audio.play(audio.song);
};
// 次の曲へ（シャッフルなら同じ曲が続かないようにランダム）
export function nextSong() {
  if (!audio.ctx) return;
  if (settings.bgm === 'shuffle') {
    let n; do { n = Math.floor(Math.random() * SONGS.length); } while (n === audio.song && SONGS.length > 1);
    audio.play(n);
  } else audio.play(audio.song + 1);
}
// 前の曲へ
export function prevSong() {
  if (!audio.ctx) return;
  if (settings.bgm === 'shuffle' && songHist.length > 1) { songHist.pop(); songBack = true; audio.play(songHist[songHist.length - 1]); }
  else { songBack = settings.bgm === 'shuffle'; audio.play(audio.song - 1); }
}
// シャッフルの切り替え（切ると曲順どおり＝おまかせに）
export function syncShuffleBtn() {
  const on = settings.bgm === 'shuffle', b = $('shufflebtn');
  b.classList.toggle('on', on); b.setAttribute('aria-pressed', String(on)); b.title = `シャッフル：${on ? 'オン' : 'オフ'}（S）`;
}
// シャッフルの切り替え
export function toggleShuffle() {
  settings.bgm = settings.bgm === 'shuffle' ? 'auto' : 'shuffle';
  bgmSel.value = settings.bgm;
  saveSettings(); syncShuffleBtn(); audio.sfx('ui');
  toast(settings.bgm === 'shuffle' ? '🔀 シャッフル：オン' : '🔁 シャッフル：オフ（曲順どおり）');
}
// ゲーム開始時の曲選び（設定が自動・シャッフルなら曲を選び、番号指定ならその曲）
export function startGameMusic() {
  if (!audio.ctx) return;
  if (settings.bgm === 'auto') audio.play(songQueuePos++);
  else if (settings.bgm === 'shuffle') audio.play(Math.floor(Math.random() * SONGS.length));
  else audio.play(Number(settings.bgm));
}
// 消音の切り替え
export function toggleMute() { audio.setMuted(!audio.muted); toast(audio.muted ? '🔇 消音' : '🔊 音あり'); }
