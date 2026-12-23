// 曲のデータと、曲を作る部分（音階・ドラム・メロディとリズムの自動作成）。音を鳴らす部分（Web Audio）は audio.js

export const MODES = {
  major: [0, 2, 4, 5, 7, 9, 11],
  minor: [0, 2, 3, 5, 7, 8, 10],
  dorian: [0, 2, 3, 5, 7, 9, 10],
  mixolydian: [0, 2, 4, 5, 7, 9, 10],
  lydian: [0, 2, 4, 6, 7, 9, 11],
  harmonic: [0, 2, 3, 5, 7, 8, 11],
};

// ドラムパターン（1小節のステップ数ぶん。x=鳴らす）
export const DRUMS = {
  pop: { k: 'x.......x.x.....', s: '....x.......x...', h: 'x.x.x.x.x.x.x.x.' },
  march: { k: 'x...x...x...x...', s: '....x..x....x.xx', h: '..x...x...x...x.' },
  four: { k: 'x...x...x...x...', s: '....x.......x...', h: '..o...o...o...o.' },
  shuffle: { k: 'x.....x.x.......', s: '....x.......x...', h: 'x.xx.xx.xx.xx.x.' },
  bossa: { k: 'x..x..x.x..x..x.', s: '..x..x....x..x..', h: 'x.x.x.x.x.x.x.x.' },
  rush: { k: 'x.x.x.x.x.x.x.x.', s: '....x.......x...', h: 'xxxxxxxxxxxxxxxx' },
  half: { k: 'x.........x.....', s: '........x.......', h: 'x...x...x...x...' },
  festival: { k: 'x..x..x.x..x....', s: '....x.......x.x.', h: 'x.x.x.x.x.x.x.x.' },
  waltz: { k: 'x...........', s: '....x...x...', h: 'x.x.x.x.x.x.' },
  none: { k: '', s: '', h: '' },
};

