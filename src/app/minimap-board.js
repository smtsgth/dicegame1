// 地図の盤面の絵：地面とサイコロ。変わった所だけを描き直す。向きを合わせて画面に出すのは minimap.js
import { DIE_FACE, GROUND, MAP_BOARD, MAP_INK, PIP_CELLS } from '../data/display.js';
import { PIP_COLORS } from '../game/constants.js';
import { N, grid } from '../game/board.js';

// 地図の盤面は回さない絵として別のキャンバスに描いておき、変わった区画（MT×MT マス）だけを描き直す。
// 区画を描き直すときは、そこへはみ出して描かれうる周りのマスも、全体を描くときと同じ順に描く
// （区画の外へは描かない）ので、毎回全部を描き直すのと同じ絵になる
export const mmLayer = document.createElement('canvas'), mlg = mmLayer.getContext('2d');
const { tile: MT, sinkSteps, pipFrom, pip, one, sinking, rising } = MAP_BOARD;
let mmCodes = new Float64Array(0), mmTiles = new Uint8Array(0), mmSize = '', mmMaxL = 1; // 前に描いたときのマスの中身・塗り直すタイル・大きさ・いちばん高い積み
// 沈み中のサイコロの残りの高さを sinkSteps 段階にした数。段階が変わった時だけ塗り直せばよい（なめらかに薄くすると、沈んでいる間ずっと塗り直すことになる）
const sunkStep = (d) => Math.round(d.h * sinkSteps);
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
  const pips = cs >= pipFrom;
  for (let z = z0; z <= z1; z++) for (let x = x0; x <= x1; x++) {
    const col = grid[z * N + x], d = col[col.length - 1];
    if (!d) continue;
    // 沈む途中・出てくる途中は薄く
    mlg.globalAlpha = d.state === 'sinking' ? sinking[0] + sunkStep(d) / sinkSteps * sinking[1] : d.state === 'rising' ? rising : 1;
    const x0p = pad + x * cs, z0p = pad + z * cs;
    if (pips) {
      mlg.fillStyle = DIE_FACE.ivory;
      mlg.fillRect(x0p + 0.5, z0p + 0.5, cs - 1, cs - 1);
      mlg.fillStyle = PIP_COLORS[d.top];
      // 3×3 の升目 k（0〜8）のうち、目が入る所に点を打つ
      const r = d.top === 1 ? cs * one : Math.max(pip[1], cs * pip[0]), g = (cs - 1) / 4;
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
        c = (len * 8 + d.top) * 8192 + (st === 'sinking' ? 1 + sunkStep(d) : st === 'rising' ? 0 : 4098) + 1; // マスの見た目を1つの数に（段数・一番上の目・様子・沈み具合）
        if (len > maxL) maxL = len;
      }
      if (c !== codes[i]) { codes[i] = c; const t = trow + ((x / MT) | 0); if (!tiles[t]) { tiles[t] = 1; dirty++; } }
    }
  }
  return { maxL, dirty };
}
// 積みの白い枠が、自分のマスの外へはみ出す幅。L：いちばん高い段数（前より細くなった分も消すため、前の段数との大きい方）
// 枠は線の太さ (段数 - 0.5) で、マスの端から min(1, cs - 1) 内側の四角をなぞるので、外へは 太さ/2 - min(1, cs - 1) まで。
// ぼかし（アンチエイリアス）で1画素広がる分を足す
const spillOf = (L, cs) => (L > 1 ? Math.max(0, (L - 0.5) / 2 - Math.min(1, cs - 1)) : 0) + 2;
// 全部を塗り直す
function redrawAll(W, pad, cs) {
  mlg.clearRect(0, 0, W, W);
  drawMapGround(0, 0, N - 1, N - 1, pad, cs);
  drawMapCells(0, 0, N - 1, N - 1, pad, cs);
  mmTiles.fill(0);
}
// 横 tx・縦 tz 番目の区画だけを塗り直す。spill：枠のはみ出す幅
function redrawTile(tx, tz, pad, cs, spill) {
  // 区画へはみ出して描かれうる周りのマスの数（区画の端から k マス目のマスは、(k - 1)·cs < 2·spill なら届きうる）
  const r = Math.ceil(spill * 2 / cs) + 1;
  const x0 = tx * MT, z0 = tz * MT, x1 = Math.min(N, x0 + MT) - 1, z1 = Math.min(N, z0 + MT) - 1;
  // 区画のマスとその枠のはみ出しを覆う、画素の境目にそろえた範囲
  const px0 = Math.floor(pad + x0 * cs - spill), pz0 = Math.floor(pad + z0 * cs - spill);
  const w = Math.ceil(pad + (x1 + 1) * cs + spill) - px0, h = Math.ceil(pad + (z1 + 1) * cs + spill) - pz0;
  const cells = [Math.max(0, x0 - r), Math.max(0, z0 - r), Math.min(N - 1, x1 + r), Math.min(N - 1, z1 + r)];
  mlg.save();
  mlg.beginPath(); mlg.rect(px0, pz0, w, h); mlg.clip();
  mlg.clearRect(px0, pz0, w, h);
  drawMapGround(...cells, pad, cs);
  drawMapCells(...cells, pad, cs);
  mlg.restore();
}
// 地図の盤面を描く。描き直したら true（何も変わっていなければ false）。W 絵の一辺・pad 余白・cs 1マス（どれも画素）
export function drawMapBoard(W, pad, cs) {
  const size = `${W},${N}`, nt = Math.ceil(N / MT), all = size !== mmSize; // all：大きさが変わったときは全部塗り直す
  if (all) {
    mmSize = size; mmLayer.width = mmLayer.height = W;
    mmCodes = new Float64Array(N * N).fill(-1); mmTiles = new Uint8Array(nt * nt);
  }
  const { maxL, dirty } = scanMapCells(nt), spill = spillOf(Math.max(maxL, mmMaxL), cs);
  mmMaxL = maxL;
  if (all || dirty * 2 > nt * nt) { redrawAll(W, pad, cs); return true; } // 半分より多く変わったら、まとめて塗る方が速い
  if (!dirty) return false;
  for (let t = 0; t < nt * nt; t++) {
    if (!mmTiles[t]) continue;
    mmTiles[t] = 0;
    redrawTile(t % nt, Math.floor(t / nt), pad, cs, spill);
  }
  return true;
}
