// 空中技の窓口：生き物ごとの得意な回り方から、難しさ L の技を作る（名前・回転・高さ・時間）
// 中身は PureScript（purs/src/Tricks.purs → src/ps.js）。乱数の種は rng.js が持ち、引いた分だけ進める
import * as PS from '../ps.js';
import { randomState, setRandomState } from './rng.js';
import { SPECIES } from '../creatures.js';

// 難しさ L で技を続けて決める（n を渡すと続ける数はそれで）。決め終わるまでの秒数を返す
export function startTricks(c, L, n) {
  const r = PS.startTricks({ species: SPECIES[c.species]?.id ?? '', lv: L, n: n === undefined ? null : n })(randomState());
  setRandomState(r.seed);
  c.tricks = r.tricks; c.trickT = -0.15; c.trickShown = -1; c.trickLanded = -1;
  return r.total;
}
// 技の時間はゲームの時間で進め、決め終えたら外す（描画が止まっていても CPU が固まらないように）
export function tickTricks(c, dt) {
  if (!c.tricks) return;
  const r = PS.trickTick(c.tricks)(c.trickT)(dt);
  c.trickT = r.t;
  if (r.done) { c.tricks = null; c.trickLanded = -1; }
}
