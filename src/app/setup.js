// 盤面の中身（サイコロと生き物の場所）を作る・サイコロを取り除く。画面に触れない（見た目は view.js 越しに画面側が作る）
import { START } from '../data/moves.js';
import { ROLL_TIME, JUMP_TIME, SLOT_COLORS, WALK_TIME } from '../game/constants.js';
import { rand } from '../game/rng.js';
import { endFill } from '../game/settings.js';
import { N, at, createDie, creatures, dice, inBounds, isTop, liftDie, resetBoard, setCreatures } from '../game/board.js';
import { SPECIES } from '../creatures.js';
import { G } from './state.js';
import { checkMatch } from './match.js';
import { view } from './view.js';

// サイコロ d を盤面から外す。積まれていて上のものが消えたら、下のサイコロが顔を出してそろい判定を受ける
export function removeDie(d) {
  const wasTop = isTop(d);
  liftDie(d);
  dice.delete(d);
  // 積んであったサイコロが消えたら、下のサイコロが顔を出す
  if (wasTop && G.state === 'play') { const below = at(d.x, d.z); if (below) checkMatch(below); }
}

// 前の試合の生き物を、画面の部品ごと片づける
function clearCreatures() {
  for (const c of creatures) view.removeCreature(c);
  setCreatures([]);
}

// 動きの所要時間と見た目の倍率：種族の能力値と、CPU の速さの設定 ai（人は null）で決まる
export function speedsOf(species, ai) {
  // 種類の能力と CPU の設定から、動きごとの時間を決める
  const S = SPECIES[species], x = (k) => ai?.[k] || 1;
  return { rollT: ROLL_TIME * S.roll / x('rollSpeed'), walkT: WALK_TIME * S.walk / x('walkSpeed'), jumpT: JUMP_TIME * S.jump / x('jumpSpeed'),
    jumpSpd: x('jumpSpeed'), jumpArc: x('jumpArc'), flipArc: x('flipArc') };
}
// n 人のうち i 番目が立つマス：盤の真ん中のまわりの輪。人数が多いときは外側と内側の輪（17人以上は3つの輪）に並べる
function ringSpot(i, n) {
  if (n === 1) return [Math.floor(N / 2), Math.floor(N / 2)];
  // 人数に合わせて輪の大きさを変え、等間隔に置く
  const { one, inner, three } = START.ring, ring = n > 16 ? three[i % 3] : n > 8 && i % 2 ? inner : one;
  const a = (i / n) * Math.PI * 2 + Math.PI / 2, r = N * ring, on = (v) => Math.max(0, Math.min(N - 1, Math.round(N / 2 - 0.5 + v * r)));
  return [on(Math.cos(a)), on(Math.sin(a))];
}
// (x0,z0) からいちばん近い、他の生き物のいないマス
function freeNear(x0, z0) {
  for (let r = 0; r < N; r++) for (let dz = -r; dz <= r; dz++) for (let dx = -r; dx <= r; dx++) {
    if (Math.max(Math.abs(dx), Math.abs(dz)) !== r) continue;
    const x = x0 + dx, z = z0 + dz;
    if (inBounds(x, z) && !creatures.some((c) => c.x === x && c.z === z)) return [x, z];
  }
  return [x0, z0];
}

// 生き物を輪の形に並べる（他と重ならない空きマスへ）。足元に何もなければサイコロを 1 つ置く
// ここで作る生き物 c の項目：id 番号／x,z 位置／facing 向き／anim 今の動き／held 持っているサイコロ／score・maxChain・cleared 成績／
// thinkT 次に考えるまでの時間／rollT・walkT・jumpT 動きの所要時間（種族と CPU の速さ設定で変わる）／ai CPU の設定
export function placeCreatures(setups) {
  clearCreatures();
  const n = setups.length;
  setups.forEach((s, i) => {
    const [x, z] = freeNear(...ringSpot(i, n));
    // 見た目（モデルと名札）は画面側が作る。画面のない所では空の入れ物
    const { mesh, label } = view.makeCreature(s, i, n > 1 || s.isAI);
    const c = {
      id: i, name: s.name, slotColor: SLOT_COLORS[i], isAI: s.isAI, species: s.species, color: s.color,
      x, z, facing: 2, anim: null, mesh, label, score: 0, maxChain: 0, cleared: 0, cheer: 0,
      thinkT: START.think[0] + rand() * START.think[1], yaw: 0, ai: s.ai, aiName: s.aiName,
      ...speedsOf(s.species, s.isAI ? s.ai : null),
    };
    creatures.push(c);
    if (!at(x, z)) createDie(x, z);
  });
}

// 残りのマスに、密度に応じてサイコロをばらまく
// density（0〜1）の確率で空きマスにサイコロを置く。終わる埋まり具合に最初から近づかないよう、数に上限がある
export function scatterDice(density) {
  // 最初から終了ラインに届かないよう、置く数に上限を設ける
  const maxDice = Math.floor(N * N * (endFill() - START.room));
  let count = dice.size;
  for (let z = 0; z < N; z++) for (let x = 0; x < N; x++) {
    if (count < maxDice && !at(x, z) && rand() < density) { createDie(x, z); count++; }
  }
}

// 盤面を作り直す：大きさ → 生き物 → サイコロ の順（サイコロは生き物の足元を避けて置く）
export function setupBoard(size, density, setups) {
  resetBoard(size);
  placeCreatures(setups);
  scatterDice(density);
}