// 曲データ（すべてこのゲームのためのオリジナル。パラメータから自動作曲する）
export const SONGS = [
  { title: 'はじまりの草原', bpm: 112, key: 60, mode: 'major', A: [0, 4, 5, 3], B: [3, 4, 2, 5], lead: 'square', bass: 'pop', drums: 'pop', arp: true, pad: true, seed: 11, density: 0.75 },
  { title: 'コロコロ行進曲', bpm: 120, key: 62, mode: 'major', A: [0, 3, 4, 0], B: [5, 3, 1, 4], lead: 'square', bass: 'march', drums: 'march', arp: false, pad: false, seed: 23, density: 0.8 },
  { title: 'モフのおさんぽ', bpm: 100, key: 65, mode: 'mixolydian', A: [0, 6, 3, 0], B: [3, 6, 0, 4], lead: 'triangle', bass: 'walk', drums: 'shuffle', swing: 0.18, arp: false, pad: true, seed: 37, density: 0.65 },
  { title: 'サイコロ・ステップ', bpm: 126, key: 57, mode: 'dorian', A: [0, 3, 0, 6], B: [2, 3, 4, 6], lead: 'sawtooth', bass: 'root8', drums: 'four', arp: true, pad: true, seed: 41, density: 0.7 },
  { title: 'ひだまりの午後', bpm: 92, key: 67, mode: 'lydian', A: [0, 1, 0, 4], B: [5, 1, 3, 4], lead: 'bell', bass: 'long', drums: 'bossa', arp: true, pad: true, seed: 53, density: 0.55 },
  { title: 'よるのダイス工場', bpm: 118, key: 57, mode: 'minor', A: [0, 5, 6, 4], B: [3, 0, 6, 4], lead: 'square', bass: 'root8', drums: 'four', arp: true, pad: true, seed: 67, density: 0.7 },
  { title: 'くもの上のワルツ', bpm: 138, key: 65, mode: 'major', A: [0, 3, 4, 0], B: [5, 1, 4, 0], lead: 'bell', bass: 'waltz', drums: 'waltz', beats: 3, arp: false, pad: true, seed: 71, density: 0.7 },
  { title: 'チェイン・ラッシュ', bpm: 150, key: 64, mode: 'minor', A: [0, 6, 5, 6], B: [3, 4, 0, 4], lead: 'sawtooth', bass: 'root8', drums: 'rush', arp: true, pad: false, seed: 83, density: 0.85 },
  { title: 'ころがる虹', bpm: 132, key: 64, mode: 'major', A: [0, 5, 3, 4], B: [1, 4, 0, 5], lead: 'square', bass: 'pop', drums: 'pop', arp: true, pad: true, seed: 97, density: 0.8 },
  { title: 'しずかな湖', bpm: 76, key: 62, mode: 'major', A: [0, 2, 3, 0], B: [5, 3, 1, 4], lead: 'sine', bass: 'long', drums: 'none', arp: true, pad: true, seed: 101, density: 0.45 },
  { title: 'からくり時計', bpm: 110, key: 60, mode: 'harmonic', A: [0, 3, 4, 0], B: [5, 1, 4, 4], lead: 'bell', bass: 'march', drums: 'march', arp: true, pad: false, seed: 113, density: 0.75 },
  { title: 'おまつりサイコロ', bpm: 128, key: 62, mode: 'major', A: [0, 0, 3, 4], B: [5, 3, 4, 0], lead: 'square', bass: 'root8', drums: 'festival', penta: true, arp: false, pad: false, seed: 127, density: 0.85 },
  { title: 'ほしふる平原', bpm: 96, key: 66, mode: 'lydian', A: [0, 1, 5, 4], B: [3, 1, 0, 4], lead: 'triangle', bass: 'long', drums: 'half', arp: true, pad: true, seed: 131, density: 0.55 },
  { title: 'いそげ！モフ', bpm: 160, key: 67, mode: 'major', A: [0, 4, 3, 4], B: [5, 4, 3, 4], lead: 'square', bass: 'root8', drums: 'rush', arp: false, pad: false, seed: 149, density: 0.9 },
  { title: 'ゆきのダイス', bpm: 88, key: 62, mode: 'minor', A: [0, 5, 2, 6], B: [3, 0, 3, 4], lead: 'bell', bass: 'long', drums: 'half', arp: true, pad: true, seed: 151, density: 0.5 },
  { title: 'ジャングル・ロール', bpm: 116, key: 59, mode: 'dorian', A: [0, 3, 0, 3], B: [6, 3, 4, 6], lead: 'triangle', bass: 'walk', drums: 'bossa', penta: true, arp: false, pad: true, seed: 163, density: 0.7 },
  { title: 'ネオン・キューブ', bpm: 124, key: 56, mode: 'minor', A: [0, 0, 5, 6], B: [3, 3, 4, 4], lead: 'sawtooth', bass: 'root8', drums: 'four', arp: true, pad: true, seed: 173, density: 0.7 },
  { title: 'さばくの蜃気楼', bpm: 104, key: 62, mode: 'harmonic', A: [0, 1, 0, 4], B: [5, 4, 1, 4], lead: 'sawtooth', bass: 'pop', drums: 'shuffle', swing: 0.12, arp: false, pad: true, seed: 181, density: 0.65 },
  { title: 'ちいさな冒険', bpm: 108, key: 65, mode: 'mixolydian', A: [0, 6, 0, 3], B: [4, 3, 6, 0], lead: 'square', bass: 'pop', drums: 'pop', arp: true, pad: false, seed: 191, density: 0.75 },
  { title: 'フィナーレ・ファンファーレ', bpm: 138, key: 60, mode: 'major', A: [0, 3, 4, 0], B: [3, 4, 5, 4], lead: 'sawtooth', bass: 'march', drums: 'march', arp: true, pad: true, seed: 199, density: 0.8 },
];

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

