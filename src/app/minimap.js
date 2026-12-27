// 右上の地図：盤面と生き物の顔を描く。大きさの切り替え（小・大・非表示）もここ
import { DIE_FACE, GROUND, MAP_INK, MAP_MODES, PIP_CELLS } from '../data/display.js';
import { PIP_COLORS } from '../game/constants.js';
import { settings } from '../game/settings.js';
import { N, creatures, grid } from '../game/board.js';
import { G } from './state.js';
import { $, cam, saveSettings } from './core.js';
import { iconImg, speciesIcon } from './icons.js';
import { SPECIES } from '../creatures.js';
import { toast } from './messages.js';

const mm = $('minimap'), mmg = mm.getContext('2d'); // 地図の画面
// 地図の大きさ・表示を settings.map に合わせる
function applyMap() {
  const m = MAP_MODES[settings.map] ? settings.map : 'small';
  mm.classList.toggle('hidden', m === 'off');
  document.body.classList.toggle('maplarge', m === 'large');
  $('mapbtn').classList.toggle('hidden', m !== 'off');
  if (m !== 'off' && mm.width !== MAP_MODES[m][0]) { mm.width = mm.height = MAP_MODES[m][0]; mm.style.width = mm.style.height = MAP_MODES[m][0] + 'px'; }
}
// 地図を 小 → 大 → 非表示 の順で切り替える（L キー・地図をクリック・非表示のときは地図ボタン。to を渡すと、その表示にする）
export function cycleMap(to) {
  // 小 → 大 → なし の順に切り替える
  const order = ['small', 'large', 'off'];
  settings.map = to || order[(order.indexOf(settings.map) + 1) % order.length];
  // 左のアイコンは地図の釦と同じ盤面の絵
  applyMap(); saveSettings(); toast(MAP_MODES[settings.map][1], iconImg('map', 18));
}
mm.addEventListener('click', () => cycleMap());
$('mapbtn').addEventListener('click', () => cycleMap('small'));
applyMap();
// 地図の盤面は回さない絵として別のキャンバスに描いておき、変わった区画（MT×MT マス）だけを描き直す。
// 区画を描き直すときは、そこへはみ出して描かれうる周りのマスも、全体を描くときと同じ順に描く
// （区画の外へは描かない）ので、毎回全部を描き直すのと同じ絵になる
const mmLayer = document.createElement('canvas'), mlg = mmLayer.getContext('2d');
const MT = 8; // 地図を 8×8 マスのタイルに分け、変わったタイルだけ塗り直す
let mmCodes = new Float64Array(0), mmTiles = new Uint8Array(0), mmSize = '', mmMaxL = 1, mmComposite = ''; // 前に描いたときのマスの中身・塗り直すタイル・大きさ・いちばん高い積み・重ねた物
// 地図の地面（盤面と同じ2色の市松模様）を、x0..x1, z0..z1 のマスだけ描く
function drawMapGround(x0, z0, x1, z1, pad, cs) {
  for (let z = z0; z <= z1; z++) for (let x = x0; x <= x1; x++) {
    mlg.fillStyle = GROUND[(x + z) & 1];
    mlg.fillRect(pad + x * cs, pad + z * cs, cs + 0.5, cs + 0.5); // 隣のマスと少し重ねて、すき間の線が出ないように
  }
}
// x0..x1, z0..z1 のマスを、全体を描くときと同じ順に描く。マスが大きければ白いサイコロに上の目を、小さければ目の色の四角
function drawMapCells(x0, z0, x1, z1, pad, cs) {
  // マスが小さいときは目を描かず、目の色で塗る
  const pips = cs >= 5;
  for (let z = z0; z <= z1; z++) for (let x = x0; x <= x1; x++) {
    const col = grid[z * N + x], d = col[col.length - 1];
    if (!d) continue;
    // 沈む途中・出てくる途中は薄く
    mlg.globalAlpha = d.state === 'sinking' ? 0.35 + d.h * 0.4 : d.state === 'rising' ? 0.45 : 1;
    const x0p = pad + x * cs, z0p = pad + z * cs;
    if (pips) {
      mlg.fillStyle = DIE_FACE.ivory;
      mlg.fillRect(x0p + 0.5, z0p + 0.5, cs - 1, cs - 1);
      mlg.fillStyle = PIP_COLORS[d.top];
      // 3×3 の升目 k（0〜8）のうち、目が入る所に点を打つ
      const r = d.top === 1 ? cs * 0.17 : Math.max(0.6, cs * 0.1), g = (cs - 1) / 4;
      for (const k of PIP_CELLS[d.top]) {
        mlg.beginPath(); mlg.arc(x0p + 0.5 + g * (1 + (k % 3)), z0p + 0.5 + g * (1 + ((k / 3) | 0)), r, 0, Math.PI * 2); mlg.fill();
      }
    } else {
      mlg.fillStyle = PIP_COLORS[d.top];
      mlg.fillRect(x0p + 0.5, z0p + 0.5, cs - 1, cs - 1);
    }
    if (col.length > 1) { // 積んである所は濃い枠（段数ぶん太く）
      mlg.strokeStyle = pips ? MAP_INK.stack : MAP_INK.stackSmall; mlg.lineWidth = col.length - 0.5;
      mlg.strokeRect(x0p + 1, z0p + 1, cs - 2, cs - 2);
    }
  }
  mlg.globalAlpha = 1;
}
// マスの見た目が変わった区画に印を付ける。最も高い段数と、変わった区画の数を返す
function scanMapCells(nt) {
  // 前と中身が変わったマスを探し、そのタイルに印を付ける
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
  // 大きさが変わったときは全部塗り直す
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
  // 積んだサイコロは上へはみ出して描くので、となりのタイルまで広げて塗る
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
// 地図に描く顔のアイコン（読み込み終わるまでは null。読み込めたら地図を描き直す）
const mapIcons = new Map();
// 地図に描く生き物の顔の絵（読み込み中は null）
function mapIcon(c) {
  if (!(c.species >= 0)) return null;
  // 顔の絵は、読み込めたら覚えて使い回す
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
    mmg.fillStyle = img ? MAP_INK.face : c.slotColor; mmg.fill();
    if (img) {
      mmg.clip();
      const D = R * 2, low = SPECIES[c.species]?.id === 'mochi'; // モチは顔が低いので上へずらす（表のアイコンと同じ）
      mmg.drawImage(img, px - D * 0.625, py - D * (low ? 0.75 : 0.54), D * 1.25, D * 1.25);
    }
    mmg.restore();
    mmg.lineWidth = 2; mmg.strokeStyle = c.slotColor;
    mmg.beginPath(); mmg.arc(px, py, R, 0, Math.PI * 2); mmg.stroke();
    if (c === G.human) { mmg.lineWidth = 1.5; mmg.strokeStyle = MAP_INK.you; mmg.beginPath(); mmg.arc(px, py, R + 1.75, 0, Math.PI * 2); mmg.stroke(); }
  }
}
// 地図を描き直す（盤面の絵・向き・生き物が前と同じなら何もしない）
export function updateMinimap() {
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
