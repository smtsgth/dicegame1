// タイトル画面の小さな盤面（メニューと生き物選び）の共通部分：サイコロを並べ、その上に釦の札を重ね、選んでいるサイコロを光らせる
import * as THREE from '../../vendor/three.module.min.js';
import { CHOSEN, EDGE, LABEL_HALF } from '../data/title-stage.js';
import { ALL_QUATS, topValue } from '../game/orient.js';
import { buildCreature } from '../creatures.js';
import { createStage } from '../gfx/stage.js';
import { diceGeo, diceMat } from './core.js';

const WHITE = new THREE.Color(1, 1, 1), GOLD = new THREE.Color(CHOSEN.color); // ふつうのサイコロと、選んでいるサイコロの色
// 動きを減らす設定（端末の設定）か。跳ぶ・回る動きを止める
const calmQuery = matchMedia('(prefers-reduced-motion: reduce)');
export const calm = () => calmQuery.matches;

// i 番目のサイコロを作る。上の目は 1〜6 を順に。色を1つずつ変えるので、材質は写しを使う（絵は共通）
function makeDie(i) {
  const mesh = new THREE.Mesh(diceGeo, diceMat.clone());
  mesh.quaternion.copy(ALL_QUATS.find((q) => topValue(q) === (i % 6) + 1));
  mesh.castShadow = mesh.receiveShadow = true;
  return { mesh, on: 0, x: 0, z: 0, lv: 0 }; // on：選ばれている度合い（0〜1）、x・z：盤の上の場所、lv：下に積んだサイコロの数
}
// 影を落とす生き物を作る。size：大きさの倍率
export function stageCreature(species, color, size) {
  const m = buildCreature(species, color);
  m.scale.setScalar(size);
  m.traverse((o) => { if (o.isMesh) o.castShadow = o.receiveShadow = true; });
  return m;
}
// 使い終わった生き物を外して、メモリを空ける
export function dropCreature(m) {
  m.removeFromParent();
  m.traverse((o) => { o.geometry?.dispose(); for (const t of [].concat(o.material || [])) t.dispose(); });
}

// 盤面を作る。box：canvas を入れた枠、buttons：サイコロ1つずつに付ける釦、spec：並べ方と見え方（data/title-stage.js）、onLayout：並べ直した時に呼ぶ関数
export function createDiceStage({ box, buttons, spec, onLayout }) {
  const view = createStage({ canvas: box.querySelector('canvas'), ratio: Math.min(window.devicePixelRatio, 2), pitch: spec.pitch });
  const dice = buttons.map((b, i) => makeDie(i)), n = dice.length;
  view.scene.add(...dice.map((d) => d.mesh));
  let props = []; // 奥の列を高くするために、下に積むサイコロ（選べない飾り）
  let cols = 0, width = 0, chosen = 0; // 横に並ぶ数・枠の幅・選んでいる番号
  let skip = false; // 動きの無い時に、1コマおきに描くための印

  // 奥の列の下に、段の数だけサイコロを積む。目は場所ごとに変える
  function stackProps() {
    for (const m of props) m.removeFromParent();
    props = dice.flatMap((die, i) => Array.from({ length: die.lv }, (_, k) => {
      const m = new THREE.Mesh(diceGeo, diceMat);
      m.quaternion.copy(ALL_QUATS[(i * 7 + k * 5) % ALL_QUATS.length]); m.position.set(die.x, k + 0.5, die.z);
      m.castShadow = m.receiveShadow = true;
      return m;
    }));
    if (props.length) view.scene.add(...props);
  }
  // 横 c 個で並べ直し、床もその広さにする。盤の上の、写したい点の一覧を返す
  function arrange(c) {
    const [gx, gz] = spec.gap, rows = Math.ceil(n / c), w = (c - 1) * gx + 1, d = (rows - 1) * gz + 1;
    dice.forEach((die, i) => {
      const row = Math.floor(i / c);
      die.x = (i % c) * gx - (w - 1) / 2; die.z = row * gz - (d - 1) / 2; die.lv = (rows - 1 - row) * spec.stair;
    });
    if (c !== cols) { view.setBoard(w, d); stackProps(); }
    cols = c;
    // 台の四隅（手前は横の面も少し）と、生き物の頭
    const ex = w / 2 + EDGE.side, ez = d / 2 + EDGE.side, pts = [];
    for (const x of [-ex, ex]) pts.push([x, 0, -ez], [x, 0, ez], [x, EDGE.low, ez]);
    for (const die of dice) pts.push([die.x - 0.5, die.lv + spec.head, die.z], [die.x + 0.5, die.lv + spec.head, die.z]);
    return pts;
  }
  // 釦を、サイコロと札をおおう場所に重ねる。札の中心が spec.label の所に来る
  function placeButton(b, die) {
    const [up, lz] = spec.label, ly = die.lv + up, half = spec.gap[0] / 2, z = die.z + lz;
    const [left, mid] = view.project(die.x - half, ly, z), [right] = view.project(die.x + half, ly, z), [, top] = view.project(die.x, die.lv + spec.grab, die.z);
    Object.assign(b.style, { left: `${left}px`, width: `${right - left}px`, top: `${top}px`, height: `${mid + LABEL_HALF - top}px` });
  }
  // 枠の幅が変わったら、横の数・カメラ・釦の場所を合わせ直す。隠れている間（幅 0）は何もしない
  function layout() {
    const W = box.clientWidth;
    if (!W || W === width) return;
    width = W;
    box.style.height = `${view.fit(W, arrange(spec.cols.find(([min]) => W >= min)[1]))}px`;
    buttons.forEach((b, i) => placeButton(b, dice[i]));
    onLayout?.();
  }
  new ResizeObserver(layout).observe(box);

  // 選んでいるサイコロは、金色になって少し持ち上がる
  function showChosen(dt) {
    dice.forEach((d, i) => {
      const goal = i === chosen ? 1 : 0, gap = goal - d.on;
      d.on = calm() || Math.abs(gap) < 0.001 ? goal : d.on + gap * Math.min(1, dt * CHOSEN.rate);
      d.mesh.material.color.lerpColors(WHITE, GOLD, d.on);
      d.mesh.position.set(d.x, d.lv + 0.5 + d.on * CHOSEN.lift, d.z);
    });
  }
  return {
    scene: view.scene, dice, buttons, layout,
    get cols() { return cols; }, get chosen() { return chosen; },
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
    // 毎コマ：サイコロの色と高さを進めて描く。busy：大きく動いているか（いなければ1コマおきに描いて軽くする）
    draw(dt, busy) {
      if (!width) return;
      showChosen(dt);
      skip = !busy && !skip;
      if (!skip) view.render();
    },
  };
}
