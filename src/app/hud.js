// 画面の表示：点数・時計・地図・ポップアップ・大きな文字・お知らせ
import { DIRS, PIP_COLORS } from '../game/constants.js';
import { endFill, settings } from '../game/settings.js';
import { faceToward } from '../game/orient.js';
import { N, at, creatures, grid } from '../game/board.js';
import { G } from './state.js';
import { $, cam, camera, saveSettings } from './core.js';
import { screenToWorldDir } from './input.js';
import { speciesIcon } from './icons.js';
import { SPECIES } from '../creatures.js';

const mm = $('minimap'), mmg = mm.getContext('2d');
// 右上の地図：小 → 大 → 非表示 を切り替える（L キー・地図をクリック・非表示のときは地図ボタン）
const MAP_MODES = { small: [180, '地図：小'], large: [300, '地図：大'], off: [0, '地図：非表示'] };
// 地図の大きさ・表示を settings.map に合わせる
function applyMap() {
  const m = MAP_MODES[settings.map] ? settings.map : 'small';
  mm.classList.toggle('hidden', m === 'off');
  document.body.classList.toggle('maplarge', m === 'large');
  $('mapbtn').classList.toggle('hidden', m !== 'off');
  if (m !== 'off' && mm.width !== MAP_MODES[m][0]) { mm.width = mm.height = MAP_MODES[m][0]; mm.style.width = mm.style.height = MAP_MODES[m][0] + 'px'; }
}
// 地図を 小 → 大 → 非表示 の順で切り替える（to を渡すと、その表示にする）
export function cycleMap(to) {
  const order = ['small', 'large', 'off'];
  settings.map = to || order[(order.indexOf(settings.map) + 1) % order.length];
  // 左のアイコンは地図の釦と同じ盤面の絵
  applyMap(); saveSettings(); toast(MAP_MODES[settings.map][1], $('mapbtn').querySelector('svg').outerHTML.replace(/width="28" height="28"/, 'width="18" height="18"'));
}
mm.addEventListener('click', () => cycleMap());
$('mapbtn').addEventListener('click', () => cycleMap('small'));
applyMap();
let hudTick = 0, lastCompass = '';
const cmpMemo = [NaN, NaN, NaN, NaN, NaN, NaN]; // コンパスを前に計算したときの、サイコロの向き・上の目・カメラの向き
// 地図の盤面は回さない絵として別のキャンバスに描いておき、変わった区画（MT×MT マス）だけを描き直す。
// 区画を描き直すときは、そこへはみ出して描かれうる周りのマスも、全体を描くときと同じ順に描く
// （区画の外へは描かない）ので、毎回全部を描き直すのと同じ絵になる
const mmLayer = document.createElement('canvas'), mlg = mmLayer.getContext('2d');
const MT = 8;
let mmCodes = new Float64Array(0), mmTiles = new Uint8Array(0), mmSize = '', mmMaxL = 1, mmComposite = '';
// 地図の地面：盤面と同じ2色の市松模様（x0..x1, z0..z1 のマス）
const GROUND = ['#7cc07a', '#6fb46e'];
// 地図の地面（市松）を、区画の範囲だけ描く
function drawMapGround(x0, z0, x1, z1, pad, cs) {
  for (let z = z0; z <= z1; z++) for (let x = x0; x <= x1; x++) {
    mlg.fillStyle = GROUND[(x + z) & 1];
    mlg.fillRect(pad + x * cs, pad + z * cs, cs + 0.5, cs + 0.5); // 隣のマスと少し重ねて、すき間の線が出ないように
  }
}
// サイコロの目の位置（3×3 のどこか）
const MAP_PIPS = { 1: [4], 2: [2, 6], 3: [2, 4, 6], 4: [0, 2, 6, 8], 5: [0, 2, 4, 6, 8], 6: [0, 2, 3, 5, 6, 8] };
// x0..x1, z0..z1 のマスを、全体を描くときと同じ順に描く。マスが大きければ白いサイコロに上の目を、小さければ目の色の四角
function drawMapCells(x0, z0, x1, z1, pad, cs) {
  const pips = cs >= 5;
  for (let z = z0; z <= z1; z++) for (let x = x0; x <= x1; x++) {
    const col = grid[z * N + x], d = col[col.length - 1];
    if (!d) continue;
    mlg.globalAlpha = d.state === 'sinking' ? 0.35 + d.h * 0.4 : d.state === 'rising' ? 0.45 : 1;
    const x0p = pad + x * cs, z0p = pad + z * cs;
    if (pips) {
      mlg.fillStyle = '#fbf7ee';
      mlg.fillRect(x0p + 0.5, z0p + 0.5, cs - 1, cs - 1);
      mlg.fillStyle = PIP_COLORS[d.top];
      const r = d.top === 1 ? cs * 0.17 : Math.max(0.6, cs * 0.1), g = (cs - 1) / 4;
      for (const k of MAP_PIPS[d.top]) {
        mlg.beginPath(); mlg.arc(x0p + 0.5 + g * (1 + (k % 3)), z0p + 0.5 + g * (1 + ((k / 3) | 0)), r, 0, Math.PI * 2); mlg.fill();
      }
    } else {
      mlg.fillStyle = PIP_COLORS[d.top];
      mlg.fillRect(x0p + 0.5, z0p + 0.5, cs - 1, cs - 1);
    }
    if (col.length > 1) { // 積んである所は濃い枠（段数ぶん太く）
      mlg.strokeStyle = pips ? '#56607e' : '#fff'; mlg.lineWidth = col.length - 0.5;
      mlg.strokeRect(x0p + 1, z0p + 1, cs - 2, cs - 2);
    }
  }
  mlg.globalAlpha = 1;
}
// マスの見た目が変わった区画に印を付ける。最も高い段数と、変わった区画の数を返す
function scanMapCells(nt) {
  let maxL = 1, dirty = 0;
  const codes = mmCodes, tiles = mmTiles;
  for (let z = 0, i = 0; z < N; z++) {
    const trow = ((z / MT) | 0) * nt;
    for (let x = 0; x < N; x++, i++) {
      const col = grid[i], len = col.length;
      let c = 0;
      if (len) {
        const d = col[len - 1], st = d.state;
        c = (len * 8 + d.top) * 8192 + (st === 'sinking' ? 1 + d.h * 4096 : st === 'rising' ? 0 : 4098) + 1; // マスの見た目を1つの数に（段数・一番上の目・様子・沈み具合）
        if (len > maxL) maxL = len;
      }
      if (c !== codes[i]) { codes[i] = c; const t = trow + ((x / MT) | 0); if (!tiles[t]) { tiles[t] = 1; dirty++; } }
    }
  }
  return { maxL, dirty };
}
// 地図の盤面を描く：変わった区画だけ描き直し、サイコロを目の色で塗る（毎回全部は描かない）
function drawMapBoard(W, pad, cs) {
  const size = `${W},${N}`;
  const nt = Math.ceil(N / MT);
  let all = size !== mmSize;
  if (all) {
    mmSize = size; mmLayer.width = mmLayer.height = W;
    mmCodes = new Float64Array(N * N).fill(-1); mmTiles = new Uint8Array(nt * nt);
  }
  const { maxL, dirty } = scanMapCells(nt);
  // 白い枠が自分のマスの外へはみ出す幅（前より細くなった分も消すため、前の太さとの大きい方）。
  // 枠は線の太さ (段数 - 0.5) で、マスの端から min(1, cs - 1) 内側の四角をなぞるので、外へは 太さ/2 - min(1, cs - 1) まで。
  // ぼかし（アンチエイリアス）で1画素広がる分を足す
  const L = Math.max(maxL, mmMaxL);
  const spill = (L > 1 ? Math.max(0, (L - 0.5) / 2 - Math.min(1, cs - 1)) : 0) + 2;
  mmMaxL = maxL;
  if (all || dirty * 2 > nt * nt) {
    mlg.clearRect(0, 0, W, W);
    drawMapGround(0, 0, N - 1, N - 1, pad, cs);
    drawMapCells(0, 0, N - 1, N - 1, pad, cs);
    mmTiles.fill(0);
    return true;
  }
  if (!dirty) return false;
  // 区画へはみ出して描かれうる周りのマスの数（区画の端から k マス目のマスは、(k - 1)·cs < 2·spill なら届きうる）
  const r = Math.ceil(spill * 2 / cs) + 1;
  for (let tz = 0; tz < nt; tz++) for (let tx = 0; tx < nt; tx++) {
    const t = tz * nt + tx;
    if (!mmTiles[t]) continue;
    mmTiles[t] = 0;
    const x0 = tx * MT, z0 = tz * MT, x1 = Math.min(N, x0 + MT) - 1, z1 = Math.min(N, z0 + MT) - 1;
    // 区画のマスとその枠のはみ出しを覆う、画素の境目にそろえた範囲
    const px0 = Math.floor(pad + x0 * cs - spill), pz0 = Math.floor(pad + z0 * cs - spill);
    const px1 = Math.ceil(pad + (x1 + 1) * cs + spill), pz1 = Math.ceil(pad + (z1 + 1) * cs + spill);
    mlg.save();
    mlg.beginPath(); mlg.rect(px0, pz0, px1 - px0, pz1 - pz0); mlg.clip();
    mlg.clearRect(px0, pz0, px1 - px0, pz1 - pz0);
    drawMapGround(Math.max(0, x0 - r), Math.max(0, z0 - r), Math.min(N - 1, x1 + r), Math.min(N - 1, z1 + r), pad, cs);
    drawMapCells(Math.max(0, x0 - r), Math.max(0, z0 - r), Math.min(N - 1, x1 + r), Math.min(N - 1, z1 + r), pad, cs);
    mlg.restore();
  }
  return true;
}
const PIP_LAYOUT = { 1: [4], 2: [2, 6], 3: [2, 4, 6], 4: [0, 2, 6, 8], 5: [0, 2, 4, 6, 8], 6: [0, 2, 3, 5, 6, 8] };
// サイコロの目の絵（9マスの点）を作る
function setPips(el, v) {
  el.innerHTML = Array.from({ length: 9 }, (_, i) => `<i${PIP_LAYOUT[v]?.includes(i) ? ` style="background:${PIP_COLORS[v]}"` : ''}></i>`).join('');
  el.classList.toggle('one', v === 1);
}
// 1時間を超えたら 1:02:03 のように時間も出す
export const fmtTime = (s) => { const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), ss = String(Math.floor(s % 60)).padStart(2, '0'); return h > 0 ? `${h}:${String(m).padStart(2, '0')}:${ss}` : `${m}:${ss}`; };

