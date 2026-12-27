// 重みを一般的な形式（safetensors）で書き出す・読み込む。PyTorch・NumPy などでもそのまま読める
//   形式：8 バイトのヘッダ長（little endian）＋ JSON のヘッダ ＋ 生の float32。テンソルは w1[H,IN]・b1[H]・w2[OUT,H]・b2[OUT]・wf[OUT,NF]
import { b64ToBytes, bytesToB64 } from './base64.js';
import { H, IN, NF, Net, OUT } from './nn-net.js';

// 保存するテンソルの名前と形。この順に、重み Net.p の並びがそのまま入る
const TENSORS = [['w1', [H, IN]], ['b1', [H]], ['w2', [OUT, H]], ['b2', [OUT]], ['wf', [OUT, NF]]];
// 形の要素数
const count = (shape) => shape.reduce((a, b) => a * b, 1);

// net：Net。meta：文字列の組（名前・試合数など）。戻り値：Uint8Array
export function toSafetensors(net, meta = {}) {
  const header = { __metadata__: { app: 'dicegame-nn', version: '2', ...Object.fromEntries(Object.entries(meta).map(([k, v]) => [k, String(v)])) } };
  let off = 0;
  for (const [name, shape] of TENSORS) { const n = count(shape) * 4; header[name] = { dtype: 'F32', shape, data_offsets: [off, off + n] }; off += n; }
  const raw = new TextEncoder().encode(JSON.stringify(header)), hb = new Uint8Array(raw.length + ((8 - (raw.length % 8)) % 8)).fill(0x20);   // 空白で埋めて、データの始まりを 8 バイトに揃える
  hb.set(raw);
  const out = new Uint8Array(8 + hb.length + off), dv = new DataView(out.buffer);
  dv.setBigUint64(0, BigInt(hb.length), true);
  out.set(hb, 8);
  let p = 8 + hb.length, k = 0;
  for (const [, shape] of TENSORS) { for (let i = 0, n = count(shape); i < n; i++, k++, p += 4) dv.setFloat32(p, net.p[k], true); }
  return out;
}

// 始めの8バイトがヘッダの長さ、続いてヘッダ（JSON）、その後ろに数が並ぶ。戻り値：[ヘッダ, 数の始まる位置]
function readHeader(bytes, dv) {
  const hl = Number(dv.getBigUint64(0, true));
  if (!(hl > 0) || 8 + hl > bytes.length) throw new Error('safetensors のファイルではありません');
  try { return [JSON.parse(new TextDecoder().decode(bytes.subarray(8, 8 + hl))), 8 + hl]; } catch (e) { throw new Error('safetensors のヘッダを読めません'); }
}
// テンソルの説明 t が、このゲームの name・shape と合うかを確かめる。room：数の部分の長さ（バイト）
function checkTensor(t, name, shape, room) {
  if (!t) throw new Error(`テンソル ${name} がありません`);
  if (t.dtype !== 'F32') throw new Error(`${name} は float32 ではありません`);
  if (t.shape.length !== shape.length || t.shape.some((v, i) => v !== shape[i])) throw new Error(`${name} の形が違います（この CPU は ${shape.join('×')}、ファイルは ${t.shape.join('×')}）`);
  const [a, b] = t.data_offsets;
  if (b - a !== count(shape) * 4 || b > room) throw new Error(`${name} のデータが足りません`);
}
// bytes：Uint8Array。戻り値：{ net, meta }。形が合わない・壊れているときは Error（日本語の理由つき）
export function fromSafetensors(bytes) {
  if (!(bytes instanceof Uint8Array) || bytes.length < 16) throw new Error('ファイルが小さすぎます');
  const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength), [header, base] = readHeader(bytes, dv);
  const p = new Float32Array(TENSORS.reduce((a, [, s]) => a + count(s), 0));
  let k = 0;
  for (const [name, shape] of TENSORS) {
    const t = header[name]; checkTensor(t, name, shape, bytes.length - base);
    for (let i = 0, n = count(shape), at = base + t.data_offsets[0]; i < n; i++) p[k++] = dv.getFloat32(at + i * 4, true);
  }
  // 壊れた値が1つでもあると、CPU の動きがおかしくなる
  if (!p.every(Number.isFinite)) throw new Error('数でない値が入っています');
  return { net: new Net(p), meta: header.__metadata__ || {} };
}

// ブラウザの保存場所（localStorage）に入れる形：safetensors を base64 の文字列にしたもの
export const netToB64 = (net) => bytesToB64(toSafetensors(net));
export const netFromB64 = (str) => fromSafetensors(b64ToBytes(str)).net; // base64 の文字列から重みを作る
