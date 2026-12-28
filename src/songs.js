// 曲を作る部分（メロディとリズムの自動作成）。曲のデータは data/songs.js、音を鳴らす部分（Web Audio）は audio.js
import { MELODY, RHYTHM, SONG_SECS } from './data/songs.js';

// 種つきの乱数（mulberry32）。曲の自動作成が、同じ曲定義から毎回同じ曲になるようにする
function mulberry32(a) {
  return function () {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
// MIDI 音番号 → 周波数（A4 = 69 = 440Hz）
export const mtof = (m) => 440 * Math.pow(2, (m - 69) / 12);
// 周波数 → MIDI 音番号（半端な高さなら小数）
export const ftom = (f) => 69 + 12 * Math.log2(f / 440);

// ---------------------------------------------------------------------------
// 自動作曲
// ---------------------------------------------------------------------------
// 1小節のリズム [{ s 始まり, len 長さ }…]（16分音符の数で）を作る。spb：1小節の 16 分音符の数、density：音の多さ、cadence：曲の終わりの小節か
function genRhythm(rng, spb, density, cadence) {
  const on = [];
  // 曲の終わりの小節は、少なく打って最後の音を伸ばす
  if (cadence) {
    on.push(0); if (rng() < RHYTHM.endBeat) on.push(4); on.push(8);
  } else {
    for (let s = 0; s < spb; s++) {
      // 拍の頭ほど鳴りやすい
      const p = (s % 4 === 0 ? RHYTHM.beat : s % 2 === 0 ? RHYTHM.half : RHYTHM.quarter) * density * RHYTHM.scale;
      if (s === 0 || rng() < p) on.push(s);
    }
  }
  // 音の長さは次の音まで（長くて RHYTHM.longest）。ときどき1つ短くして切る
  return on.map((s, i) => {
    const gap = (on[i + 1] ?? spb) - s;
    return { s, len: cadence && i === on.length - 1 ? spb - s : Math.max(1, Math.min(RHYTHM.longest, gap - (rng() < RHYTHM.cut && gap > 1 ? 1 : 0))) };
  });
}

// 和音 c の根音（3オクターブ）のうち、cur にいちばん近いもの
function nearestRoot(c, cur) {
  let best = c + 7, bd = 99;
  for (const cand of [c, c + 7, c + 14]) if (Math.abs(cand - cur) < bd) { bd = Math.abs(cand - cur); best = cand; }
  return best;
}
// 和音 c の音（根音・3度・5度の3オクターブ）から、cur に近い1番目か2番目を選ぶ
function chordTone(rng, c, cur) {
  const tones = [];
  for (const o of [0, 7, 14]) for (const t of [0, 2, 4]) tones.push(c + t + o);
  tones.sort((a, b) => Math.abs(a - cur) - Math.abs(b - cur));
  return tones[rng() < MELODY.nearest ? 0 : 1];
}
// 五音音階の曲では、4番目と7番目の音をとなりへずらす
function toPenta(rng, d) {
  const m = ((d % 7) + 7) % 7;
  return m === 3 || m === 6 ? d + (rng() < 0.5 ? 1 : -1) : d;
}
// 旋律を作る：コード進行に合わせて、density の濃さで音を並べる（penta が true なら五音音階で、外れにくくする）
function genMelody(rng, chords, spb, density, penta) {
  // cur は今の高さ。音階の何番目か（7 で1オクターブ）
  const notes = [];
  let cur = 7 + chords[0];
  // 2つのリズムを交互に使うと、歌のように聞こえる
  const rA = genRhythm(rng, spb, density), rB = genRhythm(rng, spb, density);
  chords.forEach((c, b) => {
    // 最後の小節だけは、終わりらしいリズムにする
    const last = b === chords.length - 1, rhythm = last ? genRhythm(rng, spb, density, true) : b % 2 === 0 ? rA : rB;
    rhythm.forEach((r, i) => {
      // 最後の音は和音の根音へ。拍の頭（と、ときどき）は和音の音から近いもの。ほかはとなりの音へ歩かせる
      if (last && i === rhythm.length - 1) cur = nearestRoot(c, cur);
      else if (r.s % 4 === 0 || rng() < MELODY.chordRate) cur = chordTone(rng, c, cur);
      else cur += MELODY.steps[Math.floor(rng() * MELODY.steps.length)];
      // 高すぎ・低すぎを防ぐ
      cur = Math.max(MELODY.range[0], Math.min(MELODY.range[1], penta ? toPenta(rng, cur) : cur));
      notes.push({ s: b * spb + r.s, len: r.len, deg: cur });
    });
  });
  return notes;
}

// 曲の定義（調・テンポ・コード進行・音色）から、メロディ・ピアノ・コード・ベース・ドラムの各声部の音の並びを作る
export function genSong(def) {
  // 種が同じなら、いつも同じ曲になる
  const rng = mulberry32(def.seed * 7919);
  const spb = (def.beats || 4) * 4; // 1小節の 16 分音符の数
  // 4小節の1区切り：コード進行 prog と、始まる位置から引ける旋律
  const sec = (prog) => {
    const mel = genMelody(rng, prog, spb, def.density, def.penta);
    const map = new Map();
    for (const n of mel) map.set(n.s, n);
    return { chords: prog, mel: map };
  };
  // C：B と同じ流れの和音に、別の旋律をつけた変化形（周ごとに B と入れ替える）
  return { spb, A: sec(def.A), B: sec(def.B), C: sec([def.B[0], def.A[1], def.B[2], def.B[3]]), order: ['A', 'A2', 'B', 'A'] };
}

// 1曲を何周するか：短くても SONG_SECS 秒になるように
export function loopsFor(def, gen) {
  const loopSec = gen.spb * 4 * gen.order.length * (60 / def.bpm / 4);
  return Math.max(2, Math.ceil(SONG_SECS / loopSec));
}
