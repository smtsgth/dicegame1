// 画面の表示：点数・時計・地図・ポップアップ・大きな文字・お知らせ
import { DIRS, PIP_COLORS } from '../game/constants.js';
import { endFill, settings } from '../game/settings.js';
import { faceToward } from '../game/orient.js';
import { N, at, creatures, grid } from '../game/board.js';
import { G } from './state.js';
import { $, cam, camera, saveSettings } from './core.js';
import { screenToWorldDir } from './input.js';

const mm = $('minimap'), mmg = mm.getContext('2d');
// 右上の地図：小 → 大 → 非表示 を切り替える（L キー・地図をクリック・非表示のときは地図ボタン）
const MAP_MODES = { small: [180, '地図：小'], large: [300, '地図：大'], off: [0, '地図：非表示'] };
function applyMap() {
  const m = MAP_MODES[settings.map] ? settings.map : 'small';
  mm.classList.toggle('hidden', m === 'off');
  document.body.classList.toggle('maplarge', m === 'large');
  $('mapbtn').classList.toggle('hidden', m !== 'off');
  if (m !== 'off' && mm.width !== MAP_MODES[m][0]) { mm.width = mm.height = MAP_MODES[m][0]; mm.style.width = mm.style.height = MAP_MODES[m][0] + 'px'; }
}
export function cycleMap(to) {
  const order = ['small', 'large', 'off'];
  settings.map = to || order[(order.indexOf(settings.map) + 1) % order.length];
  applyMap(); saveSettings(); toast('🗺 ' + MAP_MODES[settings.map][1]);
}
mm.addEventListener('click', () => cycleMap());
$('mapbtn').addEventListener('click', () => cycleMap('small'));
applyMap();
let hudTick = 0, lastCompass = '';
const PIP_LAYOUT = { 1: [4], 2: [2, 6], 3: [2, 4, 6], 4: [0, 2, 6, 8], 5: [0, 2, 4, 6, 8], 6: [0, 2, 3, 5, 6, 8] };
function setPips(el, v) {
  el.innerHTML = Array.from({ length: 9 }, (_, i) => `<i${PIP_LAYOUT[v]?.includes(i) ? ` style="background:${PIP_COLORS[v]}"` : ''}></i>`).join('');
  el.classList.toggle('one', v === 1);
}
// 1時間を超えたら 1:02:03 のように時間も出す
export const fmtTime = (s) => { const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), ss = String(Math.floor(s % 60)).padStart(2, '0'); return h > 0 ? `${h}:${String(m).padStart(2, '0')}:${ss}` : `${m}:${ss}`; };

