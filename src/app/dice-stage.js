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

// 影を落とし、影を受ける物にする
const shaded = (m) => { m.castShadow = m.receiveShadow = true; return m; };
// i 番目のサイコロを作る。上の目は 1〜6 を順に。色を1つずつ変えるので、材質は写しを使う（絵は共通）
function makeDie(i) {
  const mesh = shaded(new THREE.Mesh(diceGeo, diceMat.clone()));
  mesh.quaternion.copy(ALL_QUATS.find((q) => topValue(q) === (i % 6) + 1));
  return { mesh, on: 0, x: 0, z: 0, lv: 0 }; // on：選ばれている度合い（0〜1）、x・z：盤の上の場所、lv：下に積んだサイコロの数
}
// 影を落とす生き物を作る。size：大きさの倍率
export function stageCreature(species, color, size) {
  const m = buildCreature(species, color);
  m.scale.setScalar(size);
  m.traverse((o) => { if (o.isMesh) shaded(o); });
  return m;
}
// 使い終わった生き物を外して、メモリを空ける
export function dropCreature(m) {
  m.removeFromParent();
  m.traverse((o) => { o.geometry?.dispose(); for (const t of [].concat(o.material || [])) t.dispose(); });
}

// ひとまとまりを作る。buttons：サイコロ1つずつに付ける釦、look：札と押せる範囲（data/title-stage.js）、onLayout：並べ直した時に呼ぶ関数
export function createDiceStage({ buttons, look, onLayout }) {
  const group = new THREE.Group(), dice = buttons.map((b, i) => makeDie(i)), n = dice.length;
  group.add(...dice.map((d) => d.mesh));
  let props = []; // 奥の列を高くするために、下に積むサイコロ（選べない飾り）
  let cols = 1, half = 1, chosen = 0; // 横に並ぶ数・間隔の半分・選んでいる番号

  // 奥の列の下に、段の数だけサイコロを積む。目は場所ごとに変える
  function stackProps() {
    for (const m of props) m.removeFromParent();
    props = dice.flatMap((die, i) => Array.from({ length: die.lv }, (_, k) => {
      const m = shaded(new THREE.Mesh(diceGeo, diceMat));
      m.quaternion.copy(ALL_QUATS[(i * 7 + k * 5) % ALL_QUATS.length]); m.position.set(die.x, k + 0.5, die.z);
      return m;
    }));
    if (props.length) group.add(...props);
  }
  return {
    group, dice, buttons,
    get chosen() { return chosen; },
    // plan（data/title-stage.js の LAYOUTS）のとおりに並べる
    arrange({ cols: c, gap: [gx, gz], front, stair }) {
      const rows = Math.ceil(n / c);
      cols = c; half = gx / 2;
      dice.forEach((die, i) => {
        const back = rows - 1 - Math.floor(i / c); // 手前から何列目か（0 から）
        Object.assign(die, { x: (i % c - (c - 1) / 2) * gx, z: front - back * gz, lv: back * stair });
      });
      stackProps();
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
    topOf: (i) => dice[i].lv + 1 + dice[i].on * CHOSEN.lift,
    // i 番目を選んでいる見た目にする
    choose(i) { chosen = i; buttons.forEach((b, k) => b.classList.toggle('on', k === i)); },
    // 番号 i から矢印の向き dir（0 上・1 右・2 下・3 左）へ動いた先の番号。横は端から反対の端へつながる。上下にはみ出す時は -1
    step(i, dir) {
      if (dir === 1 || dir === 3) return (i + (dir === 1 ? 1 : n - 1)) % n;
      const to = i + (dir === 2 ? cols : -cols);
      if (to >= n && Math.floor(i / cols) < Math.floor((n - 1) / cols)) return n - 1; // 最後の段が短い時は、その端へ
      return to < 0 || to >= n ? -1 : to;
    },
    // 毎コマ：選んでいるサイコロは、金色になって少し持ち上がる
    tick(dt) {
      dice.forEach((d, i) => {
        const goal = i === chosen ? 1 : 0, gap = goal - d.on;
        d.on = calm() || Math.abs(gap) < 0.001 ? goal : d.on + gap * Math.min(1, dt * CHOSEN.rate);
        d.mesh.material.color.lerpColors(WHITE, GOLD, d.on);
        d.mesh.position.set(d.x, d.lv + 0.5 + d.on * CHOSEN.lift, d.z);
      });
    },
  };
}