// ---------------------------------------------------------------------------
// 自動作曲
// ---------------------------------------------------------------------------
function genRhythm(rng, spb, density, cadence) {
  const on = [];
  if (cadence) {
    on.push(0); if (rng() < 0.6) on.push(spb === 12 ? 4 : 4); on.push(spb === 12 ? 8 : 8);
  } else {
    for (let s = 0; s < spb; s++) {
      const p = (s % 4 === 0 ? 0.85 : s % 2 === 0 ? 0.5 : 0.2) * density * 1.25;
      if (s === 0 || rng() < p) on.push(s);
    }
  }
  return on.map((s, i) => {
    const gap = (on[i + 1] ?? spb) - s;
    return { s, len: cadence && i === on.length - 1 ? spb - s : Math.max(1, Math.min(6, gap - (rng() < 0.25 && gap > 1 ? 1 : 0))) };
  });
}

// 旋律を作る：コード進行に合わせて、density の濃さで音を並べる（penta が true なら五音音階で、外れにくくする）
function genMelody(rng, chords, spb, density, penta) {
  const notes = [];
  let cur = 7 + chords[0];
  const rA = genRhythm(rng, spb, density), rB = genRhythm(rng, spb, density);
  const fix = (d) => {
    if (!penta) return d;
    const m = ((d % 7) + 7) % 7;
    return m === 3 || m === 6 ? d + (rng() < 0.5 ? 1 : -1) : d;
  };
  for (let b = 0; b < chords.length; b++) {
    const last = b === chords.length - 1;
    const rhythm = last ? genRhythm(rng, spb, density, true) : b % 2 === 0 ? rA : rB;
    const c = chords[b];
    rhythm.forEach((r, i) => {
      const strong = r.s % 4 === 0;
      if (last && i === rhythm.length - 1) {
        // 終止は和音の根音へ
        let best = c + 7, bd = 99;
        for (const cand of [c, c + 7, c + 14]) if (Math.abs(cand - cur) < bd) { bd = Math.abs(cand - cur); best = cand; }
        cur = best;
      } else if (strong || rng() < 0.35) {
        const tones = [];
        for (const o of [0, 7, 14]) for (const t of [0, 2, 4]) tones.push(c + t + o);
        tones.sort((a, b2) => Math.abs(a - cur) - Math.abs(b2 - cur));
        cur = tones[rng() < 0.6 ? 0 : 1];
      } else {
        const steps = [-2, -1, -1, 1, 1, 2];
        cur += steps[Math.floor(rng() * steps.length)];
      }
      cur = Math.max(3, Math.min(14, fix(cur)));
      notes.push({ s: b * spb + r.s, len: r.len, deg: cur });
    });
  }
  return notes;
}

// 曲の定義（調・テンポ・コード進行・音色）から、メロディ・ピアノ・コード・ベース・ドラムの各声部の音の並びを作る
export function genSong(def) {
  const rng = mulberry32(def.seed * 7919);
  const spb = (def.beats || 4) * 4;
  const sec = (prog) => {
    const mel = genMelody(rng, prog, spb, def.density, def.penta);
    const map = new Map();
    for (const n of mel) map.set(n.s, n);
    return { chords: prog, mel: map };
  };
  // C：B と同じ流れの和音に、別の旋律をつけた変化形（周ごとに B と入れ替える）
  return { spb, A: sec(def.A), B: sec(def.B), C: sec([def.B[0], def.A[1], def.B[2], def.B[3]]), order: ['A', 'A2', 'B', 'A'] };
}

// 1曲を何周するか：短くても3分になるように
export function loopsFor(def, gen) {
  const loopSec = gen.spb * 4 * gen.order.length * (60 / def.bpm / 4);
  return Math.max(2, Math.ceil(180 / loopSec));
}
export const PARTS = ['melody', 'piano', 'chords', 'bass', 'drums'];
export const PART_NAMES = { melody: 'メロディ', piano: 'ピアノ', chords: '伴奏の和音', bass: 'ベース', drums: 'ドラム' };
