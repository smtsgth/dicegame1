// 重みを学ぶ Web Worker：試合の記録の束を受け取り、1 回更新して、新しい重みを返す（画面を止めない）
import { Learner } from '../game/nn-learn.js';
import { Net } from '../game/nn-net.js';
import { isMimic, toSamples } from './packing.js';

let L = null; // この Worker の学習器（重みと Adam の状態を持つ。更新のたびに使い回す）
onmessage = (e) => {
  const m = e.data;
  // init：重みを受け取って学習器を作り直す（学習率 lr も受け取る）
  if (m.op === 'init') { L = new Learner(new Net(Float32Array.from(m.p)), { lr: m.lr }); return; }
  // 更新：試合の記録の束 → 標本 → 1回更新。まね系は正解を当てる学習（raw）、ほかは方策勾配
  L.update(toSamples(m.raws, m.kind), isMimic(m.kind));
  // 更新後の重みを返す（呼び出し側が、次の試合を回す Worker に配る）
  postMessage({ p: L.net.p.slice() });
};
