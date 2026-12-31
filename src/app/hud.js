// 画面の表示：点数表・時計・埋まり具合（地図は minimap.js、羅針盤は compass.js、文字の演出は messages.js）
import { endFill, settings } from '../game/settings.js';
import { creatures } from '../game/board.js';
import { G } from './state.js';
import { $ } from './core.js';
import { speciesIcon } from './icons.js';
import { SPECIES } from '../creatures.js';
import { updateCompass } from './compass.js';
import { updateMinimap } from './minimap.js';

let hudTick = 0; // コマの数（重い表示は間を空けて直す）
// 1時間を超えたら 1:02:03 のように時間も出す
const two = (n) => String(n).padStart(2, '0');
// 秒 s →「分:秒」（1時間からは「時:分:秒」）
export function fmtTime(s) {
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), ss = two(Math.floor(s % 60));
  return h > 0 ? `${h}:${two(m)}:${ss}` : `${m}:${ss}`;
}

// 変わったときだけDOMを書き換える（レイアウトの再計算を減らす）
const hudCache = {};
// 文字が変わった時だけ書き換える
function setText(id, v) { if (hudCache[id] !== v) { hudCache[id] = v; $(id).textContent = v; } }

const numFmt = new Intl.NumberFormat(); // 点数の桁区切り（toLocaleString() と同じ結果。毎回作らずに使い回す）
// 生き物の顔の絵（絵が無ければ空）。もちは背が低いので、絵を下げる
export function avatar(c) {
  const url = c.species >= 0 ? speciesIcon(c.species, Math.max(0, c.color)) : '';
  return url ? `<img src="${url}" alt=""${SPECIES[c.species]?.id === 'mochi' ? ' class="low"' : ''}/>` : '';
}
// 表に出す1人ぶんの行の HTML。i：何位か（0 から）
const rowHTML = (c, i) => `
      <div class="row${c === G.human ? ' me' : ''}${creatures[G.followIdx] === c ? ' follow' : ''}">
        <span class="rk">${i + 1}</span><span class="av" style="--c:${c.slotColor}">${avatar(c)}</span>
        <span class="nm">${c.name}</span><small class="ai">${c.isAI && c.aiName ? c.aiName : ''}</small><span class="sc">${numFmt.format(c.score)}</span>
      </div>`;
// 並べた全員 sorted の表の HTML。FULL 人を超える時は上位 TOP 人と、あなた・追っている相手だけを出す（画面からはみ出さないように）
const FULL = 16, TOP = 15, MANY = 8; // MANY：これより多ければ、行を小さくする
// 得点表の枠の HTML を、人数分作る（中の数字は updateBoard が入れる）
function boardHTML(sorted) {
  if (sorted.length <= FULL) return sorted.map(rowHTML).join('');
  const extra = sorted.map((c, i) => [c, i]).filter(([c, i]) => i >= TOP && (c === G.human || creatures[G.followIdx] === c));
  return sorted.slice(0, TOP).map(rowHTML).join('')
    + (extra.length ? '<div class="more">⋯</div>' + extra.map(([c, i]) => rowHTML(c, i)).join('') : '')
    + `<div class="more">ほか${sorted.length - TOP - extra.length}人</div>`;
}
// 表の行：生き物 → { row 行, rk 順位, sc 点数, i・score いま出ている順位と点数 }。点が動いただけなら、行を作り直さずこれを書き換える
let rows = new Map();
// 顔や名前から全部作り直す
function rebuildBoard(sorted) {
  const el = $('board');
  el.innerHTML = boardHTML(sorted);
  el.classList.toggle('many', creatures.length > MANY);
  // 全員が出ていない大人数の表は、点が動くと出る人も変わるので、毎回作り直す（rows は空）
  rows = sorted.length > FULL ? new Map() : new Map(sorted.map((c, i) => {
    const row = el.children[i];
    return [c, { row, rk: row.querySelector('.rk'), sc: row.querySelector('.sc'), i, score: c.score }];
  }));
}
// 点数・順位・行の並びだけを、変わった所だけ直す
function patchBoard(sorted) {
  const el = $('board');
  sorted.forEach((c, i) => {
    const r = rows.get(c);
    if (r.score !== c.score) { r.score = c.score; r.sc.textContent = numFmt.format(c.score); }
    if (r.i !== i) { r.i = i; r.rk.textContent = i + 1; }
    if (el.children[i] !== r.row) el.insertBefore(r.row, el.children[i]);
  });
}
// スコア表を更新する。look：点数のほかの、表の中身を決める値（変わったら全部作り直す）／points：みんなの点数
let boardLook = '', boardPoints = '';
// 得点表の数字と順位を、変わった所だけ書き換える
function updateBoard() {
  let look = `${G.followIdx}|${creatures.length}`, points = '';
  for (const c of creatures) { look += `|${c === G.human ? 1 : 0},${c.slotColor},${c.name},${c.isAI ? 1 : 0},${c.aiName || ''},${c.species},${c.color}`; points += `${c.score},`; }
  const same = look === boardLook && creatures.every((c) => rows.has(c)); // 新しい試合では、名前が同じでも別の生き物になる
  if (look === boardLook && points === boardPoints && (same || creatures.length > FULL)) return;
  boardLook = look; boardPoints = points;
  const sorted = [...creatures].sort((a, b) => b.score - a.score);
  if (same) patchBoard(sorted); else rebuildBoard(sorted);
}
// 名前が切れないよう表の幅は中身に合わせる。上の真ん中の表示がぶつからないよう、幅が変わったら知らせる（毎回測ると、画面の計算がやり直しになって重い）
new ResizeObserver(() => document.documentElement.style.setProperty('--bw', `${$('board').offsetWidth}px`)).observe($('board'));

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

  if ((hudTick++ & 3) === 0) updateMinimap(); // 地図は重いので 4 コマに 1 回
}
