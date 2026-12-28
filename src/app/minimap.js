// 右上の地図：盤面と生き物の顔を描く。大きさの切り替え（小・大・非表示）もここ
import { MAP_BADGE, MAP_BOARD, MAP_INK, MAP_MODES } from '../data/display.js';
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
// 生き物の丸い札（顔と、色の輪。あなたは外に白い輪）を、別の小さなキャンバスに1度だけ描いて使い回す（毎回丸く切り抜くと重いため）
const badges = new Map();
// 生き物 c の、半径 R の札
function badgeOf(c, R) {
  const { fine, ring, you, face } = MAP_BADGE, img = mapIcon(c), me = c === G.human;
  const key = `${c.species},${c.color},${c.slotColor},${me ? 1 : 0},${img ? 1 : 0},${R}`;
  let b = badges.get(key);
  if (b) return b;
  // half：札の中心から端まで。地図が回って画素の間に来てもぼけにくいよう、fine 倍の細かさで描く
  const half = Math.ceil(R + you.out + you.width), el = document.createElement('canvas'), g = el.getContext('2d');
  el.width = el.height = half * 2 * fine;
  g.scale(fine, fine); g.translate(half, half);
  const circle = (r) => { g.beginPath(); g.arc(0, 0, r, 0, Math.PI * 2); };
  g.save();
  circle(R); g.fillStyle = img ? MAP_INK.face : c.slotColor; g.fill();
  if (img) {
    g.clip();
    const D = R * 2 * face.size, up = R * 2 * (SPECIES[c.species]?.id === 'mochi' ? face.low : face.up); // モチは顔が低いので上へずらす（表のアイコンと同じ）
    g.drawImage(img, -D / 2, -up, D, D);
  }
  g.restore();
  g.lineWidth = ring; g.strokeStyle = c.slotColor; circle(R); g.stroke();
  if (me) { g.lineWidth = you.width; g.strokeStyle = MAP_INK.you; circle(R + you.out); g.stroke(); }
  if (badges.size > MAP_BADGE.keep) badges.clear(); // 広さや色を何度も変えて増えすぎたら、作り直す
  badges.set(key, b = { el, half });
  return b;
}
// 地図に生き物の札を置く。地図が回っても顔はまっすぐ
function drawMapCreatures(W, pad, cs) {
  const { min, max, cell } = MAP_BADGE.radius, co = Math.cos(cam.yaw), si = Math.sin(cam.yaw), R = Math.min(max, Math.max(min, cs * cell));
  for (const c of creatures) {
    const dx = pad + (c.x + 0.5) * cs - W / 2, dz = pad + (c.z + 0.5) * cs - W / 2, { el, half } = badgeOf(c, R);
    mmg.drawImage(el, W / 2 + dx * co - dz * si - half, W / 2 + dx * si + dz * co - half, half * 2, half * 2);
  }
}
// 地図を描き直す（盤面の絵・向き・生き物が前と同じなら何もしない）
export function updateMinimap() {
  const W = mm.width, { pad } = MAP_BOARD, cs = (W - pad * 2) / N;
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
