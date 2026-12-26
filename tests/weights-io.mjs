// 重みの書き出し・読み込み（safetensors）：往復で値が変わらないこと・壊れたファイルを断ること・ヘッダが仕様どおりであることを確かめる
import { Net } from '../src/game/nn-net.js';
import { fromSafetensors, netFromB64, netToB64, toSafetensors } from '../src/game/weights-io.js';

let fails = 0;
// 1項目の合否を表示して、失敗を数える
const check = (ok, msg) => { if (!ok) fails++; console.log(`${ok ? 'OK' : 'NG'}  ${msg}`); };
const net = Net.random();
const bytes = toSafetensors(net, { name: 'テスト', games: 123, updates: 7, phase: 'self' });
const dv = new DataView(bytes.buffer), hl = Number(dv.getBigUint64(0, true));
const header = JSON.parse(new TextDecoder().decode(bytes.subarray(8, 8 + hl)));
check((8 + hl) % 8 === 0, 'データの始まりが 8 バイトの区切りに揃っている');
check(header.w1.dtype === 'F32' && header.w1.shape.join() === '32,499' && header.w2.shape.join() === '32,32' && header.wf.shape.join() === '32,5', 'テンソルの名前・形・型が仕様どおり');
check(header.__metadata__.name === 'テスト' && header.__metadata__.games === '123', '付帯情報（名前・試合数）が文字列で入っている');
const back = fromSafetensors(bytes);
check(back.net.p.length === net.p.length && back.net.p.every((v, i) => v === net.p[i]), '往復して全部の重みが同じ');
check(back.meta.updates === '7' && back.meta.phase === 'self', '付帯情報が戻る');
const b64 = netFromB64(netToB64(net));
check(b64.p.every((v, i) => v === net.p[i]), '保存用の文字列（base64）にしても全部の重みが同じ（丸めなし）');
// 壊れた入力 f を読ませて、エラーになれば成功とする
const bad = (f, msg) => { try { f(); check(false, msg); } catch (e) { check(true, `${msg}（${e.message}）`); } };
bad(() => fromSafetensors(bytes.subarray(0, 100)), '途中で切れたファイルを断る');
bad(() => fromSafetensors(new Uint8Array(64)), '別の種類のファイルを断る');
const h2 = JSON.parse(JSON.stringify(header)); h2.w1.shape = [16, 499];
const j2 = new TextEncoder().encode(JSON.stringify(h2)), o2 = new Uint8Array(8 + j2.length + bytes.length - 8 - hl); new DataView(o2.buffer).setBigUint64(0, BigInt(j2.length), true); o2.set(j2, 8); o2.set(bytes.subarray(8 + hl), 8 + j2.length);
bad(() => fromSafetensors(o2), '形の違う重みを断る');
console.log(JSON.stringify({ test: 'weights-io', fails }));
process.exit(fails ? 1 : 0);
