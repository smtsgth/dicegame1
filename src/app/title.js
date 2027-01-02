// タイトル画面：始める・やめる・曲の釦、題名の飾り、音の提供元の小窓（設定の窓は settings-ui.js、盤面は title-stage.js）
import { APP_NAME } from '../data/texts.js';
import { SPECIES } from '../creatures.js';
import { G } from './state.js';
import { $, audio } from './core.js';
import { startGame, toTitle, togglePause } from './flow.js';
import { speciesIcon } from './icons.js';
import { later } from './later.js';
import { nextSong, prevSong, toggleShuffle } from './music.js';
import { onSongWheel } from './set-song.js';

// 題名とブラウザのタブに、アプリケーションの名前を出す
$('ttlname').textContent = document.title = APP_NAME;

// 押すと決まった関数を呼ぶだけの釦
const BUTTONS = {
  startbtn: startGame, retrybtn: startGame, titlebtn: toTitle, resumebtn: togglePause, quitbtn: toTitle,
  nextsongbtn: nextSong, prevsongbtn: prevSong, shufflebtn: toggleShuffle,
};
for (const [id, fn] of Object.entries(BUTTONS)) $(id).addEventListener('click', fn);
onSongWheel('pausesong', (d) => (d > 0 ? nextSong() : prevSong()));

// 音の提供元の小窓（タイトルの ♪ アイコン）
$('creditbtn').addEventListener('click', () => { audio.sfx('ui'); $('creditpanel').classList.remove('hidden'); });
$('creditclose').addEventListener('click', () => { audio.sfx('ui'); $('creditpanel').classList.add('hidden'); });
$('creditpanel').addEventListener('click', (e) => { if (e.target === $('creditpanel')) $('creditpanel').classList.add('hidden'); });
// タイトル画面の Esc：開いている窓のうち、手前にあるものから1つ閉じる（[窓, 閉じる釦]。学習中は学習の窓の釦が無効なので閉じない）
const ESC_CLOSE = [['aipanel', 'aiclose'], ['creditpanel', 'creditclose'], ['pzlist', 'pzlistclose'], ['replaypanel', 'replayclose'], ['trainpanel', 'trainclose'], ['setpanel', 'setclose']];
window.addEventListener('keydown', (e) => {
  if (G.state !== 'title' || e.code !== 'Escape') return;
  const open = ESC_CLOSE.find(([panel]) => !$(panel).classList.contains('hidden'));
  if (open) { e.preventDefault(); $(open[1]).click(); }
});

// タイトルの題名の左右に、生き物を並べて飾る（アイコンは描けた順に出す）
function fillTitleChars() {
  const pick = [[0, 0], [1, 1], [2, 0], [3, 2], [4, 1], [0, 3]]; // 題字の両側に並べる生き物 [種類, 色]
  // 左右で大きさや傾きを変えた顔の絵
  const img = ([i, c], k) => {
    const u = speciesIcon(i % SPECIES.length, c);
    return u ? `<img src="${u}" alt="" style="animation-delay:${(k * 0.35).toFixed(2)}s"/>` : '';
  };
  const html = (a) => a.map(img).join(''); // 片側ぶんの絵
  $('ttll').innerHTML = html(pick.slice(0, 3)); $('ttlr').innerHTML = html(pick.slice(3));
}
later(() => { try { fillTitleChars(); } catch (e) { /* 描けなくても題名は出る */ } });