// 変わったときだけDOMを書き換える（レイアウトの再計算を減らす）
const hudCache = {};
// 文字が変わった時だけ書き換える
function setText(id, v) { if (hudCache[id] !== v) { hudCache[id] = v; $(id).textContent = v; } }
// HTML が変わった時だけ書き換える
function setHTML(id, v) { if (hudCache['h' + id] !== v) { hudCache['h' + id] = v; $(id).innerHTML = v; } }
// スコア表：表の中身を決める値（レベル・追っている相手・あなた・みんなの点数・名前・CPU の名前・色）が前と同じなら、
// 同じ表になるので作り直さない（並べ替えや文字列づくり、点数の桁区切りを毎回しない）
let boardKey = '';
const numFmt = new Intl.NumberFormat(); // 点数の桁区切り（toLocaleString() と同じ結果。毎回作らずに使い回す）
// 点数の表の生き物の顔（描けないときは色の丸だけ）
// 顔のアイコン。体の平たい生き物（モチ）は顔が低いので、丸の中で上へずらして顔を見せる（sp-低い）
// 地図に描く顔のアイコン（読み込み終わるまでは null。読み込めたら地図を描き直す）
const mapIcons = new Map();
// 地図に描く生き物の顔の絵（読み込み中は null）
function mapIcon(c) {
  if (!(c.species >= 0)) return null;
  const key = c.species + ',' + Math.max(0, c.color);
  let e = mapIcons.get(key);
  if (!e) {
    const url = speciesIcon(c.species, Math.max(0, c.color));
    e = { img: new Image(), ok: false };
    mapIcons.set(key, e);
    if (url) { e.img.onload = () => { e.ok = true; mmComposite = ''; }; e.img.src = url; }
  }
  return e.ok ? e.img : null;
}
export const avatar = (c) => { const u = c.species >= 0 ? speciesIcon(c.species, Math.max(0, c.color)) : ''; return u ? `<img src="${u}" alt=""${SPECIES[c.species]?.id === 'mochi' ? ' class="low"' : ''}/>` : ''; };
// スコア表を更新する：中身を決める値が前と同じなら作り直さない（key で比べる）
function updateBoard() {
  let key = `${G.level}|${G.followIdx}|${creatures.length}`;
  for (const c of creatures) key += `|${c.score},${c === G.human ? 1 : 0},${c.slotColor},${c.name},${c.isAI ? 1 : 0},${c.aiName || ''},${c.species},${c.color}`;
  if (key === boardKey) return;
  boardKey = key;
  const sorted = [...creatures].sort((a, b) => b.score - a.score);
  // （表の HTML の空白も前と同じにするため、字下げは前のまま）
  const row = (c, i) => `
      <div class="row${c === G.human ? ' me' : ''}${creatures[G.followIdx] === c ? ' follow' : ''}">
        <span class="rk">${i + 1}</span><span class="av" style="--c:${c.slotColor}">${avatar(c)}</span>
        <span class="nm">${c.name}</span><small class="ai">${c.isAI && c.aiName ? c.aiName : ''}</small><span class="sc">${numFmt.format(c.score)}</span>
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
  setHTML('board', rows);
  $('board').classList.toggle('many', creatures.length > 8);
  // 名前が切れないよう窓の幅は中身に合わせる。上の真ん中の表示がぶつからないよう幅を知らせる
  document.documentElement.style.setProperty('--bw', `${$('board').offsetWidth}px`);
}
// 足元のサイコロの目（上と 4 方向）を表示する羅針盤
function updateCompass() {
  const ids = ['cf-up', 'cf-right', 'cf-down', 'cf-left'];
  const comp = $('compass');
  const fc = G.human || creatures[G.followIdx];
  const here = fc && at(fc.x, fc.z);
  if (here && here.state === 'normal') {
    // 転がっている最中は前の表示をそのまま残す（暗転させない）
    // 目は「サイコロの向き・上の目・カメラの向き（4方向のどれか）」だけで決まるので、どれも前と同じなら何もしない
    const q = here.q, s0 = screenToWorldDir(0);
    if (!here.anim && (lastCompass === 'off' || q.x !== cmpMemo[0] || q.y !== cmpMemo[1] || q.z !== cmpMemo[2] || q.w !== cmpMemo[3] || here.top !== cmpMemo[4] || s0 !== cmpMemo[5])) {
      cmpMemo[0] = q.x; cmpMemo[1] = q.y; cmpMemo[2] = q.z; cmpMemo[3] = q.w; cmpMemo[4] = here.top; cmpMemo[5] = s0;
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
}

// 地図に生き物の顔のアイコンを描く
function drawMapCreatures(W, pad, cs) {
  // 生き物：顔のアイコン（輪は 1P〜 の色、あなたは外に白い輪）。地図が回っても顔はまっすぐ
  const co = Math.cos(cam.yaw), si = Math.sin(cam.yaw), R = Math.min(14, Math.max(7, cs * 0.9));
  for (const c of creatures) {
    const dx = pad + (c.x + 0.5) * cs - W / 2, dz = pad + (c.z + 0.5) * cs - W / 2;
    const px = W / 2 + dx * co - dz * si, py = W / 2 + dx * si + dz * co;
    const img = mapIcon(c);
    mmg.save();
    mmg.beginPath(); mmg.arc(px, py, R, 0, Math.PI * 2);
    mmg.fillStyle = img ? '#f1f5fb' : c.slotColor; mmg.fill();
    if (img) {
      mmg.clip();
      const D = R * 2, low = SPECIES[c.species]?.id === 'mochi'; // モチは顔が低いので上へずらす（表のアイコンと同じ）
      mmg.drawImage(img, px - D * 0.625, py - D * (low ? 0.75 : 0.54), D * 1.25, D * 1.25);
    }
    mmg.restore();
    mmg.lineWidth = 2; mmg.strokeStyle = c.slotColor;
    mmg.beginPath(); mmg.arc(px, py, R, 0, Math.PI * 2); mmg.stroke();
    if (c === G.human) { mmg.lineWidth = 1.5; mmg.strokeStyle = '#fff'; mmg.beginPath(); mmg.arc(px, py, R + 1.75, 0, Math.PI * 2); mmg.stroke(); }
  }
}

// 毎フレームの表示更新：時計・埋まり具合・コンパス・地図。重い所は数フレームに1回にする
export function updateHUD() {
  if (G.state === 'title' || !creatures.length) return;
  if ((hudTick & 3) === 0) updateBoard();
  setText('timer', settings.time > 0 ? fmtTime(Math.max(0, settings.time - G.elapsed)) : fmtTime(G.elapsed));
  const fw = `${Math.min(100, (G.fill / endFill()) * 100).toFixed(1)}%`;
  if (hudCache.fw !== fw) { hudCache.fw = fw; $('fill').style.width = fw; }
  // 埋まり具合はサイコロの数で（同じマスに積んだサイコロは1つと数える。沈んでいるものは数えない）
  setText('fillpct', `${Math.round(G.fill * 100)}%`);
  setText('endtxt', `${Math.round(endFill() * 100)}%`);
  setText('lvtag', `LEVEL ${G.level}`);

  updateCompass();

  if ((hudTick++ & 3) !== 0) return;
  const W = mm.width, pad = 6, cs = (W - pad * 2) / N;
  const boardChanged = drawMapBoard(W, pad, cs);
  // 盤面の絵・向き・生き物の位置と色が前と同じなら、地図は描き直さない（同じ絵になる）
  let ck = `${W},${cam.yaw}`;
  for (const c of creatures) ck += `|${c.x},${c.z},${c.slotColor},${c === G.human ? 1 : 0},${c.species},${c.color}`;
  if (!boardChanged && ck === mmComposite) return;
  mmComposite = ck;
  mmg.clearRect(0, 0, W, W);
  mmg.save();
  mmg.translate(W / 2, W / 2); mmg.rotate(cam.yaw); mmg.translate(-W / 2, -W / 2);
  mmg.drawImage(mmLayer, 0, 0);
  mmg.restore();
  drawMapCreatures(W, pad, cs);
}

const DIE1_SVG = '<svg viewBox="0 0 24 24" aria-label="サイコロの1の目"><rect x="1.5" y="1.5" width="21" height="21" rx="5" fill="#fffaf0" stroke="#c9b9a0" stroke-width="1.5"/><circle cx="12" cy="12" r="4" fill="#e23b3b"/></svg>';
// 3D の位置 pos に、上へ浮かぶ得点の文字を出す（学習中は出さない）
export function popup(pos, text, cls = '', color, name = '') {
  if (G.training) return;
  const p = pos.clone().project(camera);
  if (p.z > 1 || Math.abs(p.x) > 1.1 || Math.abs(p.y) > 1.1) return;
  const el = document.createElement('div');
  el.className = `popup ${cls}`;
  // 「⚀」はサイコロの1の目のアイコンにする（さいころ1の目 Bonus）
  const parts = String(text).split('⚀');
  parts.forEach((t, i) => {
    if (i) { const ic = document.createElement('span'); ic.className = 'die1'; ic.innerHTML = DIE1_SVG; el.append(ic); }
    if (t) el.append(t);
  });
  // 名前の行（連鎖の表示）：CPU は名前だけを 1P〜 の色に
  if (name) { const n = document.createElement('span'); n.className = 'nm'; n.textContent = name; el.prepend(n); }
  if (color) el.style.setProperty('--c', color);
  el.style.left = `${(p.x * 0.5 + 0.5) * window.innerWidth}px`;
  el.style.top = `${(-p.y * 0.5 + 0.5) * window.innerHeight}px`;
  $('popups').appendChild(el);
  setTimeout(() => el.remove(), cls.includes('calm') ? 700 : cls.includes('chain') ? 1000 : 1500);
}
// 画面の中央に大きな文字（3・2・1・GO!・連鎖）を出す。power が大きいほど大きく熱く
export function bigText(text, power = 1, sub = '', scale = 1, calm = false) {
  if (G.training) return;
  const el = $('bigtext');
  el.textContent = text;
  if (sub) { const sm = document.createElement('small'); sm.textContent = sub; el.appendChild(sm); }
  el.classList.toggle('hot', power >= 4);
  el.classList.toggle('calm', calm); // 控えめ：短く、はねずに出て消える
  el.style.fontSize = `${Math.round(Math.min(110, 56 + power * 8) * scale)}px`;
  el.classList.remove('show'); void el.offsetWidth; el.classList.add('show');
}
// 画面全体を一瞬、color で光らせる
export function flash(color) {
  if (G.training) return;
  const el = $('flash');
  el.style.background = color;
  el.classList.remove('on'); void el.offsetWidth; el.classList.add('on');
}
let toastTimer = null;
// 画面の下にお知らせを3秒出す（曲名・地図の切り替えなど）
export function toast(text, icon = '') {
  const el = $('songtoast');
  el.textContent = text;
  if (icon) { const i = document.createElement('span'); i.className = 'ticon'; i.innerHTML = icon; el.prepend(i); } // 文の左のアイコン（決まった SVG だけ）
  el.classList.add('show');
  clearTimeout(toastTimer); toastTimer = setTimeout(() => el.classList.remove('show'), 3000);
}
