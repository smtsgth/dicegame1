// タイトル画面：設定の UI・設定の窓・生き物選び（CPU の細かい設定は ai-panel.js、3D プレビューは preview.js）
import { PARTS, PART_NAMES, SONGS } from '../audio.js';
import { AI_LEVELS, AUTO_DEFAULT, OFF_DEFAULT, nnFields } from '../ai.js';
import { settings, snap } from '../game/settings.js';
import { creatures } from '../game/board.js';
import { chainMul } from '../game/rules.js';
import { SPECIES } from '../creatures.js';
import { G } from './state.js';
import { PART_ICONS, speciesIcon } from './icons.js';
import { pickerPreviewSet, spIcon } from './preview.js';
import { $, COUNT_STEP, applyQuality, audio, maxPR, cam, camera, dynRes, renderer, saveSettings } from './core.js';
import { buildBoard } from './build.js';
import { fmtMul } from './match.js';
import { fmtTime } from './hud.js';
import { nextSong, prevSong, toggleShuffle } from './music.js';
import { startGame, toTitle, togglePause } from './flow.js';
import { setCamFix } from './input.js';
import { RST_DEFAULT, esc, syncAiSummary } from './ai-panel.js';

// ---- タイトル画面の UI ----
const sizeIn = $('size'), densIn = $('dens'), playersIn = $('players');
export const bgmSel = $('bgmsel');
bgmSel.innerHTML = '<option value="auto">おまかせ（順番）</option><option value="shuffle">シャッフル</option>' +
  SONGS.map((s, i) => `<option value="${i}">${i + 1}. ${s.title}</option>`).join('');

