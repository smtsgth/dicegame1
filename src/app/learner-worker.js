// 重みを学ぶ Web Worker：試合の記録の束を受け取り、1 回更新して、新しい重みを返す（画面を止めない）
import { Learner, Net } from '../game/nn.js';
import { isMimic, toSamples } from './packing.js';

let L = null;
onmessage = (e) => {
  const m = e.data;
  if (m.op === 'init') { L = new Learner(new Net(Float32Array.from(m.p)), { lr: m.lr }); return; }
  L.update(toSamples(m.raws, m.kind), isMimic(m.kind));
  postMessage({ p: L.net.p.slice() });
};
