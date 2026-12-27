// 足元のサイコロの目の表示（左下）。真ん中は上の目で、まわりは2通りから選べる：
//   roll 転がした後の上面：その方向へ転がすと、上に来る目
//   net 展開図：いまその方向を向いている面の目と、一番下に底の目
import { PIP_CELLS } from '../data/display.js';
import { DIRS, PIP_COLORS } from '../game/constants.js';
import { faceToward } from '../game/orient.js';
import { at, creatures } from '../game/board.js';
import { KEYS } from '../data/storage-keys.js';
import { loadStr, saveStr } from '../game/storage.js';
import { G } from './state.js';
import { $, audio } from './core.js';
import { screenToWorldDir } from './input-state.js';

const LABELS = { roll: '転がした後の上面', net: '展開図' }; // 2つの見せ方の名前
// 表示の4つの場所。並びは方向の番号（0 奥・1 右・2 手前・3 左）と同じ
const SIDES = ['cf-up', 'cf-right', 'cf-down', 'cf-left'];
let mode = loadStr(KEYS.compass) === 'net' ? 'net' : 'roll'; // 今の見せ方（端末に残す）
let last = ''; // いま出している目（サイコロの上にいなければ 'off'）
const memo = [NaN, NaN, NaN, NaN, NaN, NaN]; // 前に計算した時の、サイコロの向き・上の目・カメラの向き
// サイコロの目の絵（9マスの点）を作る
function setPips(el, v) {
  el.innerHTML = Array.from({ length: 9 }, (_, i) => `<i${PIP_CELLS[v]?.includes(i) ? ` style="background:${PIP_COLORS[v]}"` : ''}></i>`).join('');
  el.classList.toggle('one', v === 1);
}
// 表示の種類を m に合わせ、目を出し直す
function applyMode(m) {
  mode = m; last = ''; memo.fill(NaN);
  $('compass').classList.toggle('net', m === 'net');
  $('compasslbl').textContent = LABELS[m];
  $('compassmode').value = m;
}
function setMode(m) { applyMode(m); saveStr(KEYS.compass, m); updateCompass(); } // 見せ方を切り替えて、残して、描き直す
// 転がした後の上面 ⇔ 展開図（1 キー・表示をクリック）
export function toggleCompass() { audio.sfx('ui'); setMode(mode === 'net' ? 'roll' : 'net'); }
$('compass').addEventListener('click', toggleCompass);
$('compassmode').addEventListener('change', (e) => setMode(e.target.value));
applyMode(mode);

// 前と同じ向きか。違えば覚え直す。目は「サイコロの向き・上の目・カメラの向き（4方向のどれか）」だけで決まる
function unchanged(d, cam) {
  // q は向きの4つの数。覚えておいた値と1つずつ比べる
  const q = d.q;
  if (q.x === memo[0] && q.y === memo[1] && q.z === memo[2] && q.w === memo[3] && d.top === memo[4] && cam === memo[5]) return true;
  memo[0] = q.x; memo[1] = q.y; memo[2] = q.z; memo[3] = q.w; memo[4] = d.top; memo[5] = cam;
  return false;
}
// 目の表示を、いまの足元のサイコロに合わせる
export function updateCompass() {
  const c = G.human || creatures[G.followIdx], d = c && at(c.x, c.z);
  if (!d || d.state !== 'normal') {
    if (last !== 'off') { last = 'off'; memo.fill(NaN); $('compass').classList.add('off'); }
    return;
  }
  if (d.anim || unchanged(d, screenToWorldDir(0))) return; // 転がっている最中は、前の表示をそのまま残す（暗転させない）
  $('compass').classList.remove('off');
  const k = mode === 'net' ? 1 : -1; // 転がすと上に来るのは、進む向きの反対側の面
  const sides = SIDES.map((_, i) => { const [dx, dz] = DIRS[screenToWorldDir(i)]; return faceToward(d.q, k * dx, k * dz); });
  // 目が前と同じなら描き直さない
  const key = d.top + sides.join('');
  if (key === last) return;
  last = key;
  setPips($('cf-top'), d.top); setPips($('cf-bottom'), 7 - d.top);
  SIDES.forEach((id, i) => setPips($(id), sides[i]));
}
