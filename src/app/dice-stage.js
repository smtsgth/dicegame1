// タイトルの盤面に並べるサイコロのひとまとまり（メニュー・生き物選び）の共通部分：サイコロを並べ、釦の札を重ね、選んでいるサイコロを光らせる
// 盤面そのものと視点は title-stage.js
import * as THREE from '../../vendor/three.module.min.js';
import { CHOSEN, LABEL_HALF } from '../data/title-stage.js';
import { ALL_QUATS, topValue } from '../game/orient.js';
import { buildCreature } from '../creatures.js';
import { diceGeo, diceMat } from './core.js';

const WHITE = new THREE.Color(1, 1, 1), GOLD = new THREE.Color(CHOSEN.color); // ふつうのサイコロと、選んでいるサイコロの色
// 動きを減らす設定（端末の設定）か。跳ぶ・回る動きを止める
const calmQuery = matchMedia('(prefers-reduced-motion: reduce)');
export const calm = () => calmQuery.matches;

// 上の目が 1〜6 を順にくり返す、i 番目のサイコロの向き
const faceUp = (i) => ALL_QUATS.find((q) => topValue(q) === (i % 6) + 1);
// 影を落とし、影を受ける生き物を作る。size：大きさの倍率
export function stageCreature(species, color, size) {
  const m = buildCreature(species, color);
  m.scale.setScalar(size);
  m.traverse((o) => { if (o.isMesh) o.castShadow = o.receiveShadow = true; });
  return m;
}
// 使い回す計算用の入れ物
const _m = new THREE.Matrix4(), _p = new THREE.Vector3(), _one = new THREE.Vector3(1, 1, 1), _c = new THREE.Color();

// サイコロ全部を1回で描く入れ物を作る。前の n 個が選べるもの、後ろが下に積む飾り
function createDicePile(group, n) {
  let mesh = null;
  // k 番目に、向き q のサイコロを、場所 { x, z }・中心の高さ y・色 color で描く
  const put = (k, q, { x, z }, y, color) => { mesh.setMatrixAt(k, _m.compose(_p.set(x, y, z), q, _one)); mesh.setColorAt(k, color); };
  return {
    // 入れ物を作り直し、奥の列の下に、段の数だけサイコロを積む（目は場所ごとに変える）
    rebuild(dice) {
      if (mesh) { mesh.removeFromParent(); mesh.dispose(); }
      mesh = new THREE.InstancedMesh(diceGeo, diceMat, dice.reduce((sum, d) => sum + d.lv, n));
      mesh.castShadow = mesh.receiveShadow = true; mesh.frustumCulled = false;
      let k = n;
      dice.forEach((d, i) => { for (let y = 0; y < d.lv; y++) put(k++, ALL_QUATS[(i * 7 + y * 5) % ALL_QUATS.length], d, y + 0.5, WHITE); });
      group.add(mesh);
    },
    // 選んでいるサイコロは、金色になって少し持ち上がる。変わったものだけを書き直す
    light(dice, chosen, dt) {
      let changed = false;
      dice.forEach((d, i) => {
        const goal = i === chosen ? 1 : 0, gap = goal - d.on;
        if (!gap) return;
        d.on = d.on < 0 || calm() || Math.abs(gap) < 0.001 ? goal : d.on + gap * Math.min(1, dt * CHOSEN.rate);
        put(i, d.q, d, d.lv + 0.5 + d.on * CHOSEN.lift, _c.lerpColors(WHITE, GOLD, d.on));
        changed = true;
      });
      if (changed) mesh.instanceMatrix.needsUpdate = mesh.instanceColor.needsUpdate = true;
    },
  };
}

// n 個を plan（data/title-stage.js の LAYOUTS）のとおりに並べた時の、i 番目の場所 { x, z } と、下に積むサイコロの数 lv
function spotOf(i, { cols, gap: [gx, gz], front, stair }, n) {
  const back = Math.ceil(n / cols) - 1 - Math.floor(i / cols); // 手前から何列目か（0 から）
  return { x: (i % cols - (cols - 1) / 2) * gx, z: front - back * gz, lv: back * stair };
}
// 横に cols 個ずつ並んだ n 個の中で、番号 i から矢印の向き dir（0 上・1 右・2 下・3 左）へ動いた先の番号。横は端から反対の端へつながる。上下にはみ出す時は -1
function stepFrom(i, dir, cols, n) {
  if (dir === 1 || dir === 3) return (i + (dir === 1 ? 1 : n - 1)) % n;
  const to = i + (dir === 2 ? cols : -cols);
  if (to >= n && Math.floor(i / cols) < Math.floor((n - 1) / cols)) return n - 1; // 最後の段が短い時は、その端へ
  return to < 0 || to >= n ? -1 : to;
}

// ひとまとまりを作る。buttons：サイコロ1つずつに付ける釦、look：札と押せる範囲（data/title-stage.js）、onLayout：並べ直した時に呼ぶ関数
export function createDiceStage({ buttons, look, onLayout }) {
  const group = new THREE.Group(), n = buttons.length, pile = createDicePile(group, n);
  // on：選ばれている度合い（0〜1。-1 はまだ描いていない）、x・z：盤の上の場所、lv：下に積んだサイコロの数
  const dice = buttons.map((b, i) => ({ q: faceUp(i), on: -1, x: 0, z: 0, lv: 0 }));
  let cols = 1, half = 1, chosen = 0; // 横に並ぶ数・間隔の半分・選んでいる番号
  return {
    group, dice, buttons,
    get chosen() { return chosen; },
    // plan（data/title-stage.js の LAYOUTS）のとおりに並べる
    arrange(plan) {
      cols = plan.cols; half = plan.gap[0] / 2;
      dice.forEach((die, i) => Object.assign(die, spotOf(i, plan, n), { on: -1 }));
      pile.rebuild(dice);
      onLayout?.();
    },
    // 釦を、サイコロと札をおおう場所に重ねる。札の中心が look.label の所に来る。project：盤の上の点 → 画面の [横, 縦]（ピクセル）
    placeButtons(project) {
      const [up, lz] = look.label;
      dice.forEach((die, i) => {
        const y = die.lv + up, z = die.z + lz;
        const [left, mid] = project(die.x - half, y, z), [right] = project(die.x + half, y, z), [, top] = project(die.x, die.lv + look.grab, die.z);
        Object.assign(buttons[i].style, { left: `${left}px`, width: `${right - left}px`, top: `${top}px`, height: `${mid + LABEL_HALF - top}px` });
      });
    },
    // i 番目のサイコロの上の面の高さ
    topOf: (i) => dice[i].lv + 1 + Math.max(0, dice[i].on) * CHOSEN.lift,
    // i 番目を選んでいる見た目にする
    choose(i) { chosen = i; buttons.forEach((b, k) => b.classList.toggle('on', k === i)); },
    step: (i, dir) => stepFrom(i, dir, cols, n), // 番号 i から矢印の向き dir へ動いた先の番号
    tick(dt) { pile.light(dice, chosen, dt); }, // 毎コマ：選んでいるサイコロの見た目を変える
  };
}
