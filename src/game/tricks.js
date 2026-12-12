// 空中技：生き物ごとの得意な回り方から、難しさ L の技を作る（名前・回転・高さ・時間）
import { rand } from './rng.js';
import { SPECIES } from '../creatures.js';

// ---- お題が解けたときの空中技 ----
// rx：宙返り（＋前・−後ろ）、ry：ひねり（縦の軸で回る）、rz：側宙（横へ回る）。h：跳ぶ高さ、dur：秒
export const TAU = Math.PI * 2;
// キャラクターごとの得意な回り方（axes：前方 front／後方 back／側方 side／その場で回る spin／きりもみ barrel／側転 cart）と、ひねりの好き具合 tw（0〜1）
const TRICK_STYLE = {
  mofu: { axes: ['front', 'side', 'spin'], tw: 0.5 },
  pyon: { axes: ['back', 'front', 'spin'], tw: 0.6 },
  nyamo: { axes: ['back', 'front', 'side'], tw: 0.9 },
  penta: { axes: ['spin', 'side', 'cart'], tw: 0.3 },
  piyo: { axes: ['front', 'side', 'spin'], tw: 0.3 },
  kero: { axes: ['back', 'front'], tw: 0.4 },
  kuma: { axes: ['back', 'spin', 'cart'], tw: 0.2 },
  mochi: { axes: ['spin', 'front', 'barrel'], tw: 0.5 },
  tanu: { axes: ['side', 'back', 'barrel'], tw: 0.6 },
  dora: { axes: ['back', 'barrel', 'side'], tw: 1.0 },
  hari: { axes: ['front', 'cart'], tw: 0.2 },
};
const pick = (a) => a[Math.floor(rand() * a.length)];
const times = (n) => (n > 1 ? `${n}回` : '');
// 難しさ L（1〜10）の技を1つ作る。L が上がるほど回る数（宙返り＋ひねり）が増え、同じ L でも毎回少し変わる
function makeTrick(style, L) {
  let axis = pick(style.axes);
  if (axis === 'cart' && L > 3) axis = pick(style.axes.filter((x) => x !== 'cart')) || 'front';
  const R = 0.8 + (L - 1) * 0.45 + rand() * 0.8; // 回る数の目安：L1 で 0.8〜1.6（ほぼ1回）、L10 で 4.85〜5.65
  let flips = 0, tw = 0, name, low = false;
  if (axis === 'cart') { flips = 1; name = '側転'; low = true; }
  else if (axis === 'spin') { tw = Math.max(1, Math.min(5, Math.round(R))); name = `${tw}回転ジャンプ`; }
  else if (axis === 'barrel') { flips = Math.max(1, Math.min(3, Math.round(R / 2))); tw = flips; name = `${times(flips)}きりもみ`; }
  else {
    const share = L >= 3 ? style.tw * (0.2 + rand() * 0.5) : 0; // ひねりの割合（簡単な所ではひねらない）
    flips = Math.max(1, Math.min(4, Math.round(R * (1 - share))));
    tw = Math.max(0, Math.min(3, Math.round(R - flips)));
    if (L <= 2) tw = 0;
    const dir = axis === 'front' ? '前方' : axis === 'back' ? '後方' : '側方';
    if (flips === 1 && tw === 0) name = axis === 'front' ? '前宙' : axis === 'back' ? 'バク宙' : '側宙';
    else if (flips === 1 && tw === 1) name = axis === 'back' ? 'コークスクリュー' : axis === 'front' ? 'ひねり前宙' : 'ひねり側宙';
    else name = `${dir}${times(flips)}宙返り${tw ? `${times(tw)}ひねり` : ''}`;
  }
  const sx = axis === 'back' ? -1 : 1;
  const tr = { name, rx: 0, ry: 0, rz: 0 };
  if (axis === 'front' || axis === 'back') tr.rx = sx * flips * TAU;
  if (axis === 'side' || axis === 'cart' || axis === 'barrel') tr.rz = (rand() < 0.5 ? -1 : 1) * flips * TAU;
  tr.ry = (rand() < 0.5 ? -1 : 1) * tw * TAU;
  tr.dur = low ? 0.7 : 0.55 + 0.17 * flips + 0.12 * tw;
  tr.h = low ? 0.6 : Math.min(3.2, 0.9 + 0.42 * flips + 0.12 * tw);
  return tr;
}
export function startTricks(c, L, n) {
  const style = TRICK_STYLE[SPECIES[c.species]?.id] || { axes: ['front', 'back', 'side'], tw: 0.5 };
  L = Math.max(1, Math.min(10, L));
  if (n === undefined) n = L <= 3 ? (rand() < L / 4 ? 2 : 1) : L <= 7 ? 2 : (rand() < 0.5 ? 3 : 2);
  const seq = [];
  for (let i = 0; i < n; i++) {
    let t, k = 0;
    do { t = makeTrick(style, L); } while (seq.length && t.name === seq[seq.length - 1].name && k++ < 5); // 同じ技は続けない
    seq.push(t);
  }
  c.tricks = seq; c.trickT = -0.15; c.trickShown = -1; c.trickLanded = -1;
  return seq.reduce((a, t) => a + t.dur + 0.12, 0.15); // 決め終わるまでの秒数
}
// 技の時間はゲームの時間で進め、決め終えたら外す（描画が止まっていても CPU が固まらないように）
export function tickTricks(c, dt) {
  if (!c.tricks) return;
  c.trickT += dt;
  if (c.trickT >= c.tricks.reduce((a, t) => a + t.dur + 0.12, 0)) { c.tricks = null; c.trickLanded = -1; }
}
