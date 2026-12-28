// 盤面を進める部分（view.js の出口）に、画面のあるアプリの本物の演出・音・HUD・入力・チュートリアル・お題をつなぐ
import { buildCreature } from '../creatures.js';
import { dropLabel, makeLabel } from '../gfx/label.js';
import { SLOT_COLORS } from '../game/constants.js';
import { G } from './state.js';
import { audio, cam, fx, scene } from './core.js';
import { bigText, flash, popup } from './messages.js';
import { held } from './input-state.js';
import { humanAct } from './input.js';
import { mouseAct, ptr } from './pointer.js';
import { endGame } from './flow.js';
import { tutEvent, tutRecord, tutUpdate } from './tutorial-mode.js';
import { diceBusy, pzVanish } from './puzzle-board.js';
import { pzAct, pzUpdate } from './puzzle-mode.js';
import { view } from './view.js';
import { rep, replayInject } from './replay.js';

// 学習中に使う「見た目のない入れ物」を作る標準の関数（view.js が持っている）
const stubMake = view.makeCreature; // 空の入れ物を作る標準のもの（学習中に使う）

// view.js は、ゲームを進める部分が画面にお願いする窓口で、標準では何もしない（学習や Node ではそのまま使う）。
// ここで、画面のあるアプリの本物（演出・音・HUD・入力・チュートリアル・お題）に差し替える
Object.assign(view, {
  fx, audio, cam, popup, bigText, flash,
  tutEvent, tutRecord, tutUpdate, pzAct, pzUpdate, diceBusy, pzVanish,
  endGame,
  // 操作中の生き物への入力：マウス（ドラッグでない間）か、押しているキー
  humanControl() {
    if (rep.play) { replayInject(); return; }
    if (ptr.id !== null && !ptr.dragging && (ptr.moving || performance.now() - ptr.t0 > 260)) {
      ptr.moving = true;
      mouseAct();
    } else if (held.size) {
      let best = -1, bt = -1;
      for (const [d, t] of held) if (t > bt) { bt = t; best = d; }
      humanAct(best);
    }
  },
  // 学習中（画面に描かない）は、見た目のない空の入れ物にする（生き物のモデルや名札の絵を毎試合作らない）
  makeCreature(s, i, labelVisible) {
    if (G.training) { const o = stubMake(); o.label.visible = labelVisible; return o; }
    const mesh = buildCreature(s.species, s.color);
    const label = makeLabel(s.name, SLOT_COLORS[i]);
    label.visible = labelVisible;
    scene.add(mesh); scene.add(label);
    return { mesh, label };
  },
  removeCreature(c) { scene.remove(c.mesh); dropLabel(c.label); }, // 退場：体と名札を外す（体の形と材質は使い回すので残す）
});