// 変わったときだけDOMを書き換える（レイアウトの再計算を減らす）
const hudCache = {};
function setText(id, v) { if (hudCache[id] !== v) { hudCache[id] = v; $(id).textContent = v; } }
function setHTML(id, v) { if (hudCache['h' + id] !== v) { hudCache['h' + id] = v; $(id).innerHTML = v; } }
export function updateHUD() {
  if (G.state === 'title' || !creatures.length) return;
  if ((hudTick & 3) === 0) {
    const sorted = [...creatures].sort((a, b) => b.score - a.score);
    const row = (c, i) => `
      <div class="row${c === G.human ? ' me' : ''}${creatures[G.followIdx] === c ? ' follow' : ''}">
        <span class="rk">${i + 1}</span><span class="dot" style="background:${c.slotColor}"></span>
        <span class="nm">${c.name}${c.isAI && c.aiName ? `<small>${c.aiName}</small>` : ''}</span><span class="sc">${c.score.toLocaleString()}</span>
      </div>`;
    // 17人以上のときは上位15人と、あなた・追っている相手だけを出す（画面からはみ出さないように）
    let rows;
    if (sorted.length <= 16) rows = sorted.map(row).join('');
    else {
      const TOP = 15;
      rows = sorted.slice(0, TOP).map(row).join('');
      const extra = sorted.map((c, i) => [c, i]).filter(([c, i]) => i >= TOP && (c === G.human || creatures[G.followIdx] === c));
      if (extra.length) rows += `<div class="more">⋯</div>` + extra.map(([c, i]) => row(c, i)).join('');
      rows += `<div class="more">ほか${sorted.length - TOP - extra.length}人</div>`;
    }
    const html = rows + `<div class="lv">LEVEL ${G.level}</div>`;
    setHTML('board', html);
    $('board').classList.toggle('many', creatures.length > 8);
  }
  setText('timer', settings.time > 0 ? `残り ${fmtTime(Math.max(0, settings.time - G.elapsed))}` : fmtTime(G.elapsed));
  const fw = `${Math.min(100, (G.fill / endFill()) * 100).toFixed(1)}%`;
  if (hudCache.fw !== fw) { hudCache.fw = fw; $('fill').style.width = fw; }
  setText('fillpct', `${Math.round(G.fill * 100)}%`);

  const ids = ['cf-up', 'cf-right', 'cf-down', 'cf-left'];
  const comp = $('compass');
  const fc = G.human || creatures[G.followIdx];
  const here = fc && at(fc.x, fc.z);
  if (here && here.state === 'normal') {
    // 転がっている最中は前の表示をそのまま残す（暗転させない）
    if (!here.anim) {
      comp.classList.remove('off');
      const vals = [here.top];
      for (let i = 0; i < 4; i++) { const [dx, dz] = DIRS[screenToWorldDir(i)]; vals.push(faceToward(here.q, -dx, -dz)); }
      const key = vals.join('');
      if (key !== lastCompass) {
        lastCompass = key;
        setPips($('cf-top'), vals[0]);
        ids.forEach((id, i) => setPips($(id), vals[i + 1]));
      }
    }
  } else if (lastCompass !== 'off') {
    lastCompass = 'off';
    comp.classList.add('off');
  }

  if ((hudTick++ & 3) !== 0) return;
  const W = mm.width, pad = 6, cs = (W - pad * 2) / N;
  mmg.clearRect(0, 0, W, W);
  mmg.save();
  mmg.translate(W / 2, W / 2); mmg.rotate(cam.yaw); mmg.translate(-W / 2, -W / 2);
  mmg.fillStyle = '#3f6b45'; mmg.fillRect(pad, pad, cs * N, cs * N);
  for (const col of grid) {
    const d = col[col.length - 1];
    if (!d) continue;
    mmg.globalAlpha = d.state === 'sinking' ? 0.35 + d.h * 0.4 : d.state === 'rising' ? 0.45 : 1;
    mmg.fillStyle = PIP_COLORS[d.top];
    mmg.fillRect(pad + d.x * cs + 0.5, pad + d.z * cs + 0.5, cs - 1, cs - 1);
    if (col.length > 1) { // 積んである所は白い枠（段数ぶん太く）
      mmg.strokeStyle = '#fff'; mmg.lineWidth = col.length - 0.5;
      mmg.strokeRect(pad + d.x * cs + 1, pad + d.z * cs + 1, cs - 2, cs - 2);
    }
  }
  mmg.globalAlpha = 1;
  for (const c of creatures) {
    mmg.fillStyle = c.slotColor; mmg.strokeStyle = c === G.human ? '#fff' : '#000'; mmg.lineWidth = 2;
    mmg.beginPath(); mmg.arc(pad + (c.x + 0.5) * cs, pad + (c.z + 0.5) * cs, Math.max(3.5, cs * 0.7), 0, Math.PI * 2);
    mmg.fill(); mmg.stroke();
  }
  mmg.restore();
}

export function popup(pos, text, cls = '', color) {
  const p = pos.clone().project(camera);
  if (p.z > 1 || Math.abs(p.x) > 1.1 || Math.abs(p.y) > 1.1) return;
  const el = document.createElement('div');
  el.className = `popup ${cls}`;
  el.textContent = text;
  if (color) el.style.setProperty('--c', color);
  el.style.left = `${(p.x * 0.5 + 0.5) * window.innerWidth}px`;
  el.style.top = `${(-p.y * 0.5 + 0.5) * window.innerHeight}px`;
  $('popups').appendChild(el);
  setTimeout(() => el.remove(), 1500);
}
export function bigText(text, power = 1, sub = '', scale = 1) {
  const el = $('bigtext');
  el.textContent = text;
  if (sub) { const sm = document.createElement('small'); sm.textContent = sub; el.appendChild(sm); }
  el.classList.toggle('hot', power >= 4);
  el.style.fontSize = `${Math.round(Math.min(110, 56 + power * 8) * scale)}px`;
  el.classList.remove('show'); void el.offsetWidth; el.classList.add('show');
}
export function flash(color) {
  const el = $('flash');
  el.style.background = color;
  el.classList.remove('on'); void el.offsetWidth; el.classList.add('on');
}
let toastTimer = null;
export function toast(text) {
  const el = $('songtoast');
  el.textContent = text; el.classList.add('show');
  clearTimeout(toastTimer); toastTimer = setTimeout(() => el.classList.remove('show'), 3000);
}