const fmtSec = (t) => `${+t.toFixed(3)}秒`; // 1/8 秒きざみ（例 2.125秒）
// 設定（settings）の値を、タイトル画面の部品（スライダー・選択・表示）に反映する。設定を変えた後はいつもこれを呼ぶ
export function syncTitleUI() {
  $('camfix').value = settings.camFix ? 'fix' : 'follow';
  sizeIn.value = settings.size; densIn.value = settings.dens; playersIn.value = settings.players;
  $('control').value = settings.control; $('timelimit').value = settings.time; $('timeval').textContent = settings.time > 0 ? fmtTime(settings.time) : 'なし'; $('quality').value = settings.quality; $('shadows').value = settings.shadows; syncAiSummary();
  bgmSel.value = settings.bgm; syncSetSong(); $('bgmvol').value = settings.bgmVol; $('sevol').value = settings.seVol;
  $('sizeval').textContent = `${settings.size} × ${settings.size}`;
  $('densval').textContent = `${settings.dens}%`;
  $('endfill').value = settings.endFill; $('endfillval').textContent = `${settings.endFill}%`;
  $('endtxt').textContent = `${settings.endFill}%`;
  $('playersval').textContent = `${settings.players}人`;
  $('fxlevel').value = settings.fxLevel;
  $('onerange').value = settings.oneRange === 'all' ? 'all' : 'link';
  $('maxstack').value = settings.maxStack; $('maxstackval').textContent = settings.maxStack === 1 ? '積めない' : `${settings.maxStack}段`;
  $('pushmax').value = settings.pushMax; $('pushmaxval').textContent = `${settings.pushMax}段`;
  $('countdown').value = settings.countdown; $('countdownval').textContent = settings.countdown ? `${settings.countdown}カウント（${+(settings.countdown * COUNT_STEP).toFixed(1)}秒）` : 'なし';
  $('climb').value = settings.climb; $('climbval').textContent = `${settings.climb}段`;
  $('jump1h').value = settings.jump1H; $('jump1hval').textContent = `${settings.jump1H}段`;
  $('throwmax').value = settings.throwMax; $('throwmaxval').textContent = `${settings.throwMax}マス`;
  syncTempoUI();
  syncSoundUI();
  renderPicker();
  if ($('setsumlist')) syncSetSummary();
}
// 連鎖・湧き・湧き上がる/消える速さの表示
function syncTempoUI() {
  $('chainrate').value = settings.chainRate; $('spawn').value = settings.spawn;
  $('chainval').textContent = settings.chainRate === 0 ? 'なし' : `+${fmtMul(settings.chainRate)}ずつ`;
  $('chainhint').textContent = `2連鎖 ×${fmtMul(chainMul(2))}・3連鎖 ×${fmtMul(chainMul(3))}・5連鎖 ×${fmtMul(chainMul(5))}`;
  $('spawnval').textContent = `${settings.spawn}%`;
  $('riseTime').value = settings.riseTime; $('riseval').textContent = fmtSec(settings.riseTime);
  $('risehint').textContent = settings.riseTime === 0 ? '一瞬で湧き上がる' : `${fmtSec(settings.riseTime)}かけて湧き上がる（初期0.875秒）`;
  $('sinkTime').value = settings.sinkTime; $('sinkval').textContent = fmtSec(settings.sinkTime);
  // 湧き上がる・消える速さの「初期値」釦：初期値のときは押せない
  for (const b of document.querySelectorAll('[data-rst]')) b.disabled = settings[b.dataset.rst] === RST_DEFAULT[b.dataset.rst];
  $('sinkhint').textContent = `${fmtSec(settings.sinkTime)}かけて沈みきる・その間は上に乗って連鎖できる（初期1秒）`;
  $('spawnhint').textContent = settings.spawn === 0 ? '新しいサイコロは出てきません' : settings.spawn < 70 ? 'のんびり' : settings.spawn <= 130 ? 'ふつう' : settings.spawn <= 200 ? 'はやい' : settings.spawn <= 400 ? 'とてもはやい' : settings.spawn <= 700 ? 'すごくはやい' : settings.spawn <= 1500 ? 'あふれる！' : 'あっという間に埋まる！';
}
// 音量を音の部品へ反映
function syncSoundUI() {
  audio.bgmVol = settings.bgmVol / 100; audio.seVol = settings.seVol / 100;
  for (const k of PARTS) { audio.partVol[k] = (settings.partVol[k] ?? 100) / 100; const el = $('pv_' + k); if (el) { el.value = settings.partVol[k] ?? 100; $('pvv_' + k).textContent = `${settings.partVol[k] ?? 100}%`; const b = el.parentElement.querySelector('.pv1'); if (b) b.disabled = (settings.partVol[k] ?? 100) === 100; } }
  audio.applyVolume();
}
sizeIn.addEventListener('input', () => { settings.size = Number(sizeIn.value); syncTitleUI(); });
densIn.addEventListener('input', () => {
  settings.dens = Number(densIn.value);
  // 初期量は終わる量より少なくしておく
  if (settings.endFill < settings.dens + 5) settings.endFill = Math.min(95, settings.dens + 5);
  syncTitleUI();
});
$('endfill').addEventListener('input', (e) => {
  settings.endFill = Number(e.target.value);
  if (settings.dens > settings.endFill - 5) settings.dens = Math.max(10, settings.endFill - 5);
  syncTitleUI();
});
playersIn.addEventListener('input', () => { settings.players = Number(playersIn.value); syncTitleUI(); });
$('fxlevel').addEventListener('change', (e) => { settings.fxLevel = e.target.value; saveSettings(); });
$('onerange').addEventListener('change', (e) => { settings.oneRange = e.target.value; saveSettings(); });
$('maxstack').addEventListener('input', (e) => { settings.maxStack = Number(e.target.value); syncTitleUI(); });
$('pushmax').addEventListener('input', (e) => { settings.pushMax = Number(e.target.value); syncTitleUI(); });
$('countdown').addEventListener('input', (e) => { settings.countdown = Number(e.target.value); syncTitleUI(); });
$('climb').addEventListener('input', (e) => { settings.climb = Number(e.target.value); syncTitleUI(); });
$('jump1h').addEventListener('input', (e) => { settings.jump1H = Number(e.target.value); syncTitleUI(); });
$('throwmax').addEventListener('input', (e) => { settings.throwMax = Number(e.target.value); syncTitleUI(); });
$('chainrate').addEventListener('input', (e) => { settings.chainRate = Number(e.target.value); syncTitleUI(); });
$('spawn').addEventListener('input', (e) => { settings.spawn = Number(e.target.value); syncTitleUI(); });
$('riseTime').addEventListener('input', (e) => { settings.riseTime = Number(e.target.value); syncTitleUI(); });
$('sinkTime').addEventListener('input', (e) => { settings.sinkTime = Number(e.target.value); syncTitleUI(); });
for (const [id, key, el0, d] of [['riseminus', 'riseTime', 'riseTime', -0.125], ['riseplus', 'riseTime', 'riseTime', 0.125], ['sinkminus', 'sinkTime', 'sinkTime', -0.125], ['sinkplus', 'sinkTime', 'sinkTime', 0.125],
  ['chainminus', 'chainRate', 'chainrate', -0.25], ['chainplus', 'chainRate', 'chainrate', 0.25]]) {
  $(id).addEventListener('click', () => {
    const el = $(el0); settings[key] = snap(settings[key] + d, Math.abs(d), Number(el.min), Number(el.max));
    audio.sfx('ui'); syncTitleUI();
  });
}
$('control').addEventListener('change', (e) => { settings.control = e.target.value; syncTitleUI(); });
$('ailevel').addEventListener('change', (e) => {
  const p = e.target.value;
  if (p in AI_LEVELS) settings.aiSlots = settings.aiSlots.map((o) => ({ preset: p, ...AI_LEVELS[p], auto: [...AUTO_DEFAULT], off: [...OFF_DEFAULT], species: o.species ?? -1, color: o.color ?? -1, ...nnFields(o) }));
  syncAiSummary();
});

