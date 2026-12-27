// 右上の地図：盤面と生き物の顔を描く。大きさの切り替え（小・大・非表示）もここ
import { MAP_INK, MAP_MODES } from '../data/display.js';
import { settings } from '../game/settings.js';
import { N, creatures } from '../game/board.js';
import { G } from './state.js';
import { $, cam, saveSettings } from './core.js';
import { iconImg, speciesIcon } from './icons.js';
import { drawMapBoard, mmLayer } from './minimap-board.js';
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
let mmComposite = ''; // 前に重ねた物（向きと生き物の位置）を表す文字。同じなら描き直さない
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
