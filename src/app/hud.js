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
// HTML が変わった時だけ書き換える
function setHTML(id, v) { if (hudCache['h' + id] !== v) { hudCache['h' + id] = v; $(id).innerHTML = v; } }

// スコア表：表の中身を決める値（レベル・追っている相手・あなた・みんなの点数・名前・CPU の名前・色）が前と同じなら、
// 同じ表になるので作り直さない（並べ替えや文字列づくり、点数の桁区切りを毎回しない）
let boardKey = '';
const numFmt = new Intl.NumberFormat(); // 点数の桁区切り（toLocaleString() と同じ結果。毎回作らずに使い回す）
// 生き物の顔の絵（絵が無ければ空）。もちは背が低いので、絵を下げる
export function avatar(c) {
  const url = c.species >= 0 ? speciesIcon(c.species, Math.max(0, c.color)) : '';
  return url ? `<img src="${url}" alt=""${SPECIES[c.species]?.id === 'mochi' ? ' class="low"' : ''}/>` : '';
}
// スコア表を更新する：中身を決める値が前と同じなら作り直さない（key で比べる）
function updateBoard() {
  // 並び・点・持ち物が前と同じなら、板を作り直さない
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
