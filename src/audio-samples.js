// 録音のファイルを取ってきて、音にする（楽器・太鼓・効果音・ピアノ）。ファイルは1回だけ取りに行き、音の道を作り直すたびにその ctx で音にする
import { PIANO_SMP } from './data/sounds.js';

// 録音を使えるか（Node のテストや、古いブラウザでは使えない）
export const canLoad = (ctx) => typeof fetch === 'function' && !!ctx.decodeAudioData;
const dirUrl = (dir) => new URL(`../assets/${dir}/`, import.meta.url); // assets の中のフォルダの場所
// ファイル names を全部取ってくる（1つでも無ければ失敗）
const fetchAll = (base, names) => Promise.all(names.map((n) => fetch(new URL(n, base)).then((r) => { if (!r.ok) throw new Error(n); return r.arrayBuffer(); })));
// 古い Safari は約束（Promise）を返さず、関数で知らせるので、両方に対応する。元のデータは使うと空になるため写しを渡す
const decode = (ctx, b) => new Promise((ok, ng) => { const p = ctx.decodeAudioData(b.slice(0), ok, ng); if (p && p.catch) p.catch(ng); });
// 1回だけ取りに行く（失敗したら、次に呼ばれた時にまた取りに行く）
function once(load) {
  let p = null;
  return () => { if (!p) { p = load(); p.catch(() => { p = null; }); } return p; };
}
// 高さ midi にいちばん近い録音
export function nearest(list, midi) {
  // 高さの差がいちばん小さい音を探す
  let best = list[0];
  for (const x of list) if (Math.abs(x.midi - midi) < Math.abs(best.midi - midi)) best = x;
  return best;
}

// 一覧（manifest.json）を読み、載っている録音を全部取ってくる
async function fetchSet(dir) {
  // manifest.json に、音の名前とファイルの対応が書いてある
  const base = dirUrl(dir), man = await (await fetch(new URL('manifest.json', base))).json();
  const names = [...Object.values(man.inst).flat(), ...Object.values(man.drums || {}), ...Object.values(man.se || {})].map((x) => x.file);
  const bufs = await fetchAll(base, names);
  return { man, files: Object.fromEntries(names.map((n, i) => [n, bufs[i]])) };
}
const instFiles = once(() => Promise.all([fetchSet('inst'), fetchSet('se')])); // BGM の楽器（assets/inst/）と効果音（assets/se/）
// BGM と効果音のピアノ（assets/piano/）
const pianoFiles = once(() => fetchAll(dirUrl('piano'), PIANO_SMP.map(([name]) => name + '.mp3')));

// 音程のある楽器：高さと大きさ（対数）の直線に合わせて、録音ごとのばらつきだけを消す
async function decodeInst(ctx, rows, files) {
  // 実測した音量（rms）は音の高さごとにばらつくので、直線を当てはめて「その高さならこのくらい」を求め、ずれを gain で打ち消す
  const xs = rows.map((r) => r.midi), ys = rows.map((r) => Math.log(r.rms)), n = rows.length;
  const mx = xs.reduce((a, b) => a + b, 0) / n, my = ys.reduce((a, b) => a + b, 0) / n;
  // b は直線の傾き（最小二乗法）
  const sxx = xs.reduce((a, x) => a + (x - mx) ** 2, 0), b = sxx ? xs.reduce((a, x, i) => a + (x - mx) * (ys[i] - my), 0) / sxx : 0;
  const list = await Promise.all(rows.map(async (r) => ({ midi: r.midi, buf: await decode(ctx, files[r.file]), gain: Math.exp(my + b * (r.midi - mx)) / r.rms / Math.exp(my) })));
  return { list, lo: xs[0], hi: xs[n - 1] };
}
const DRUM_SETS = { kick: ['kick1', 'kick2'], snare: ['snare1', 'snare2'], rim: ['rim'], hat: ['hat1', 'hat2', 'hat3'], ohat: ['ohat'], crash: ['crash'] }; // 太鼓の名前 → 使う音（複数あれば叩くたびに選ぶ）
// 楽器・太鼓・効果音の録音を読む { inst, drums, se }
export async function loadInstruments(ctx) {
  const sets = await instFiles(), [I, E] = sets, inst = {}, drums = {}, se = {};
  for (const { man, files } of sets) for (const [k, rows] of Object.entries(man.inst)) inst[k] = await decodeInst(ctx, rows, files);
  for (const [k, ids] of Object.entries(DRUM_SETS)) { // 同じ太鼓の録音は、1つ目と同じ大きさにそろえる
    const D = I.man.drums, ref = D[ids[0]].rms;
    drums[k] = await Promise.all(ids.map(async (id) => ({ buf: await decode(ctx, I.files[D[id].file]), gain: ref / D[id].rms })));
  }
  // 効果音の録音は、どれも同じくらいの大きさ（2乗平均 0.1）になる倍率をつけておく
  for (const [k, x] of Object.entries(E.man.se)) se[k] = { buf: await decode(ctx, E.files[x.file]), gain: 0.1 / x.rms };
  return { inst, drums, se };
}
// ピアノの録音を読む [{ midi, buf, gain }…]
export async function loadPianoList(ctx) {
  const bufs = await Promise.all((await pianoFiles()).map((b) => decode(ctx, b)));
  return bufs.map((buf, i) => ({ buf, midi: PIANO_SMP[i][1], gain: PIANO_SMP[i][2] }));
}
