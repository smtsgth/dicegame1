// 試合の記録を、Worker の間で受け渡す平らな配列にする／元に戻す／学習用の標本にする（ゲームの部品は読み込まない）
import { returns } from '../game/nn-learn.js';
import { XN as IN, OUT } from '../game/nn-net.js';
export const GAMMA = 0.97; // 割引率：先の得点ほど少し軽く見る（0.97 ＝ 1手先で 3% 減る）
// 正解の行動を写し取って学ぶ試合の種類：imitate（ふつうのCPUの動きを見る）／dagger（ニューラルが動いた局面を、ふつうのCPUが直す）／distill（先読みが選んだ動きを写す）
export const isMimic = (kind) => kind === 'imitate' || kind === 'dagger' || kind === 'distill';

// ---- 転送用に平らな配列へ（オブジェクトの山を送るより速く、配列の持ち主を渡せる）----
// pack：試合の記録を、数値の長い配列にまとめる（X 観測・M できる印・A 選んだ行動・SC その時の得点・WHO 生き物番号。TX/TM/TA は正解つきの局面）
export function pack({ scores, shaped, trajs, shown }) {
  // どの生き物の1手かを付けて、全部の手を1列に並べる
  const flat = []; trajs.forEach((steps, who) => { for (const s of steps) flat.push([who, s]); });
  // X 見たもの・M できる手・A 選んだ手・SC 点・WHO 生き物。1本の配列にすると、Worker との受け渡しが写さずに済む
  const S = flat.length, X = new Float32Array(S * IN), M = new Uint8Array(S * OUT), A = new Uint8Array(S), SC = new Float32Array(S), WHO = new Uint8Array(S);
  flat.forEach(([who, s], k) => { X.set(s.x, k * IN); M.set(s.mask, k * OUT); A[k] = s.a; SC[k] = s.score; WHO[k] = who; });
  // T で始まるものは、まねの手本として見せた局面
  const T = shown.length, TX = new Float32Array(T * IN), TM = new Uint8Array(T * OUT), TA = new Uint8Array(T);
  shown.forEach((s, k) => { TX.set(s.x, k * IN); TM.set(s.mask, k * OUT); TA[k] = s.a; });
  return { scores, shaped, players: trajs.length, X, M, A, SC, WHO, TX, TM, TA };
}
// postMessage で「コピーせずに持ち主を渡す」配列の一覧（転送が速い）
export const transferList = (r) => [r.X.buffer, r.M.buffer, r.A.buffer, r.SC.buffer, r.WHO.buffer, r.TX.buffer, r.TM.buffer, r.TA.buffer];

// 受け取った側で、元の形（生き物ごとの記録・写し取った行動）に戻す。x と mask は元の配列の一部を指すだけでコピーしない
export function unpack(r) {
  const trajs = Array.from({ length: r.players }, () => []);
  for (let k = 0; k < r.A.length; k++) trajs[r.WHO[k]].push({ x: r.X.subarray(k * IN, (k + 1) * IN), mask: r.M.subarray(k * OUT, (k + 1) * OUT), a: r.A[k], score: r.SC[k] });
  const shown = [];
  for (let k = 0; k < r.TA.length; k++) shown.push({ x: r.TX.subarray(k * IN, (k + 1) * IN), mask: r.TM.subarray(k * OUT, (k + 1) * OUT), a: r.TA[k] });
  return { scores: r.scores, shaped: r.shaped, trajs, shown };
}

// 試合の結果（packed）の束から、学習に渡す標本を作る。まねは正解の行動、ほかは割引いた得点の増え方（優位）つき
export function toSamples(raws, kind) {
  const out = [];
  for (const raw of raws) {
    const r = unpack(raw);
    if (isMimic(kind)) { out.push(...r.shown); continue; }
    r.trajs.forEach((steps, i) => {
      if (!steps.length) return;
      const G_ = returns(steps, r.shaped[i], GAMMA);
      steps.forEach((s, k) => out.push({ x: s.x, mask: s.mask, a: s.a, adv: G_[k] }));
    });
  }
  return out;
}