$('camfix').addEventListener('change', (e) => setCamFix(e.target.value === 'fix', true));
$('quality').addEventListener('change', (e) => {
  settings.quality = e.target.value; saveSettings(); applyQuality();
  if (G.state === 'title') setupTitleScene();
});
$('shadows').addEventListener('change', (e) => { settings.shadows = e.target.value; saveSettings(); applyQuality(); });
$('timelimit').addEventListener('input', (e) => { settings.time = Number(e.target.value); syncTitleUI(); });
for (const [id, d] of [['timeminus', -15], ['timeplus', 15]]) {
  $(id).addEventListener('click', () => { settings.time = Math.max(0, Math.min(Number($("timelimit").max), settings.time + d)); audio.sfx('ui'); syncTitleUI(); });
}
bgmSel.addEventListener('change', (e) => {
  settings.bgm = e.target.value; audio.init();
  if (settings.bgm !== 'auto' && settings.bgm !== 'shuffle') audio.play(Number(settings.bgm));
  syncSetSong(); saveSettings();
});
// 設定の BGM：一時停止中と同じ見た目の曲名と、前・次・シャッフルのボタン。曲名の上のホイールでも曲を切り替える。
// 前・次で選んだ曲はその曲に決まる（プルダウンも同じ曲になる）。シャッフルは押すたびにオン・オフ
export function syncSetSong() {
  const b = settings.bgm, on = b === 'shuffle', sb = $('setshufflebtn');
  const esc = (x) => x.replace(/[<>&]/g, '');
  if (b === 'auto' || on) {
    // おまかせ・シャッフルでも、いま流れている曲の名前を出す（まだ流れていなければ流れ方を出す）
    const i = audio.song, mode = on ? '🔀 シャッフル' : '🔁 おまかせ（順番）';
    $('setsong').innerHTML = i >= 0 ? `<small>${mode}　♪ ${i + 1} / ${SONGS.length}</small>${esc(SONGS[i].title)}` : `<small>${mode}</small>${on ? 'ばらばらの順に流れる' : '曲順どおりに流れる'}`;
  } else { const i = Number(b); $('setsong').innerHTML = `<small>♪ ${i + 1} / ${SONGS.length}</small>${esc(SONGS[i].title)}`; }
  sb.classList.toggle('on', on); sb.setAttribute('aria-pressed', String(on)); sb.title = `シャッフル：${on ? 'オン' : 'オフ'}`;
}
// 曲選びの前後の釦：いまの曲から d 曲ずらして選ぶ（おまかせ・シャッフルの時は、鳴っている曲から）
function stepSetSong(d) {
  audio.init();
  const cur = settings.bgm === 'auto' || settings.bgm === 'shuffle' ? (audio.song >= 0 ? audio.song : (d > 0 ? -1 : 0)) : Number(settings.bgm);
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
let setWheelT = 0;
$('setsongwrap').addEventListener('wheel', (e) => {
  e.preventDefault();
  const now = performance.now();
  if (now - setWheelT < 250 || Math.abs(e.deltaY) < 1) return; // 1回の回転で何曲も飛ばないように
  setWheelT = now;
  stepSetSong(e.deltaY > 0 ? 1 : -1);
}, { passive: false });
$('bgmvol').addEventListener('input', (e) => { settings.bgmVol = Number(e.target.value); syncTitleUI(); });
// BGMの声部ごとの音量（0〜200%）
$('partvols').innerHTML = PARTS.map((k) => `<span class="row2 pv"><i class="pic" aria-hidden="true">${PART_ICONS[k]}</i><span class="pvn">${PART_NAMES[k]}</span><input id="pv_${k}" type="range" min="0" max="200" step="5" value="100" aria-label="${PART_NAMES[k]}の音量" style="flex:1" /><b id="pvv_${k}">100%</b><button type="button" class="pv1" data-k="${k}" title="${PART_NAMES[k]}を 100%（そのまま）に戻す" aria-label="${PART_NAMES[k]}を 100% に戻す">↺</button></span>`).join('');
// 声部ごと・すべてを 100%（そのまま）に戻す
$('partvols').addEventListener('click', (e) => { const b = e.target.closest('.pv1'); if (!b) return; settings.partVol[b.dataset.k] = 100; audio.sfx('ui'); syncTitleUI(); saveSettings(); });
$('partresetall').addEventListener('click', () => { for (const k of PARTS) settings.partVol[k] = 100; audio.sfx('ui'); syncTitleUI(); saveSettings(); });
$('partvols').addEventListener('input', (e) => { const k = e.target.id.replace('pv_', ''); if (!PARTS.includes(k)) return; settings.partVol[k] = Number(e.target.value); syncTitleUI(); });
$('partvols').addEventListener('change', () => saveSettings());
$('sevol').addEventListener('input', (e) => { settings.seVol = Number(e.target.value); syncTitleUI(); audio.sfx('ui'); });
$('startbtn').addEventListener('click', startGame);
$('retrybtn').addEventListener('click', startGame);
$('titlebtn').addEventListener('click', toTitle);
$('resumebtn').addEventListener('click', togglePause);
$('quitbtn').addEventListener('click', toTitle);
$('nextsongbtn').addEventListener('click', nextSong);
$('shufflebtn').addEventListener('click', toggleShuffle);
$('prevsongbtn').addEventListener('click', prevSong);
// 曲名の上でホイールを回すと曲を切り替える（下へ = 次の曲・上へ = 前の曲）
let songWheelT = 0;
$('pausesong').addEventListener('wheel', (e) => {
  e.preventDefault();
  const now = performance.now();
  if (now - songWheelT < 250 || Math.abs(e.deltaY) < 1) return; // 1回の回転で何曲も飛ばないように
  songWheelT = now;
  if (e.deltaY > 0) nextSong(); else prevSong();
}, { passive: false });

// ---- 生き物選び（プレビューは preview.js） ----
function renderPicker() {
  $('species').innerHTML = SPECIES.map((s, i) => `<button class="sp${i === settings.species ? ' on' : ''}" data-i="${i}">${spIcon(i, i === settings.species ? settings.color : 0)}${s.name}</button>`).join('');
  const sp = SPECIES[settings.species];
  $('colors').innerHTML = sp.colors.map((c, i) =>
    `<button class="sw${i === settings.color ? ' on' : ''}" data-i="${i}" title="${sp.colorNames[i]}" style="background:#${c.toString(16).padStart(6, '0')}"></button>`).join('');
  $('pickname').textContent = `${sp.name}（${sp.colorNames[settings.color]}）`;
  // 能力値（10段階）：10マスのバーと数字で
  const bar = (n) => `<i class="ab">${'<b></b>'.repeat(n)}${'<u></u>'.repeat(10 - n)}</i><em>${n}</em>`;
  $('pickstats').innerHTML = ['ころがし', 'あるき', 'ジャンプ'].map((t, k) => `<span>${t}</span>${bar(sp.ab[k])}`).join('');
  pickerPreviewSet(settings.species, settings.color);
  $('picker').classList.toggle('dim', settings.control !== 'human');
}
$('species').addEventListener('click', (e) => {
  const b = e.target.closest('button'); if (!b) return;
  settings.species = Number(b.dataset.i); settings.color = 0; audio.init(); audio.sfx('ui'); renderPicker();
});
$('colors').addEventListener('click', (e) => {
  const b = e.target.closest('button'); if (!b) return;
  settings.color = Number(b.dataset.i); audio.sfx('ui'); renderPicker();
});

window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  if (dynRes.pr > maxPR()) { dynRes.pr = maxPR(); renderer.setPixelRatio(dynRes.pr); } // 広げたときに細かすぎないように
  renderer.setSize(window.innerWidth, window.innerHeight);
  dynRes.cool = 2;
});

