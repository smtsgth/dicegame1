// 対戦学習の試合を回す Web Worker：重みと「どんな試合か」を受け取り、1 試合を最後まで回して記録を返す
import { setBrain } from '../game/nn.js';
import { Net } from '../game/nn-net.js';
import { loadValue } from '../game/nn-value.js';
import { playGame } from './selfplay.js';
import { transferList } from './packing.js';

// この Worker が持っている重みの世代（新しくなった時だけ、重みが送られてくる）
let ver = -1;
onmessage = async (e) => {
  await loadValue(); // 強さを測る試合も、遊ぶ時と同じ先読みにする
  const j = e.data;
  if (j.p) { setBrain(new Net(j.p)); ver = j.ver; } // 重みが新しくなった時だけ付いてくる
  const r = playGame(j);
  postMessage({ id: j.id, kind: j.kind, ver, ...r }, transferList(r));
};
