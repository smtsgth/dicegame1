// 盤面の中身（サイコロと生き物の場所）を作る・サイコロを取り除く。画面に触れない（見た目は view.js 越しに画面側が作る）
import { ROLL_TIME, JUMP_TIME, SLOT_COLORS, WALK_TIME } from '../game/constants.js';
import { rand } from '../game/rng.js';
import { endFill } from '../game/settings.js';
import { N, at, createDie, creatures, dice, inBounds, isTop, liftDie, resetBoard, setCreatures } from '../game/board.js';
import { SPECIES } from '../creatures.js';
import { G } from './state.js';
import { checkMatch } from './match.js';
import { view } from './view.js';

export function removeDie(d) {
  const wasTop = isTop(d);
  liftDie(d);
  dice.delete(d);
  // 積んであったサイコロが消えたら、下のサイコロが顔を出す
  if (wasTop && G.state === 'play') { const below = at(d.x, d.z); if (below) checkMatch(below); }
}

function clearCreatures() {
  for (const c of creatures) view.removeCreature(c);
  setCreatures([]);
}

// 生き物を輪の形に並べる（他と重ならない空きマスへ）。足元に何もなければサイコロを 1 つ置く
export function placeCreatures(setups) {
  clearCreatures();
  const n = setups.length;
  const taken = new Set();
  // 他の生き物と重ならない近くの空きマス
  const freeNear = (x0, z0) => {
    for (let r = 0; r < N; r++) for (let dz = -r; dz <= r; dz++) for (let dx = -r; dx <= r; dx++) {
      if (Math.max(Math.abs(dx), Math.abs(dz)) !== r) continue;
      const x = x0 + dx, z = z0 + dz;
      if (inBounds(x, z) && !taken.has(x + ',' + z)) return [x, z];
    }
    return [x0, z0];
  };
  setups.forEach((s, i) => {
    let x, z;
    if (n === 1) { x = Math.floor(N / 2); z = Math.floor(N / 2); }
    else {
      // 人数が多いときは外側と内側の輪（17人以上は3つの輪）に並べる
      const ring = n > 16 ? [0.34, 0.22, 0.1][i % 3] : n > 8 && i % 2 ? 0.16 : 0.3;
      const a = (i / n) * Math.PI * 2 + Math.PI / 2, r = N * ring;
      x = Math.round(N / 2 - 0.5 + Math.cos(a) * r); z = Math.round(N / 2 - 0.5 + Math.sin(a) * r);
    }
    [x, z] = freeNear(Math.max(0, Math.min(N - 1, x)), Math.max(0, Math.min(N - 1, z)));
    taken.add(x + ',' + z);
    // 見た目（モデルと名札）は画面側が作る。画面のない所では空の入れ物
    const { mesh, label } = view.makeCreature(s, i, n > 1 || s.isAI);
    const c = {
      id: i, name: s.name, slotColor: SLOT_COLORS[i], isAI: s.isAI, species: s.species, color: s.color,
      x, z, facing: 2, anim: null, mesh, label, score: 0, maxChain: 0, cleared: 0, cheer: 0,
      thinkT: 0.5 + rand() * 0.5, yaw: 0, ai: s.ai, aiName: s.aiName,
      rollT: ROLL_TIME * SPECIES[s.species].roll / (s.isAI ? (s.ai?.rollSpeed || 1) : 1), walkT: WALK_TIME * SPECIES[s.species].walk / (s.isAI ? (s.ai?.walkSpeed || 1) : 1), jumpT: JUMP_TIME * SPECIES[s.species].jump / (s.isAI ? (s.ai?.jumpSpeed || 1) : 1),
      jumpSpd: s.isAI ? (s.ai?.jumpSpeed || 1) : 1,
      jumpArc: s.isAI ? (s.ai?.jumpArc || 1) : 1, flipArc: s.isAI ? (s.ai?.flipArc || 1) : 1,
    };
    creatures.push(c);
    if (!at(x, z)) createDie(x, z);
  });
}

// 残りのマスに、密度に応じてサイコロをばらまく
export function scatterDice(density) {
  // 最初から終了ラインに届かないよう、置く数に上限を設ける
  const maxDice = Math.floor(N * N * (endFill() - 0.04));
  let count = dice.size;
  for (let z = 0; z < N; z++) for (let x = 0; x < N; x++) {
    if (count < maxDice && !at(x, z) && rand() < density) { createDie(x, z); count++; }
  }
}

// 盤面を作り直す：大きさを決め、生き物とサイコロを置く
export function setupBoard(size, density, setups) {
  resetBoard(size);
  placeCreatures(setups);
  scatterDice(density);
}