// タイトル背景：全種類の生き物が並ぶデモ盤面
export function setupTitleScene() {
  const demo = SPECIES.map((s, i) => ({ name: s.name, isAI: true, species: i, color: Math.floor(Math.random() * 5) })).slice(0, 6);
  buildBoard(24, 0.35, demo);
  G.human = null;
  for (const c of creatures) c.label.visible = false;
  cam.target.set(0, 0, 0); cam.dist = 22;
}

// ---- 設定の窓（ゲームの設定はすべてこの窓にまとめる）とタイトルの「いまの設定」 ----
export function syncSetSummary() {
  const SUM_ROWS = [['フィールド', 'sizeval'], ['人数', 'playersval'], ['操作', 'control'], ['CPU', 'ailevel'], ['制限時間', 'timeval'], ['サイコロの湧く速さ', 'spawnval'], ['連鎖倍率', 'chainval'], ['BGM', 'bgmsel']];
  const txt = (el) => (el.tagName === 'SELECT' ? (el.selectedOptions[0] ? el.selectedOptions[0].textContent : '') : el.textContent);
  $('setsumlist').innerHTML = SUM_ROWS.map(([k, id]) => `<dt>${k}</dt><dd>${txt($(id)).replace(/[<>&]/g, '')}</dd>`).join('');
}
// 設定の窓が開いているか
const setOpen = () => !$('setpanel').classList.contains('hidden');
// 設定の窓を閉じて保存し、要約の表示を更新する
function closeSettings() { $('setpanel').classList.add('hidden'); saveSettings(); syncSetSummary(); }
$('setbtn').addEventListener('click', () => { audio.sfx('ui'); syncTitleUI(); $('setpanel').classList.remove('hidden'); $('setpanel').scrollTop = 0; });
$('setclose').addEventListener('click', () => { audio.sfx('ui'); closeSettings(); });
// 窓の外側（暗いところ）を押しても閉じる
$('setpanel').addEventListener('click', (e) => { if (e.target === $('setpanel')) closeSettings(); });
// 音の提供元の小窓（タイトルの ♪ アイコン）
const creditOpen = () => !$('creditpanel').classList.contains('hidden');
$('creditbtn').addEventListener('click', () => { audio.sfx('ui'); $('creditpanel').classList.remove('hidden'); });
$('creditclose').addEventListener('click', () => { audio.sfx('ui'); $('creditpanel').classList.add('hidden'); });
$('creditpanel').addEventListener('click', (e) => { if (e.target === $('creditpanel')) $('creditpanel').classList.add('hidden'); });
window.addEventListener('keydown', (e) => {
  if (G.state === 'title' && e.code === 'Escape' && creditOpen()) { e.preventDefault(); $('creditpanel').classList.add('hidden'); return; }
  if (G.state === 'title' && e.code === 'Escape' && setOpen() && $('aipanel').classList.contains('hidden')) { e.preventDefault(); closeSettings(); }
});


// タイトルの題名の左右に、生き物を並べて飾る（アイコンは描けた順に出す）
function fillTitleChars() {
  const pick = [[0, 0], [1, 1], [2, 0], [3, 2], [4, 1], [0, 3]];
  const html = (a) => a.map(([i, c], k) => { const u = speciesIcon(i % SPECIES.length, c); return u ? `<img src="${u}" alt="" style="animation-delay:${(k * 0.35).toFixed(2)}s"/>` : ''; }).join('');
  $('ttll').innerHTML = html(pick.slice(0, 3)); $('ttlr').innerHTML = html(pick.slice(3));
}
try { fillTitleChars(); } catch (e) { /* 描けなくても題名は出る */ }
