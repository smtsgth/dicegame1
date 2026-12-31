// タイトル画面の盤面：ゲームと同じ盤面（床・台・景色）の上に、メニューのサイコロと、生き物の乗ったサイコロを並べ、全部が画面に入る視点にする
// まわりには、デモの生き物とサイコロを散らす。画面の形（横長・縦長）が変わったら並べ直す
import * as THREE from '../../vendor/three.module.min.js';
import { CLEAR, LAYOUTS, TITLE_BOARD, TITLE_VIEW, WIDE_FROM } from '../data/title-stage.js';
import { SPECIES } from '../creatures.js';
import { creatures, dice, liftDie, worldX, worldZ } from '../game/board.js';
import { buildBoard } from './build.js';
import { $, cam, camera, scene } from './core.js';
import { pick } from './picker.js';
import { opt } from './options.js';
import { effect } from './signal.js';
import { G } from './state.js';
import { demoAI, demoOn, resetDemo } from './title-demo.js';
import { menu } from './title-menu.js';

// 並べたサイコロと生き物の入れ物。タイトルの間だけ見せる（render.js）
G.titleGroup = new THREE.Group().add(menu.group, pick.group);
scene.add(G.titleGroup);
let plan = null; // 今の並べ方（LAYOUTS の1つ）

// 並べたサイコロ全部
const allDice = () => [...menu.dice, ...pick.dice];
// 並べたサイコロの場所と、その手前・まわりに散らしたサイコロを片づけ、足場の無くなった生き物は残ったサイコロへ移す
function clearRoom() {
  const own = allDice(), wide = Math.max(...own.map((d) => Math.abs(d.x))) + CLEAR.side, back = Math.min(...own.map((d) => d.z)) - CLEAR.back;
  G.keepOut = (x, z) => Math.abs(worldX(x)) < wide && worldZ(z) > back; // 後ろの対戦も、この場所には入らない
  for (const d of [...dice]) if (G.keepOut(d.x, d.z)) { liftDie(d); dice.delete(d); }
  const free = [...dice];
  for (const c of creatures) {
    if (!free.length) break;
    const [d] = free.splice(Math.floor(Math.random() * free.length), 1);
    c.x = d.x; c.z = d.z; c.anim = null;
  }
}
// タイトルの盤面を作る（始めて開いた時・ゲームから戻った時・景色の量を変えた時）
export function setupTitleScene() {
  // まわりで対戦する CPU（色は毎回ちがう）
  const demo = SPECIES.slice(0, TITLE_BOARD.demo).map((s, i) => ({ name: s.name, isAI: demoOn(), species: i, color: Math.floor(Math.random() * 5), ai: demoOn() ? demoAI() : null }));
  buildBoard(TITLE_BOARD.size, TITLE_BOARD.density, demo);
  G.human = null;
  for (const c of creatures) c.label.visible = false;
  layout();
  clearRoom();
  resetDemo();
}

// ---- 視点 ----
// 画面に入れたい点：サイコロの手前の札のまわりと、生き物の頭
function edgePoints() {
  const { side, head } = TITLE_VIEW;
  return (pick.group.visible ? allDice() : menu.dice).flatMap(({ x, z, lv }) => [-side, side].flatMap((s) => [[x + s, 0, z + side], [x + s, lv + head, z]]));
}
// 上の題名と下の表示にはさまれた、釦を置ける縦の範囲 [上, 下]（ピクセル）
function freeBand() {
  const { edge } = TITLE_VIEW;
  return [$('ttlhead').getBoundingClientRect().bottom + edge, $('ttlfoot').getBoundingClientRect().top - edge];
}
// 全部の点が、画面の幅 W・縦の範囲 band に入る、いちばん近い距離にカメラを置く
function aimCamera(W, H, [top, bottom]) {
  const { pitch, near, far } = TITLE_VIEW, sin = Math.sin(pitch), cos = Math.cos(pitch), tanV = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)), tanH = tanV * W / H;
  const pts = edgePoints(), zs = pts.map((p) => p[2]), midZ = (Math.min(...zs) + Math.max(...zs)) / 2;
  // カメラの向きで測った場所：x 右・y 上・z 手前
  const seen = pts.map(([x, y, z]) => ({ x, y: y * cos - (z - midZ) * sin, z: y * sin + (z - midZ) * cos }));
  // 距離 d の時の、写る縦の範囲 [下, 上]（画面の上端が 1、下端が -1）
  const span = (d) => { const ys = seen.map((p) => p.y / (d - p.z) / tanV); return [Math.min(...ys), Math.max(...ys)]; };
  const fits = (d) => { const [lo, hi] = span(d); return (hi - lo) * H / 2 <= bottom - top && seen.every((p) => Math.abs(p.x) <= tanH * (d - p.z)); };
  let a = near, b = far; // 半分ずつ狭めて、入る中でいちばん近い距離を探す
  for (let k = 0; k < 20; k++) { const m = (a + b) / 2; if (fits(m)) b = m; else a = m; }
  cam.yaw = cam.yawTarget = 0; cam.pitch = pitch; cam.dist = b; cam.target.set(0, 0, midZ);
  camera.position.set(0, sin * b, midZ + cos * b); camera.lookAt(cam.target);
  // 縦のまん中が、範囲のまん中に来るように絵をずらす
  const [lo, hi] = span(b), now = (1 - (lo + hi) / 2) * H / 2;
  camera.aspect = W / H;
  camera.setViewOffset(W, H, 0, Math.round(now - (top + bottom) / 2), W, H);
  camera.updateMatrixWorld();
}
const _p = new THREE.Vector3(); // 計算用
// 画面の形に合わせて並べ方を選び、視点と釦を合わせる。タイトルが出ていない時は何もしない
function layout() {
  const W = $('title').clientWidth, H = $('title').clientHeight;
  if (G.state !== 'title' || !W || !H) return;
  const band = freeBand(), next = W / Math.max(1, band[1] - band[0]) >= WIDE_FROM ? LAYOUTS.wide : LAYOUTS.tall, turned = plan && next !== plan;
  if (next !== plan) { plan = next; menu.arrange(plan.menu); pick.arrange(plan.pick); }
  if (turned) clearRoom(); // 縦横が変わったら、新しい場所も片づける
  aimCamera(W, H, band);
  const project = (x, y, z) => { _p.set(x, y, z).project(camera); return [(_p.x + 1) / 2 * W, (1 - _p.y) / 2 * H]; };
  menu.placeButtons(project); pick.placeButtons(project);
}
// 画面や、上下の表示の大きさが変わったら合わせ直す
const watcher = new ResizeObserver(layout);
for (const id of ['title', 'ttlhead', 'ttlfoot']) watcher.observe($(id));
// 「あなた」の有り無しが変わったら、写す範囲が変わるので合わせ直す（picker.js が隠した後に動く）
effect(() => { opt('control'); layout(); });
