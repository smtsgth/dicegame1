// 効果音と BGM（WebAudio でその場で合成するオリジナル曲 20 曲）

const MODES = {
  major: [0, 2, 4, 5, 7, 9, 11],
  minor: [0, 2, 3, 5, 7, 8, 10],
  dorian: [0, 2, 3, 5, 7, 9, 10],
  mixolydian: [0, 2, 4, 5, 7, 9, 10],
  lydian: [0, 2, 4, 6, 7, 9, 11],
  harmonic: [0, 2, 3, 5, 7, 8, 11],
};

// ドラムパターン（1小節のステップ数ぶん。x=鳴らす）
const DRUMS = {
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

function mulberry32(a) {
  return function () {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const mtof = (m) => 440 * Math.pow(2, (m - 69) / 12);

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

function genSong(def) {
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
function loopsFor(def, gen) {
  const loopSec = gen.spb * 4 * gen.order.length * (60 / def.bpm / 4);
  return Math.max(2, Math.ceil(180 / loopSec));
}
export const PARTS = ['melody', 'piano', 'chords', 'bass', 'drums'];
export const PART_NAMES = { melody: 'メロディ', piano: 'ピアノ', chords: '伴奏の和音', bass: 'ベース', drums: 'ドラム' };
// 曲ごとの声部のつり合い（実際に鳴らして測った音量から決めた倍率。1＝そのまま）
// 目安：メロディが一番前、ベースとドラムがその下、伴奏の和音（弦・オルガン・ホルン）とピアノは後ろで支える（曲の始め14秒を書き出して測定）
const SONG_MIX = [
  {melody: 1.76, piano: 1.07, chords: 1.15, bass: 0.7, drums: 0.85}, // 0 はじまりの草原
  {melody: 1.83, piano: 1.3, chords: 1.73, bass: 0.69, drums: 0.7}, // 1 コロコロ行進曲
  {melody: 1.68, piano: 1.3, chords: 1.08, bass: 0.78, drums: 0.85}, // 2 モフのおさんぽ
  {melody: 2.58, piano: 1, chords: 1.24, bass: 0.77, drums: 0.68}, // 3 サイコロ・ステップ
  {melody: 2.37, piano: 1.19, chords: 1.11, bass: 0.94, drums: 0.65}, // 4 ひだまりの午後
  {melody: 1.66, piano: 1.06, chords: 1.13, bass: 0.76, drums: 0.69}, // 5 よるのダイス工場
  {melody: 1.7, piano: 1.3, chords: 1.24, bass: 0.89, drums: 1.02}, // 6 くもの上のワルツ
  {melody: 2.75, piano: 1.02, chords: 1.79, bass: 0.77, drums: 0.46}, // 7 チェイン・ラッシュ
  {melody: 1.66, piano: 1.07, chords: 1.12, bass: 0.68, drums: 0.77}, // 8 ころがる虹
  {melody: 1.75, piano: 1.19, chords: 1.08, bass: 0.91, drums: 1.3}, // 9 しずかな湖
  {melody: 1.72, piano: 1.07, chords: 1.73, bass: 0.69, drums: 0.7}, // 10 からくり時計
  {melody: 1.72, piano: 1.3, chords: 1.76, bass: 0.76, drums: 0.61}, // 11 おまつりサイコロ
  {melody: 1.63, piano: 1.17, chords: 1.1, bass: 0.87, drums: 1.08}, // 12 ほしふる平原
  {melody: 1.63, piano: 1.3, chords: 1.81, bass: 0.78, drums: 0.44}, // 13 いそげ！モフ
  {melody: 2.14, piano: 1.19, chords: 1.12, bass: 0.91, drums: 1.15}, // 14 ゆきのダイス
  {melody: 1.7, piano: 1.3, chords: 1.16, bass: 0.74, drums: 0.6}, // 15 ジャングル・ロール
  {melody: 2.57, piano: 1.02, chords: 1.24, bass: 0.76, drums: 0.69}, // 16 ネオン・キューブ
  {melody: 2.56, piano: 1.3, chords: 1.12, bass: 0.7, drums: 0.89}, // 17 さばくの蜃気楼
  {melody: 1.55, piano: 1.13, chords: 1.68, bass: 0.7, drums: 0.85}, // 18 ちいさな冒険
  {melody: 2.82, piano: 1, chords: 1.23, bass: 0.69, drums: 0.65}, // 19 フィナーレ・ファンファーレ
];

function impulse(ctx, secs, decay) {
  const len = Math.floor(ctx.sampleRate * secs);
  const buf = ctx.createBuffer(2, len, ctx.sampleRate);
  for (let ch = 0; ch < 2; ch++) {
    const d = buf.getChannelData(ch);
    for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, decay);
  }
  return buf;
}

// ---------------------------------------------------------------------------
// 同じ効果音を続けて鳴らす最短の間（秒）、0.25 秒の間に鳴らす数の上限、上限を超えても鳴らす大事な音
const SE_GAP = { step: 0.07, roll: 0.06, rollend: 0.05, land: 0.06, jump: 0.08, hop: 0.08, climb: 0.08, spawn: 0.1, push: 0.08, bump: 0.08, match: 0.08, chain: 0.12, one: 0.12 };
const SE_MAX = 5;
const SE_PRIO = { over: 1, win: 1, ui: 1, chain: 1, one: 1 };

// ピアノの録音（名前、MIDI の音の高さ、大きさの補正）。補正は録音ごとの大きさのばらつきをならし、
// 高い音ほど小さくなる本物の傾き（1オクターブで約 -4.5dB）を半分だけ残す値（鳴り始め 0.5 秒の左右それぞれの大きさから計算。
// この録音は2本のマイクで左右の位相がずれているので、左右を混ぜずに測る）
const PIANO_SMP = [
  ['C4', 60, 1.144], ['Ds4', 63, 1.362], ['Fs4', 66, 1.152], ['A4', 69, 0.956], ['C5', 72, 0.914], ['Ds5', 75, 0.955], ['Fs5', 78, 0.691], ['A5', 81, 0.987],
  ['C6', 84, 1.150], ['Ds6', 87, 0.574], ['Fs6', 90, 0.960], ['A6', 93, 0.888], ['C7', 96, 0.924], ['Ds7', 99, 1.254], ['Fs7', 102, 1.062], ['A7', 105, 1.415],
].map(([n, m, g]) => [n, m, g * Math.pow(10, (2.27 / 20) * (m - 86) / 12)]);
const PIANO_ONSET = 0.008; // 録音の頭の無音（約 0.01〜0.015 秒）を飛ばして、叩いた瞬間から鳴らす
const PIANO_GAIN = 0.49; // 合成のピアノと同じくらいの大きさにする

// 録音の楽器の鳴らし方（合成の音と録音を同じ条件で鳴らして測った値）：
//   gain＝合成の音と同じくらいの大きさにする倍率、tilt と mid＝高さによる大きさの傾き（1オクターブあたりの dB。mid の高さで gain ちょうど）。
//   録音そのものの「高い音ほど小さい（大きい）」傾きを半分だけ残し、曲の中のつり合いが大きく崩れないようにしてある。
//   rel＝鳴らし終わりに消える速さ（秒。0＝自然に消えるまで鳴らす）
const INST_PLAY = {
  ebass: { gain: 0.4816, tilt: -0.87, mid: 50, rel: 0.06 }, ubass: { gain: 0.4743, tilt: 1.77, mid: 48, rel: 0.08 },
  strings: { gain: 0.0149, tilt: 2.17, mid: 71, rel: 0.18 }, organ: { gain: 0.0156, tilt: -0.52, mid: 71, rel: 0.08 },
  horn: { gain: 0.0165, tilt: -3.28, mid: 67, rel: 0.12 }, flute: { gain: 0.0103, tilt: -3.67, mid: 88, rel: 0.08 },
  piccolo: { gain: 0.0184, tilt: -3.1, mid: 90, rel: 0.06 }, marimba: { gain: 0.0249, tilt: 1.09, mid: 78, rel: 0 },
};
// 録音の効果音の大きさ（合成の効果音と同じ条件で鳴らして、同じくらいの大きさになるよう測った値）
const SE_LV = { step: 0.064, roll: 0.185, rollend: 0.114, climb: 0.079, jump: 0.086, hop: 0.103, land: 0.240, push: 0.041, spawn: 0.281, bump: 0.040, match: 0.106, one: 0.093, chain: 0.114, over: 0.209, win: 0.095, ui: 0.074 };
const CHORDS_TRIM = 0.42;
// メロディの高い音を控えめにする：LEAD_HI_FROM（MIDI）より上を 1オクターブにつき LEAD_HI_DB dB、LEAD_HI_TO まで
const LEAD_HI_FROM = 88, LEAD_HI_TO = 104, LEAD_HI_DB = -5;
const DRUM_GAIN = { kick: 2.158, snare: 1.074, rim: 0.71, hat: 0.896, ohat: 2.214, crash: 1.846 };

export class AudioSys {
  constructor() {
    this.ctx = null;
    this.bgmVol = 0.5; this.seVol = 0.8; this.muted = false;
    this.song = -1; this.timer = null; this.onSongChange = null; this.onSongEnd = null;
    this.loops = 2; this.trans = 0;
    this.stat = { late: 0, skipped: 0, minLead: 1 }; // 計測用（テストから見る）
    this.lookahead = 1.0; // 1秒先まで予約（画面の処理が重くても途切れない。止める時は曲ごとの音量を絞る）
    this.partVol = { melody: 1, piano: 1, chords: 1, bass: 1, drums: 1 };
  }

  init() {
    if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume(); return; }
    const C = window.AudioContext || window.webkitAudioContext;
    if (!C) return;
    // 音の処理にゆとりを持たせる（0.05 秒の余裕：重い瞬間でも音が途切れにくい。効果音の遅れは気にならない程度）
    let ctx; try { ctx = new C({ latencyHint: 0.05 }); } catch (e) { ctx = new C(); }
    this._build((this.ctx = ctx));
  }

  // 音の通り道を作る（テストではオフラインの ctx にも作って、曲を書き出して音量を測る）
  _build(ctx) {
    this.ctx = ctx;
    // フィルタの設定値を動かすとき、1サンプルごとではなく128サンプルごとに計算する（音は変わらず、処理がとても軽くなる）
    if (!ctx._kRate) {
      const mk = ctx.createBiquadFilter.bind(ctx);
      ctx.createBiquadFilter = () => {
        const f = mk();
        for (const prm of [f.frequency, f.Q, f.gain, f.detune]) { try { prm.automationRate = 'k-rate'; } catch (e) { /* 古いブラウザ */ } }
        return f;
      };
      ctx._kRate = true;
    }
    this.master = ctx.createGain();
    // BGM と効果音は別々に音量をならしてから混ぜる（効果音が鳴っても BGM が押し下げられないように）
    const comp = (this.bgmComp = ctx.createDynamicsCompressor());
    comp.threshold.value = -16; comp.ratio.value = 4; comp.attack.value = 0.005; comp.release.value = 0.2;
    const seComp = (this.seComp = ctx.createDynamicsCompressor());
    seComp.threshold.value = -14; seComp.ratio.value = 4; seComp.attack.value = 0.003; seComp.release.value = 0.15;
    // 音割れ防止：最後にリミッター（合わせた音が上限近くになった時だけ抑える）と、念のためのやわらかいクリップ
    const lim = (this.lim = ctx.createDynamicsCompressor());
    lim.threshold.value = -2; lim.knee.value = 0; lim.ratio.value = 20; lim.attack.value = 0.002; lim.release.value = 0.15;
    const clip = ctx.createWaveShaper(); const cv = new Float32Array(1025);
    for (let i = 0; i < cv.length; i++) { const x = (i / 512) - 1; cv[i] = Math.tanh(x * 1.2) / Math.tanh(1.2); }
    clip.curve = cv;
    this.master.connect(lim).connect(clip).connect(ctx.destination);
    this.bgmIn = ctx.createGain(); this.bgmIn.gain.value = 1.2; this.bgmIn.connect(comp).connect(this.master);
    // 効果音だけの天井：効果音がいくら重なっても、ここで頭打ちにして BGM 側のリミッターを動かさない
    // （圧縮器は自動で音を持ち上げてしまうので、波形の形で天井を作る：小さい音はそのまま、大きい音だけ丸める）
    const seLim = (this.seLim = ctx.createWaveShaper()); const sc = new Float32Array(2049), CEIL = 0.32, KNEE = 0.2;
    for (let i = 0; i < sc.length; i++) { const x = (i / 1024) - 1, ax = Math.abs(x); sc[i] = Math.sign(x) * (ax <= KNEE ? ax : KNEE + (CEIL - KNEE) * Math.tanh((ax - KNEE) / (CEIL - KNEE))); }
    seLim.curve = sc;
    this.seIn = ctx.createGain(); this.seIn.gain.value = 0.7; this.seIn.connect(seComp).connect(seLim).connect(this.master);

    this.rev = ctx.createConvolver(); this.rev.buffer = impulse(ctx, 2.4, 2.6);
    const revOut = ctx.createGain(); revOut.gain.value = 0.5;
    this.rev.connect(revOut).connect(this.master);

    // 効果音はやわらかく：高い所（5kHz より上）をなだらかに削ってから混ぜる
    this.se = ctx.createGain();
    const seSoft = ctx.createBiquadFilter(); seSoft.type = 'lowpass'; seSoft.frequency.value = 5000; seSoft.Q.value = 0.5;
    this.se.connect(seSoft).connect(this.seIn);
    const seSend = ctx.createGain(); seSend.gain.value = 0.35; this.se.connect(seSend).connect(this.rev);

    this.bgm = ctx.createGain(); this.bgm.connect(this.bgmIn);
    const bgmSend = ctx.createGain(); bgmSend.gain.value = 0.25; this.bgm.connect(bgmSend).connect(this.rev);
    // リード用のディレイ
    this.dly = ctx.createDelay(1.0);
    const fb = ctx.createGain(); fb.gain.value = 0.3;
    const wet = ctx.createGain(); wet.gain.value = 0.22;
    this.dly.connect(fb).connect(this.dly);
    this.dly.connect(wet).connect(this.bgm);
    this.leadBus = ctx.createGain();
    // 声部ごとの音量（曲ごとのつり合い × 設定の音量）
    // 倍音を1つの発振器にまとめる波形の置き場（音を軽くする）、オルガン全体で共有する回転スピーカーの揺れ
    this.waves = {};
    this.rotary = ctx.createOscillator(); this.rotary.frequency.value = 6; this.rotaryAmt = ctx.createGain(); this.rotaryAmt.gain.value = 0.1;
    this.rotary.connect(this.rotaryAmt); this.rotary.start();
    // 弦楽器のビブラート（全部の弦の音で共有して軽く）
    this.strLfo = ctx.createOscillator(); this.strLfo.frequency.value = 5.3; this.strVib = ctx.createGain(); this.strVib.gain.value = 7;
    this.strLfo.connect(this.strVib); this.strLfo.start();
    this.parts = { melody: this.leadBus };
    for (const k of ['drums', 'bass', 'chords', 'piano']) { const g = ctx.createGain(); this.parts[k] = g; }
    this.songGain = null; this._routeSong();

    const nb = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const nd = nb.getChannelData(0);
    for (let i = 0; i < nd.length; i++) nd[i] = Math.random() * 2 - 1;
    this.noiseBuf = nb;
    this._loadPiano(ctx);
    this._loadInst(ctx);
    this.applyVolume();
  }

  applyVolume() {
    if (!this.ctx) return;
    this.master.gain.value = this.muted ? 0 : 1;
    this.se.gain.value = this.seVol;
    this.bgm.gain.value = this.bgmVol * 0.55;
    // 声部の音量：曲ごとのつり合い（SONG_MIX）× 設定（partVol、1＝100%）
    const mix = (this.def && SONG_MIX[this.song]) || {};
    for (const k of PARTS) if (this.parts[k]) this.parts[k].gain.value = (mix[k] ?? 1) * (this.partVol[k] ?? 1);
  }
  setMuted(m) { this.muted = m; this.applyVolume(); }

  // ---- 合成の部品 ----
  tone(dest, f, t, dur, o = {}) {
    const ctx = this.ctx;
    const { type = 'sine', vol = 0.2, a = 0.005, r = 0.06, slide = 0, filt = 0, q = 1, detune = 0, hold = false, vib = 0, fenv = 0, fa = 0.08 } = o;
    const osc = ctx.createOscillator();
    osc.type = type; osc.frequency.setValueAtTime(f, t);
    if (detune) osc.detune.value = detune;
    if (vib && dur > 0.2) {
      // やわらかいビブラート（少し遅れてかかり始める）
      const lfo = ctx.createOscillator(), lg = ctx.createGain();
      lfo.frequency.value = 5.2; lg.gain.setValueAtTime(0, t); lg.gain.linearRampToValueAtTime(vib, t + Math.min(0.3, dur * 0.6));
      lfo.connect(lg).connect(osc.detune); lfo.start(t); lfo.stop(t + dur + 0.05);
    }
    if (slide) osc.frequency.exponentialRampToValueAtTime(slide, t + dur);
    const g = ctx.createGain();
    const at = Math.min(a, dur * 0.5); // 短い音でも立ち上がりが音の長さを越えないように
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(vol, t + at);
    if (hold) {
      g.gain.setValueAtTime(vol, t + Math.max(at, dur - r));
      g.gain.linearRampToValueAtTime(0.0001, t + dur);
    } else {
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    }
    let node = osc;
    if (filt) {
      const bq = ctx.createBiquadFilter(); bq.type = 'lowpass'; bq.Q.value = q;
      if (fenv) {
        // 管楽器のように、吹き始めはこもっていて息が入ると明るく開く
        bq.frequency.setValueAtTime(fenv, t); bq.frequency.linearRampToValueAtTime(filt, t + Math.min(fa, dur * 0.6));
      } else bq.frequency.value = filt;
      osc.connect(bq); node = bq;
    }
    node.connect(g).connect(dest);
    osc.start(t); osc.stop(t + dur + 0.05);
  }
  noise(dest, t, dur, o = {}) {
    const ctx = this.ctx;
    const { vol = 0.2, type = 'highpass', f = 5000, q = 1, sweep = 0 } = o;
    const src = ctx.createBufferSource(); src.buffer = this.noiseBuf;
    const bq = ctx.createBiquadFilter(); bq.type = type; bq.frequency.setValueAtTime(f, t); bq.Q.value = q;
    if (sweep) bq.frequency.exponentialRampToValueAtTime(sweep, t + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(bq).connect(g).connect(dest);
    src.start(t, Math.random() * 0.5); src.stop(t + dur + 0.02);
  }

  // ---- ベース（弦をはじく音） ----
  // エレキベース：はじいた瞬間は明るく、すぐ丸くなる（フィルタが閉じていく）。音量もはじいた後ゆっくり減る
  // upright：ウッドベース（ジャズのウォーキング）。こもった「ボン」という胴鳴りで、減りが早い
  _bass(B, f, t, dur, v, upright = false) {
    // 実際の楽器の録音があればそれで鳴らす（無いときは下の合成の音）
    if (this._smpNote(upright ? 'ubass' : 'ebass', B, f, t, dur, v)) return;
    const ctx = this.ctx, end = t + Math.max(0.08, dur);
    const out = ctx.createGain(), lp = ctx.createBiquadFilter();
    lp.type = 'lowpass'; lp.Q.value = upright ? 0.5 : 0.9;
    const top = Math.min(upright ? 900 : 2600, f * (upright ? 5 : 9)), low = Math.max(160, f * (upright ? 1.8 : 2.6));
    lp.frequency.setValueAtTime(top, t); lp.frequency.setTargetAtTime(low, t + 0.01, upright ? 0.06 : 0.12);
    const peak = v * (upright ? 1.15 : 0.95), sus = peak * (upright ? 0.22 : 0.45);
    out.gain.setValueAtTime(0.0001, t);
    out.gain.linearRampToValueAtTime(peak, t + 0.006);
    out.gain.setTargetAtTime(sus, t + 0.02, upright ? 0.12 : 0.25);
    out.gain.setValueAtTime(sus, Math.max(t + 0.03, end - 0.05));
    out.gain.linearRampToValueAtTime(0.0001, end);
    // 弦の倍音（のこぎり波）＋胴の太さ（サイン波）
    const saw = ctx.createOscillator(); saw.type = 'sawtooth'; saw.frequency.value = f;
    const sg = ctx.createGain(); sg.gain.value = upright ? 0.35 : 0.55;
    const sub = ctx.createOscillator(); sub.type = upright ? 'triangle' : 'sine'; sub.frequency.value = f;
    const bg = ctx.createGain(); bg.gain.value = upright ? 0.9 : 0.6;
    saw.connect(sg).connect(lp); sub.connect(bg).connect(lp);
    lp.connect(out).connect(B);
    for (const o of [saw, sub]) { o.start(t); o.stop(end + 0.02); }
    // 指が弦をはじく「ボッ」（ウッドベースは指板に当たる音も少し）
    if (upright) this.noise(B, t, 0.035, { vol: v * 0.18, type: 'bandpass', f: 600, q: 1.2 });
  }

  // ---- ホルン（金管楽器） ----
  // 暗く丸い音：のこぎり波を、ホルンの響く高さ（約450Hz）を持ち上げたフィルタに通す。
  // 吹き始めは唇で音程を少し下からすくい上げ、息の「フッ」と一緒に音がふくらんで明るくなる。
  // players 人で少しずつずらして吹く（合奏の厚み）。長い音には遅れてゆるいビブラート
  _horn(B, f, t, dur, v, players = 1, bright = false) {
    // 実際の楽器の録音があればそれで鳴らす（無いときは下の合成の音）
    if (this._smpNote('horn', B, f, t, dur, v * Math.sqrt(players))) return;
    const ctx = this.ctx, end = t + Math.max(0.12, dur);
    const att = Math.min(bright ? 0.04 : 0.09, dur * 0.3), rel = Math.min(bright ? 0.1 : 0.18, dur * 0.3);
    const out = ctx.createGain();
    out.gain.setValueAtTime(0.0001, t);
    out.gain.linearRampToValueAtTime(0.022 * v, t + att);
    out.gain.setTargetAtTime(0.017 * v, t + att, 0.15); // 吹き出しの少し後で落ち着く
    out.gain.setTargetAtTime(0.0001, end - rel, rel / 3);
    // 音色：ホルンらしい響き（フォルマント）＋高い成分は削る。吹き始めは閉じていて、息が入ると開く
    // トランペット（bright）は響く高さが高く（約1.3kHz）、高い成分まで通して輝かしく
    const pk = ctx.createBiquadFilter(); pk.type = 'peaking'; pk.frequency.value = bright ? 1300 : 460; pk.Q.value = bright ? 1 : 1.2; pk.gain.value = bright ? 6 : 7;
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.Q.value = 0.6;
    const open = bright ? Math.min(4500, Math.max(1800, f * 7)) : Math.min(1600, Math.max(700, f * 3.2));
    lp.frequency.setValueAtTime(open * 0.35, t); lp.frequency.linearRampToValueAtTime(open, t + att * 1.4); lp.frequency.setTargetAtTime(open * 0.85, t + att * 1.5, 0.3);
    pk.connect(lp).connect(out).connect(B);
    // 金管の倍音（のこぎり波に近い並び）に、芯の丸さとして基音を足した波形を1つの発振器で
    const amps = [0]; for (let n = 1; n <= 16; n++) amps.push((n === 1 ? (bright ? 1.3 : 1.8) : 1) / n);
    const w = this._wave(bright ? 'trumpet' : 'horn', amps);
    const vib = dur > 0.45 ? ctx.createGain() : null;
    if (vib) {
      const lfo = ctx.createOscillator(); lfo.frequency.value = 4.6 + Math.random() * 0.6;
      vib.gain.setValueAtTime(0, t); vib.gain.setValueAtTime(0, t + 0.3); vib.gain.linearRampToValueAtTime(5, t + 0.7);
      lfo.connect(vib); lfo.start(t); lfo.stop(end + 0.05);
    }
    for (let i = 0; i < players; i++) {
      const o = ctx.createOscillator(); o.setPeriodicWave(w);
      o.frequency.setValueAtTime(f * 0.985, t); o.frequency.exponentialRampToValueAtTime(f, t + 0.05); // 唇ですくい上げる
      o.detune.value = (players > 1 ? (i - (players - 1) / 2) * 7 : 0) + (Math.random() - 0.5) * 3;
      if (vib) vib.connect(o.detune);
      o.connect(pk); o.start(t); o.stop(end + 0.05);
    }
    // 息の「フッ」（吹き始めだけ）
    this.noise(B, t, Math.max(0.05, att * 1.2), { vol: 0.012 * v, type: 'bandpass', f: Math.min(1400, f * 2.5), q: 1.4 });
  }

  // ---- 実際の楽器の録音で鳴らす（ピアノ以外） ----
  // 録音は assets/inst/（作り方と出どころは scripts/build-instruments.py と assets/inst/README.md）。
  // 楽器ごとに、近い高さの録音の再生速度を変えて音程を作る。録音の範囲から外れすぎる高さと、読み込み前は合成の音で鳴らす
  _smpNote(inst, B, f, t, dur, v, det = 0) {
    const S = this.instSmp && this.instSmp.ready && this.instSmp.inst[inst];
    if (!S) return false;
    const midi = 69 + 12 * Math.log2(f / 440);
    if (midi < S.lo - 3 || midi > S.hi + 4) return false;
    let best = S.list[0];
    for (const x of S.list) if (Math.abs(x.midi - midi) < Math.abs(best.midi - midi)) best = x;
    const ctx = this.ctx, P = INST_PLAY[inst];
    const src = ctx.createBufferSource(); src.buffer = best.buf;
    src.playbackRate.value = Math.pow(2, (midi - best.midi) / 12); if (det) src.detune.value = det;
    // 伴奏の和音（低めの長い音を3つ重ねる）は、録音だと合成より響きが厚く大きくなるので、その分だけ下げる（曲を書き出して測った値）
    const trim = B === this.parts.chords ? CHORDS_TRIM : 1;
    const g = ctx.createGain(), lvl = P.gain * Math.pow(10, (P.tilt / 20) * (midi - P.mid) / 12) * best.gain * v * trim;
    // 弾き終わり：弦・管楽器・オルガンは鳴らす長さで止める（すっと消える）。マリンバは自然に消えるまで鳴らす
    const len = best.buf.duration / src.playbackRate.value;
    g.gain.setValueAtTime(lvl, t);
    let end = t + len;
    if (dur > 0 && P.rel) {
      end = Math.min(end, t + dur + P.rel * 5);
      g.gain.setTargetAtTime(0, t + Math.max(0.01, dur), P.rel);
    }
    src.connect(g).connect(B);
    src.start(t); src.stop(end + 0.02);
    return true;
  }
  _smpDrum(name, B, t, v) {
    const S = this.instSmp && this.instSmp.ready && this.instSmp.drums[name];
    if (!S) return false;
    const x = S[(this._rr = (this._rr || 0) + 1) % S.length]; // 同じ太鼓でも毎回少し違う叩き方の録音を順に使う
    const src = this.ctx.createBufferSource(); src.buffer = x.buf;
    const g = this.ctx.createGain(); g.gain.value = DRUM_GAIN[name] * x.gain * v;
    src.connect(g).connect(B); src.start(t);
    return true;
  }
  // 録音の読み込み：一覧（manifest.json）を読み、楽器ごとに録音を音にする。録音ごとの大きさのばらつきはならす
  _loadInst(ctx) {
    const S = (this.instSmp = { ready: false, inst: {}, drums: {}, se: {} });
    if (typeof fetch !== 'function' || !ctx.decodeAudioData) return;
    // BGM の楽器（assets/inst/）と効果音（assets/se/）。一覧を読み、載っている録音を全部取ってくる
    const get = (dir) => {
      const base = new URL(`../assets/${dir}/`, import.meta.url);
      return fetch(new URL('manifest.json', base)).then((r) => r.json()).then((man) => {
        const names = [...Object.values(man.inst).flat(), ...Object.values(man.drums || {}), ...Object.values(man.se || {})].map((x) => x.file);
        return Promise.all(names.map((n) => fetch(new URL(n, base)).then((r) => { if (!r.ok) throw new Error(n); return r.arrayBuffer(); })))
          .then((bufs) => ({ man, files: Object.fromEntries(names.map((n, i) => [n, bufs[i]])) }));
      });
    };
    if (!AudioSys._instFiles) {
      AudioSys._instFiles = Promise.all([get('inst'), get('se')]);
      AudioSys._instFiles.catch(() => { AudioSys._instFiles = null; });
    }
    const dec = (b) => new Promise((ok, ng) => { const p = ctx.decodeAudioData(b.slice(0), ok, ng); if (p && p.catch) p.catch(ng); });
    AudioSys._instFiles.then(async ([I, E]) => {
      const inst = {}, drums = {}, se = {};
      for (const { man, files } of [I, E]) {
        for (const [k, rows] of Object.entries(man.inst)) {
          // 高さと大きさ（対数）の直線に合わせて、録音ごとのばらつきだけを消す
          const xs = rows.map((r) => r.midi), ys = rows.map((r) => Math.log(r.rms)), n = rows.length;
          const mx = xs.reduce((a, b) => a + b, 0) / n, my = ys.reduce((a, b) => a + b, 0) / n;
          const sxx = xs.reduce((a, x) => a + (x - mx) ** 2, 0), b = sxx ? xs.reduce((a, x, i) => a + (x - mx) * (ys[i] - my), 0) / sxx : 0;
          const list = await Promise.all(rows.map(async (r) => ({ midi: r.midi, buf: await dec(files[r.file]), gain: Math.exp(my + b * (r.midi - mx)) / r.rms / Math.exp(my) })));
          inst[k] = { list, lo: xs[0], hi: xs[n - 1] };
        }
      }
      const groups = { kick: ['kick1', 'kick2'], snare: ['snare1', 'snare2'], rim: ['rim'], hat: ['hat1', 'hat2', 'hat3'], ohat: ['ohat'], crash: ['crash'] };
      for (const [k, ids] of Object.entries(groups)) {
        const ref = I.man.drums[ids[0]].rms;
        drums[k] = await Promise.all(ids.map(async (id) => ({ buf: await dec(I.files[I.man.drums[id].file]), gain: ref / I.man.drums[id].rms })));
      }
      // 効果音の録音は、どれも同じくらいの大きさ（2乗平均 0.1）になる倍率をつけておく
      for (const [k, x] of Object.entries(E.man.se)) se[k] = { buf: await dec(E.files[x.file]), gain: 0.1 / x.rms };
      if (this.instSmp !== S) return;
      S.inst = inst; S.drums = drums; S.se = se; S.ready = true;
    }).catch(() => { /* 読み込めないときは合成の音のまま */ });
  }

  // ---- ピアノ（実際のグランドピアノの録音） ----
  // Salamander Grand Piano V3（Alexander Holm, CC BY 3.0。assets/piano/README.md）を、短3度おきの16音（C4〜A7）で使う。
  // 間の音程は、近い録音の再生速度を変えて作る（最大で半音1.5個分なので、音色はほとんど変わらない）。
  // 録音を読み込み終わるまでの最初の数秒だけは、合成のピアノで鳴らす
  _piano(B, f, t, dur, v) {
    const S = this.pianoSmp;
    const midi = 69 + 12 * Math.log2(f / 440);
    // 録音が無い高さ（C4 より 3 半音以上低い・A7 より 3 半音以上高い）は合成のピアノで鳴らす（ゲームの BGM では使わない高さ）
    if (!S || !S.ready || midi < 57 || midi > 108) return this._pianoSynth(B, f, t, dur, v);
    const ctx = this.ctx, end = t + dur;
    let best = S.list[0];
    for (const x of S.list) if (Math.abs(x.midi - midi) < Math.abs(best.midi - midi)) best = x;
    const src = ctx.createBufferSource(); src.buffer = best.buf; src.playbackRate.value = Math.pow(2, (midi - best.midi) / 12);
    // 強く弾くほど大きく明るく（録音は1つの強さなので、音量と高い音の量で強弱をつける）
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.Q.value = 0.5; lp.frequency.value = Math.min(18000, 7000 * Math.pow(2, (v - 0.85) * 3));
    const g = ctx.createGain(), lvl = PIANO_GAIN * best.gain * v * v;
    g.gain.setValueAtTime(lvl, t);
    // 鍵盤を離すとダンパーが弦を止める（すっと消える）
    g.gain.setTargetAtTime(0, Math.max(t + 0.02, end - 0.05), 0.07);
    src.connect(lp).connect(g).connect(B);
    src.start(t, PIANO_ONSET); src.stop(end + 0.5);
  }
  // 録音を読み込む（ファイルは1回だけ取りに行き、音の道を作り直すたびにその ctx で音にする）
  _loadPiano(ctx) {
    const S = (this.pianoSmp = { ready: false, list: [] });
    if (typeof fetch !== 'function' || !ctx.decodeAudioData) return;
    if (!AudioSys._pianoFiles) {
      const base = new URL('../assets/piano/', import.meta.url);
      AudioSys._pianoFiles = Promise.all(PIANO_SMP.map(([name]) => fetch(new URL(name + '.mp3', base)).then((r) => { if (!r.ok) throw new Error(name); return r.arrayBuffer(); })));
      AudioSys._pianoFiles.catch(() => { AudioSys._pianoFiles = null; });
    }
    AudioSys._pianoFiles
      .then((bufs) => Promise.all(bufs.map((b) => new Promise((ok, ng) => { const p = ctx.decodeAudioData(b.slice(0), ok, ng); if (p && p.catch) p.catch(ng); }))))
      .then((decoded) => {
        if (this.pianoSmp !== S) return; // 読み込み中に作り直された
        S.list = decoded.map((buf, i) => ({ buf, midi: PIANO_SMP[i][1], gain: PIANO_SMP[i][2] }));
        S.ready = true;
      })
      .catch(() => { /* 読み込めないときは合成のピアノのまま */ });
  }

  // ---- ピアノ（ハンマーが弦を叩く音） ----
  // 本物のピアノに近づけるところ：
  // ・1つの鍵盤で同じ音程の弦を2〜3本同時に叩く。弦ごとにほんのわずか音程がずれていて、ゆっくりうなる（コーラスのような広がり）
  // ・ハンマーは弦の端から約1/8の所を叩くので、8番目の倍音がほとんど出ない
  // ・高い倍音は叩いた直後だけ強く、すぐに消える。弦の硬さで倍音が少し高めにずれる（インハーモニシティ。高い音ほど強い）
  // ・音量は2段で減る（叩いた直後にすっと落ち、そのあと長く残る）。低い音ほど長く響く
  // ・叩いた瞬間のフェルトの「コッ」と、響板が叩かれて鳴る低い「トン」
  // ・響板と胴の響き（全部の音で共有）：響板が得意な帯域が少し持ち上がり、弦の音に短い「胴鳴り」が付く
  // ・弾く人から聞いた広がり：低い音は左、高い音は右から少し聞こえる
  // ・鍵盤を離すとダンパーのフェルトが弦に触れる小さな「スッ」
  _pianoSynth(B, f, t, dur, v) {
    const ctx = this.ctx, end = t + dur;
    const dk = Math.min(1.5, 440 / f + 0.5), peak = 0.037 * v;
    const pan = ctx.createStereoPanner(); pan.pan.value = Math.max(-0.45, Math.min(0.45, Math.log2(f / 262) * 0.22));
    pan.connect(this._pianoBody(B)); B = pan;
    // 本体：基音と低い倍音。強く弾くほど明るく、時間とともに高い倍音から消えてまろやかになる
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.Q.value = 0.4;
    lp.frequency.setValueAtTime(Math.min(9000, f * (5 + 4 * v)), t); lp.frequency.setTargetAtTime(Math.max(f * 1.5, Math.min(2600, f * 2.2)), t + 0.02, 0.25 * dk);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(peak, t + 0.003);
    g.gain.setTargetAtTime(peak * 0.3, t + 0.004, dk * 0.22); // 叩いた直後に一段落ちる
    g.gain.setTargetAtTime(0.0001, t + 0.004 + dk * 0.6, dk * 1.1); // その後ゆっくり減衰
    g.gain.setTargetAtTime(0.00001, Math.max(t + 0.01, end - 0.1), 0.03); // 鍵盤を離すとダンパーで止まる
    const w = this._wave('piano', [0, 1, 0.42, 0.3, 0.17, 0.11, 0.07, 0.035, 0.004, 0.02, 0.012]);
    // 弦：真ん中より上は3本、下は2本（わずかにずらしてうなる）
    // （うなりの速さが音の高さによらず同じくらいになるよう、高い音ほどずれを小さくする）
    const strings = f > 260 ? [-0.8, 0.1, 0.9] : [-0.7, 0.7], sc = Math.min(1, 262 / f);
    const sg = ctx.createGain(); sg.gain.value = 1.2 / strings.length;
    for (const c of strings) {
      const o = ctx.createOscillator(); o.setPeriodicWave(w); o.frequency.value = f; o.detune.value = (c + (Math.random() - 0.5) * 0.4) * sc;
      o.connect(sg); o.start(t); o.stop(end + 0.02);
    }
    sg.connect(lp).connect(g).connect(B);
    // 高い倍音の層：叩いた直後だけ鳴ってすぐ消える。弦の硬さで少し高めにずれる
    const hw = this._wave('pianoHi', [0, 0, 0, 0, 0.5, 0.36, 0.24, 0.1, 0.01, 0.12, 0.09, 0.06, 0.04, 0.025]);
    const ho = ctx.createOscillator(), hg = ctx.createGain();
    ho.setPeriodicWave(hw); ho.frequency.value = f; ho.detune.value = Math.max(2, Math.min(14, 4 + 5 * Math.log2(f / 262)));
    const hp = peak * 0.35 * v;
    hg.gain.setValueAtTime(0.0001, t); hg.gain.linearRampToValueAtTime(hp, t + 0.002);
    hg.gain.setTargetAtTime(0.00001, t + 0.003, 0.035 + 0.06 * dk);
    ho.connect(hg).connect(B); ho.start(t); ho.stop(Math.min(end, t + 0.6 * dk + 0.2) + 0.02);
    // フェルトのハンマーが弦に当たる「コッ」（強く弾くほど明るい）と、響板の低い「トン」
    this.noise(B, t, 0.025, { vol: 0.016 * v * v, type: 'bandpass', f: Math.min(4500, f * (3 + 2 * v)), q: 0.9 });
    this.noise(B, t, 0.06, { vol: 0.01 * v, type: 'lowpass', f: 320, q: 0.7 });
    // ダンパーが弦に触れる「スッ」（とても小さく）
    if (dur > 0.12) this.noise(B, end - 0.1, 0.05, { vol: 0.0025 * v, type: 'bandpass', f: Math.min(2500, f * 2), q: 1.2 });
  }
  // ピアノの響板と胴（声部の出口ごとに1つ作って、全部の音で共有する）
  _pianoBody(B) {
    if (!this._pbody) this._pbody = new WeakMap();
    let n = this._pbody.get(B);
    if (n) return n;
    const ctx = this.ctx;
    n = ctx.createGain(); n.gain.value = 1.3; // 左右に振った分（中央で左右それぞれ約0.7倍）と高い所を丸めた分を戻して、前と同じ大きさに
    // 響板が得意な帯域（低めの胴鳴りと、明るさの出る中高域）を少し持ち上げ、とても高い所は少し丸める
    const lo = ctx.createBiquadFilter(); lo.type = 'peaking'; lo.frequency.value = 230; lo.Q.value = 0.9; lo.gain.value = 2.5;
    const mid = ctx.createBiquadFilter(); mid.type = 'peaking'; mid.frequency.value = 2400; mid.Q.value = 1.1; mid.gain.value = 1.5;
    const hs = ctx.createBiquadFilter(); hs.type = 'highshelf'; hs.frequency.value = 7000; hs.gain.value = -4;
    n.connect(lo).connect(mid).connect(hs).connect(B);
    // 胴鳴り：ごく短い響き（0.35秒）を少しだけ混ぜる
    if (!this._sbBuf) {
      const len = Math.floor(ctx.sampleRate * 0.35), buf = ctx.createBuffer(2, len, ctx.sampleRate);
      for (let ch = 0; ch < 2; ch++) {
        const d = buf.getChannelData(ch); let y = 0;
        for (let i = 0; i < len; i++) { y += 0.35 * ((Math.random() * 2 - 1) - y); d[i] = y * Math.exp(-i / (ctx.sampleRate * 0.07)); }
      }
      this._sbBuf = buf;
    }
    const cv = ctx.createConvolver(); cv.buffer = this._sbBuf;
    const wet = ctx.createGain(); wet.gain.value = 0.22;
    hs.connect(cv).connect(wet).connect(B);
    this._pbody.set(B, n);
    return n;
  }
  // 倍音の強さの並びから波形を作る（同じものは使い回す）
  _wave(name, amps) {
    if (!this.waves[name]) {
      const re = new Float32Array(amps.length), im = Float32Array.from(amps);
      this.waves[name] = this.ctx.createPeriodicWave(re, im);
    }
    return this.waves[name];
  }

  // ---- ドラム（生の楽器に近い音） ----
  // バスドラム：皮の胴鳴り（音程が下がりながら響く）＋ビーターの当たる「ドッ」
  _kick(B, t, v) {
    // 実際の楽器の録音があればそれで鳴らす（無いときは下の合成の音）
    if (this._smpDrum('kick', B, t, v)) return;
    const ctx = this.ctx, o = ctx.createOscillator(), g = ctx.createGain();
    o.type = 'sine'; o.frequency.setValueAtTime(115, t); o.frequency.exponentialRampToValueAtTime(52, t + 0.09); o.frequency.exponentialRampToValueAtTime(44, t + 0.4);
    g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(0.6 * v, t + 0.004); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.42);
    o.connect(g).connect(B); o.start(t); o.stop(t + 0.45);
    this.tone(B, 72, t, 0.25, { type: 'triangle', vol: 0.12 * v, slide: 50 }); // 胴の低い響き
    this.noise(B, t, 0.018, { vol: 0.12 * v, type: 'lowpass', f: 2800, q: 0.7 }); // ビーターの当たり
  }
  // スネア：胴の2つの響き＋裏のスナッピー（響き線）のザーッ
  _snare(B, t, v) {
    // 実際の楽器の録音があればそれで鳴らす（無いときは下の合成の音）
    if (this._smpDrum('snare', B, t, v)) return;
    this.tone(B, 185, t, 0.11, { type: 'triangle', vol: 0.16 * v, slide: 168 });
    this.tone(B, 330, t, 0.07, { type: 'sine', vol: 0.08 * v, slide: 300 });
    this.noise(B, t, 0.2, { vol: 0.16 * v, type: 'highpass', f: 2000, q: 0.6 });
    this.noise(B, t, 0.012, { vol: 0.1 * v, type: 'bandpass', f: 1200, q: 1 }); // スティックの当たり
  }
  // クロススティック（ボサノバのリム）：木と金属の「コッ」
  _rim(B, t, v) {
    // 実際の楽器の録音があればそれで鳴らす（無いときは下の合成の音）
    if (this._smpDrum('rim', B, t, v)) return;
    this.tone(B, 1650, t, 0.035, { type: 'triangle', vol: 0.08 * v });
    this.tone(B, 520, t, 0.05, { type: 'sine', vol: 0.07 * v });
    this.noise(B, t, 0.02, { vol: 0.06 * v, type: 'bandpass', f: 3000, q: 2 });
  }
  // シンバルの金属音：ずれた高さの四角波を重ね、高い所だけ通す（本物のシンバルの複雑な倍音に近づける）
  _metal(B, t, dur, vol, hp) {
    const ctx = this.ctx, mix = ctx.createGain(), bp = ctx.createBiquadFilter(), hi = ctx.createBiquadFilter(), g = ctx.createGain();
    mix.gain.value = 0.25;
    bp.type = 'bandpass'; bp.frequency.value = 10000; bp.Q.value = 0.6;
    hi.type = 'highpass'; hi.frequency.value = hp;
    g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(vol, t + 0.002); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    for (const r of [2, 3, 4.16, 5.43, 6.79, 8.21]) {
      const o = ctx.createOscillator(); o.type = 'square'; o.frequency.value = 40 * r * 2.1; o.connect(mix); o.start(t); o.stop(t + dur + 0.02);
    }
    mix.connect(bp).connect(hi).connect(g).connect(B);
  }
  // シンバルの「シャー」：明るい雑音を、シンバル特有の響く高さ（約7k・10k・13kHz）に寄せる
  _sizzle(B, t, dur, vol, a = 0.001) {
    const ctx = this.ctx, src = ctx.createBufferSource(); src.buffer = this.noiseBuf;
    const hp = ctx.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 6000; hp.Q.value = 0.5;
    const bp = ctx.createBiquadFilter(); bp.type = 'peaking'; bp.frequency.value = 10000; bp.Q.value = 1.2; bp.gain.value = 6; // シンバルの響く高さ
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(vol, t + a); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(hp).connect(bp).connect(g).connect(B);
    src.start(t, Math.random() * 0.5); src.stop(t + dur + 0.02);
  }
  // ハイハット：スティックの先が当たる「チッ」＋短い「ツ」（閉じた音）／長く鳴る「シャーン」（開いた音）
  _hat(B, t, open, v) {
    // 実際の楽器の録音があればそれで鳴らす（無いときは下の合成の音）
    if (this._smpDrum(open ? 'ohat' : 'hat', B, t, v)) return;
    if (open) {
      this._sizzle(B, t, 0.45, 0.075 * v, 0.004);
      this._metal(B, t, 0.35, 0.008 * v, 8000); // かすかな金属の鳴り
    } else {
      this.noise(B, t, 0.045 + Math.random() * 0.015, { vol: 0.09 * v, type: 'bandpass', f: 9500, q: 0.7 }); // 閉じた「ツ」（フィルタ1つで軽く）
    }
  }
  // クラッシュシンバル（ループの頭）：当たった瞬間の「バシャ」と、長く広がる「シャーン」
  _crash(B, t, v) {
    // 実際の楽器の録音があればそれで鳴らす（無いときは下の合成の音）
    if (this._smpDrum('crash', B, t, v)) return;
    this.noise(B, t, 0.08, { vol: 0.07 * v, type: 'bandpass', f: 2500, q: 0.6 });
    this._sizzle(B, t, 1.8, 0.09 * v, 0.003);
    this.noise(B, t, 1.2, { vol: 0.03 * v, type: 'bandpass', f: 4500, q: 0.8 });
    this._metal(B, t, 1.4, 0.015 * v, 5000);
  }

  // ---- 効果音 ----
  _ok() { return this.ctx && !this.muted; }
  // 効果音の間引き：同じ音が短い間に何度も鳴る時はまとめて1回にし、同時に鳴る数にも上限をつける
  // （音の部品を作りすぎると音の処理が追いつかず、BGM が途切れるため）
  _seGate(name, v) {
    const now = performance.now() / 1000;
    const gap = SE_GAP[name] ?? 0.03;
    const g = (this._seLast ||= {});
    const last = g[name];
    if (last && now - last.t < gap) {
      if (v <= last.v) return false; // 直前の方が大きければ捨てる
    }
    const q = (this._seQ ||= []);
    while (q.length && now - q[0] > 0.25) q.shift();
    if (q.length >= SE_MAX && !SE_PRIO[name]) return false;
    q.push(now);
    g[name] = { t: now, v };
    return true;
  }
  sfx(name, v = 1, arg1 = 0, arg2 = 0) {
    if (!this._ok() || v <= 0.02) return;
    if (!this._seGate(name, v)) return;
    const t = this.ctx.currentTime + 0.005, S = this.se;
    if (this._sfxSmp(name, t, v, arg1, arg2)) return;
    switch (name) {
      case 'step':
        this.tone(S, 520 + Math.random() * 60, t, 0.06, { type: 'sine', vol: 0.06 * v, slide: 700 });
        break;
      case 'roll':
        this.noise(S, t, 0.07, { vol: 0.12 * v, type: 'bandpass', f: 700, q: 2 });
        this.tone(S, 150 + Math.random() * 20, t, 0.1, { type: 'sine', vol: 0.18 * v, slide: 80 });
        break;
      case 'rollend':
        this.tone(S, 260 + Math.random() * 30, t, 0.09, { type: 'sine', vol: 0.12 * v, slide: 170 });
        this.noise(S, t, 0.04, { vol: 0.05 * v, type: 'bandpass', f: 900, q: 1.5 });
        break;
      case 'climb':
        this.tone(S, 420, t, 0.12, { type: 'sine', vol: 0.08 * v, slide: 880 });
        break;
      case 'jump':
        this.tone(S, 300, t, 0.2, { type: 'square', vol: 0.05 * v, slide: 1100, filt: 2400 });
        this.noise(S, t, 0.2, { vol: 0.05 * v, type: 'bandpass', f: 800, sweep: 4000, q: 1.5 });
        break;
      case 'hop':
        this.tone(S, 700, t, 0.14, { type: 'sine', vol: 0.07 * v, slide: 300 });
        break;
      case 'land':
        this.tone(S, 140, t, 0.14, { type: 'sine', vol: 0.2 * v, slide: 55 });
        this.noise(S, t, 0.1, { vol: 0.08 * v, type: 'lowpass', f: 900 });
        break;
      case 'push':
        this.noise(S, t, 0.18, { vol: 0.1 * v, type: 'bandpass', f: 400, sweep: 250, q: 3 });
        this.tone(S, 90, t, 0.16, { type: 'sawtooth', vol: 0.04 * v, filt: 400 });
        break;
      case 'spawn':
        this.tone(S, 180, t, 0.25, { type: 'sine', vol: 0.05 * v, slide: 360 });
        break;
      case 'bump':
        this.tone(S, 160, t, 0.07, { type: 'square', vol: 0.03 * v, filt: 600 });
        break;
      case 'match': this._match(t, v, arg1, arg2); break;
      case 'one': this._one(t, v); break;
      case 'go': this._shoo(t, 0.19 * v, 3000); break;
      case 'chain': this._chain(t, v, arg1); break;
      case 'over': this._over(t); break;
      case 'win': this._win(t); break;
      case 'ui':
        this.tone(S, 880, t, 0.06, { type: 'triangle', vol: 0.08 });
        this.tone(S, 1320, t + 0.04, 0.08, { type: 'triangle', vol: 0.06 });
        break;
    }
  }
  // ---- 録音の効果音 ----
  // 録音は assets/se/（手で叩くフレームドラム・スリットドラム・ボンゴ・シェイカー・ベルツリー・ウィンドチャイム、
  // 旋律はそっと叩いたグロッケン・やわらかいマレットのビブラフォン、BGM のマリンバ・ホルン。出どころは assets/se/README.md）。読み込み前は合成の音で鳴らす
  _hit(id, t, vol, rate = 1) {
    const x = this.instSmp.se[id];
    if (!x) return;
    const src = this.ctx.createBufferSource(); src.buffer = x.buf; src.playbackRate.value = rate;
    // 立ち上がりを 6ms かけてふわっと（叩いた瞬間の硬い「カッ」をやわらげる）
    const g = this.ctx.createGain(); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(x.gain * vol, t + 0.006);
    src.connect(g).connect(this.se); src.start(t);
  }
  _note(inst, m, t, vol, dur = 0) {
    const S = this.instSmp.inst[inst];
    if (!S) return;
    // 録音の範囲から少し外れても、効果音では再生速度を変えて鳴らす
    let best = S.list[0];
    for (const x of S.list) if (Math.abs(x.midi - m) < Math.abs(best.midi - m)) best = x;
    const src = this.ctx.createBufferSource(); src.buffer = best.buf;
    src.playbackRate.value = Math.pow(2, (m - best.midi) / 12);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.1 * best.gain * vol, t + 0.006); // どの楽器も2乗平均 0.1 くらいにそろう
    if (dur > 0) g.gain.setTargetAtTime(0, t + dur, 0.06);
    src.connect(g).connect(this.se); src.start(t);
    src.stop(t + (dur > 0 ? dur + 0.4 : best.buf.duration / src.playbackRate.value) + 0.02);
  }
  _sfxSmp(name, t, v, a1, a2) {
    if (!this.instSmp || !this.instSmp.ready || !this.instSmp.se.handhi) return false;
    const L = v * SE_LV[name], r = () => 1 + (Math.random() - 0.5) * 0.08; // 毎回少しだけ高さを変えて、同じ音の繰り返しに聞こえないように
    switch (name) {
      case 'step': this._hit('handhi', t, L, 1.15 * r()); break; // 手でそっと叩く「ポン」
      // サイコロを転がす：押し出す「ゴロッ」（低いスリットドラムと、かすかなシェイカー）と、次の面に倒れた「コトン」
      case 'roll': this._hit('loglo', t, L, 0.9 * r()); this._hit('shaker', t + 0.02, L * 0.25, 0.8 * r()); break;
      case 'rollend': this._hit('loghi', t, L, 0.85 * r()); break;
      case 'climb': this._note('marimba', 74, t, L); this._note('marimba', 79, t + 0.05, L * 0.8); break;
      case 'jump': this._note('marimba', 76, t, L); this._note('marimba', 83, t + 0.06, L * 0.8); break;
      case 'hop': this._hit('bongo', t, L, r()); break;
      case 'land': this._hit('frame', t, L, r()); break;
      case 'push': this._hit('handlo', t, L, 0.9 * r()); break;
      case 'spawn': this._hit('shaker', t, L, r()); break;
      case 'bump': this._hit('framesoft', t, L, r()); break;
      case 'ui':
        this._note('glock', 93, t, L);
        this._note('glock', 100, t + 0.04, L * 0.6);
        break;
      // 消える音（しゅー）は録音を使わず、下の合成の音で鳴らす
      case 'match': case 'one': return false;
      case 'chain': {
        const root = 60 + Math.min(a1, 10);
        for (const [dt, ivs] of [[0, [0, 4, 7]], [0.14, [0, 4, 7]], [0.28, [5, 9, 12]], [0.42, [7, 12, 16]]]) {
          for (const iv of ivs) this._note('vibes', root + iv, t + dt, L);
          this._note('glock', root + 24 + ivs[2], t + dt, L * 0.4);
        }
        this._hit('frameopen', t, L * 1.0);
        this._hit('belltree', t, L * 0.4);
        break;
      }
      case 'over':
        [67, 63, 60, 55, 48].forEach((m, i) => this._note('vibes', m, t + i * 0.16, L));
        break;
      case 'win':
        // やわらかい金管（BGM のホルン）とビブラフォンのファンファーレ、最後にウィンドチャイム
        [[0, 60], [0.12, 64], [0.24, 67], [0.36, 72], [0.6, 72], [0.72, 76], [0.84, 79], [0.96, 84]].forEach(([dt, m]) => {
          this._note('horn', m, t + dt, L, dt < 0.9 ? 0.3 : 0.8);
          this._note('vibes', m - 12, t + dt, L * 0.7);
        });
        this._hit('chimes', t + 0.96, L * 0.5);
        break;
      default: return false;
    }
    return true;
  }
  // サイコロが消える「しゅー」：雑音を帯域で絞り、高い所から下へすべらせて、ふわっと立ち上げてすっと消す。
  // 消した目と連鎖の数で、少しだけ明るく（高く）なる
  _shoo(t, v, f0, dur = 0.38) {
    const ctx = this.ctx, src = ctx.createBufferSource(); src.buffer = this.noiseBuf;
    const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.Q.value = 0.8;
    bp.frequency.setValueAtTime(f0, t); bp.frequency.exponentialRampToValueAtTime(f0 * 0.4, t + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(v, t + 0.035);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(bp).connect(g).connect(this.se);
    src.start(t, Math.random() * 0.5); src.stop(t + dur + 0.02);
  }
  // 消えるときの「しゅー」は沈んでいる間ずっと鳴らす（sinkHiss）。ここではそろった瞬間の音は出さない
  _match() {}
  _one(t, v) {
    // 1の目のボーナス：しゅーに、小さな「キラッ」を添える
    this.tone(this.se, mtof(96), t + 0.05, 0.1, { type: 'sine', vol: 0.04 * v });
    this.tone(this.se, mtof(100), t + 0.09, 0.12, { type: 'sine', vol: 0.03 * v });
  }
  // サイコロが沈んでいる間の「しゅー」：毎フレーム、沈んでいる量（近いサイコロほど大きく数える）と沈み具合 h（1→0）を受け取る。
  // 雑音を帯域で絞り、沈むほど低く・こもった音へ。呼ばれなくなったら（一時停止・画面を隠した）0.15秒で自然に消える
  sinkHiss(level, h = 0.5) {
    if (!this.ctx || !this.noiseBuf) return;
    const ctx = this.ctx, now = ctx.currentTime;
    if (!this.hiss) {
      const src = ctx.createBufferSource(); src.buffer = this.noiseBuf; src.loop = true;
      const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.Q.value = 0.8; bp.frequency.value = 2000;
      const g = ctx.createGain(); g.gain.value = 0;
      src.connect(bp).connect(g).connect(this.se); src.start();
      this.hiss = { bp, g, on: false };
    }
    const H = this.hiss, amp = this.muted || level <= 0.02 ? 0 : 0.06 * Math.min(1.5, Math.sqrt(level / 3));
    if (amp === 0 && !H.on) return;
    H.on = amp > 0;
    H.g.gain.cancelScheduledValues(now);
    H.g.gain.setTargetAtTime(amp, now, amp > H.g.gain.value ? 0.015 : 0.06);
    if (amp > 0) H.g.gain.setTargetAtTime(0, now + 0.15, 0.05);
    H.bp.frequency.setTargetAtTime(900 + 2600 * Math.max(0, Math.min(1, h)), now, 0.03);
  }
  _chain(t, v, chain) {
    const S = this.se;
    const root = 60 + Math.min(chain, 10);
    for (const [dt, ivs] of [[0, [0, 4, 7]], [0.14, [0, 4, 7]], [0.28, [5, 9, 12]], [0.42, [7, 12, 16]]]) {
      for (const iv of ivs) {
        this.tone(S, mtof(root + iv), t + dt, 0.32, { type: 'sawtooth', vol: 0.06 * v, filt: 2400 });
      }
    }
    this.noise(S, t, 1.2, { vol: 0.12 * v, type: 'highpass', f: 5000 });
    this.tone(S, 60, t, 0.4, { type: 'sine', vol: 0.3 * v, slide: 35 });
  }
  _over(t) {
    [67, 63, 60, 55, 48].forEach((m, i) => this.tone(this.se, mtof(m), t + i * 0.16, 0.5, { type: 'triangle', vol: 0.12 }));
  }
  _win(t) {
    [[0, 60], [0.12, 64], [0.24, 67], [0.36, 72], [0.6, 72], [0.72, 76], [0.84, 79], [0.96, 84]].forEach(([dt, m]) => {
      this.tone(this.se, mtof(m), t + dt, 0.4, { type: 'square', vol: 0.06, filt: 3000 });
      this.tone(this.se, mtof(m - 12), t + dt, 0.4, { type: 'triangle', vol: 0.08 });
    });
    this.noise(this.se, t + 0.96, 1.5, { vol: 0.1, type: 'highpass', f: 6000 });
  }

  // ---- BGM ----
  play(i) {
    if (!this.ctx) return;
    this.stop();
    this.song = ((i % SONGS.length) + SONGS.length) % SONGS.length;
    this.def = SONGS[this.song];
    this.gen = genSong(this.def);
    // 1曲は短くても約3分：1周の長さから、何周するかを決める
    this.loops = loopsFor(this.def, this.gen);
    this.applyVolume();
    this.step = 0;
    this.nextT = this.ctx.currentTime + 0.12;
    this.timer = setInterval(() => this._tick(), 25);
    if (this.onSongChange) this.onSongChange(this.song, this.def.title);
  }
  stop() {
    if (this.timer) clearInterval(this.timer); this.timer = null;
    // 先まで予約してある音は、曲ごとの音量を素早く絞って消す（曲の切り替えがすぐ聞こえるように）
    if (this.ctx && this.songGain) { const t = this.ctx.currentTime; this.songGain.gain.setValueAtTime(this.songGain.gain.value, t); this.songGain.gain.linearRampToValueAtTime(0, t + 0.05); this._routeSong(); }
  }
  // 曲ごとの音量のつまみを新しく作り、各声部をつなぎ直す（古いつまみは絞ったまま捨てる）
  _routeSong() {
    const ctx = this.ctx, old = this.songGain;
    const g = (this.songGain = ctx.createGain()); g.connect(this.bgm);
    for (const k of Object.keys(this.parts)) { try { this.parts[k].disconnect(); } catch (e) { /* なし */ } }
    // 予約済みの音は古い声部につながっているので、声部ごと新しく作り直す
    const gains = {};
    for (const k of Object.keys(this.parts)) gains[k] = this.parts[k].gain.value;
    for (const k of Object.keys(this.parts)) {
      if (old) {
        // 古い声部ノードは古いつまみ（絞った）に残す
        this.parts[k].connect(old);
        if (k === 'melody') this.parts[k].connect(this.dly);
        const n = ctx.createGain(); n.gain.value = gains[k]; this.parts[k] = n;
      }
      this.parts[k].connect(g);
      if (k === 'melody') { this.parts[k].connect(this.dly); this.leadBus = this.parts[k]; }
    }
    if (old) setTimeout(() => { try { old.disconnect(); } catch (e) { /* なし */ } }, 1500);
  }

  _tick() {
    const ctx = this.ctx;
    const stepDur = 60 / this.def.bpm / 4;
    const loopLen = this.gen.spb * 4 * this.gen.order.length;
    // 画面の処理で時計が遅れても音が途切れないよう、0.3秒先まで予約しておく。
    // それでも間に合わなかった音は、まとめて鳴らさず飛ばして拍を合わせ直す
    if (this.nextT < ctx.currentTime - 0.05) {
      const miss = Math.ceil((ctx.currentTime - this.nextT) / stepDur);
      this.stat.skipped += miss;
      this.step += miss; this.nextT += miss * stepDur;
    }
    while (this.nextT < ctx.currentTime + this.lookahead) {
      if (this.step >= loopLen * this.loops && this.onSongEnd) {
        this.onSongEnd(this.song);
        return;
      }
      const lead = this.nextT - ctx.currentTime; // 予約がどれだけ先か（マイナス＝遅れて鳴る）
      if (lead < this.stat.minLead) this.stat.minLead = lead;
      if (lead < 0) this.stat.late++;
      this._playStep(this.step, this.nextT, stepDur);
      this.nextT += stepDur;
      this.step++;
    }
  }

  _deg(d) {
    const m = MODES[this.def.mode];
    return this.def.key + this.trans + 12 * Math.floor(d / 7) + m[((d % 7) + 7) % 7];
  }

  _playStep(g, t0, sd) {
    const def = this.def, gen = this.gen, spb = gen.spb, P = this.parts;
    const secLen = spb * 4;
    const loopLen = secLen * gen.order.length;
    const loopNo = Math.floor(g / loopLen);
    const secName = gen.order[Math.floor((g % loopLen) / secLen)];
    // 周ごとに変化をつける：奇数周のサビ前（B）は別の旋律（C）、4周に1回は A2 をドラム抜きの静かな場面に、
    // 3周以上ある曲の最後の周は全音上げて盛り上げる
    const sec = secName === 'B' ? (loopNo % 2 === 1 ? gen.C : gen.B) : gen.A;
    const quiet = secName === 'A2' && loopNo % 4 === 2;
    this.trans = this.loops >= 3 && loopNo === this.loops - 1 ? 2 : 0;
    const local = g % secLen, bar = Math.floor(local / spb), s = local % spb;
    const lastBarOfLoop = (g % loopLen) >= loopLen - spb;
    let t = t0;
    if (def.swing && s % 2 === 1) t += def.swing * sd * 2;
    const chord = sec.chords[bar];
    const triad = [chord, chord + 2, chord + 4];

    // ドラム
    const dp = quiet ? DRUMS.none : DRUMS[def.drums];
    const fill = lastBarOfLoop && s >= spb - 4 && def.drums !== 'none';
    const B = P.drums;
    // 人が叩くように：拍の頭を少し強く、毎回わずかに強さを揺らす
    const hum = () => 0.88 + Math.random() * 0.24;
    const acc = s % 4 === 0 ? 1 : 0.8;
    if (dp.k[s] === 'x') this._kick(B, t, hum() * (s === 0 ? 1 : 0.9));
    if (dp.s[s] === 'x' || fill) {
      if (def.drums === 'bossa' && !fill) this._rim(B, t, hum());
      else this._snare(B, t, hum() * (fill ? 0.7 + 0.3 * ((s % 4) / 3) : 1));
    }
    if (dp.h[s] === 'x') this._hat(B, t, false, hum() * acc);
    if (dp.h[s] === 'o') this._hat(B, t, true, hum() * acc);
    if (g % loopLen === 0 && g > 0) this._crash(B, t, 1);

    // ベース
    const root = this._deg(chord) - 24, fifth = this._deg(chord + 4) - 24;
    const bs = (m, len, v = 0.2) => this._bass(P.bass, mtof(m), t, sd * len, v * (0.92 + Math.random() * 0.16), def.bass === 'walk');
    switch (def.bass) {
      case 'pop': if (s === 0) bs(root, 6); else if (s === 6) bs(root, 2); else if (s === 8) bs(fifth, 4); else if (s === 12) bs(root + 12, 3, 0.15); break;
      case 'march': if (s % 4 === 0) bs(s % 8 === 0 ? root : fifth, 3); break;
      case 'root8': if (s % 2 === 0) bs(s === 14 ? fifth : root, 1.6, 0.17); break;
      case 'walk': if (s % 4 === 0) bs(this._deg(triad[(s / 4) % 3] + (s === 12 ? 1 : 0)) - 24, 3.5); break;
      case 'long': if (s === 0) bs(root, spb - 0.5, 0.18); break;
      case 'waltz': if (s === 0) bs(root, 4); else if (s === 4 || s === 8) bs(fifth + 12, 3, 0.1); break;
    }

    // パッド
    // 伴奏の和音：弦楽器を土台に、やわらかいオルガンとホルンを重ねる（和音のない曲も弦だけで支える）
    if (s === 0) {
      const len = sd * spb;
      triad.forEach((d, i) => {
        const f = mtof(this._deg(d) - 12);
        this._strings(P.chords, f, t, len, def.pad ? 0.8 : 0.6, 0.3);
        if (def.pad) {
          this._organ(P.chords, f, t, len, 0.45, 'soft');
          if (i !== 1) this._horn(P.chords, f, t, len, 0.22, 1); // ホルンは根音と5度だけ（重くならないように）
        }
      });
    }
    // アルペジオ
    if (def.arp && s % 2 === 0) {
      const seq = [triad[0], triad[1], triad[2], triad[0] + 7, triad[2], triad[1]];
      const d = seq[(s / 2) % seq.length];
      // ピアノの分散和音（次の音が鳴るまで少し響きを残す）
      const f = mtof(this._deg(d) + 12);
      this._piano(P.piano, f, t, Math.max(0.5, sd * 4), 0.85 + Math.random() * 0.15 + (s % 8 === 0 ? 0.1 : 0));
    }

    // メロディ
    const n = sec.mel.get(local);
    if (n) {
      const m = this._deg(n.deg) + 12;
      const dur = sd * n.len * 0.95;
      this._lead(mtof(m), t, dur, 1);
      if (secName === 'A2' || loopNo % 2 === 1) this._lead(mtof(this._deg(n.deg - 2) + 12), t, dur, 0.45, true);
    }
  }

  // ---- 弦楽器（ストリングス合奏） ----
  // 弓でこする弦の倍音（のこぎり波に近い並び）を、2人ぶん少しずらして重ねる。
  // 弓が当たって音がふくらむようにゆっくり立ち上がり、明るさも少しずつ開く。ビブラートは共有
  _strings(B, f, t, dur, v, att = 0.18, voices = 2) {
    // 実際の楽器の録音があればそれで鳴らす（無いときは下の合成の音）
    if (this._smpNote('strings', B, f, t, dur, v * Math.sqrt(voices / 2))) return;
    const ctx = this.ctx, end = t + Math.max(0.15, dur);
    const a = Math.min(att, dur * 0.45), rel = Math.min(0.3, Math.max(0.08, dur * 0.3));
    const amps = [0]; for (let n = 1; n <= 12; n++) amps.push((n === 1 ? 1.4 : 1) / n);
    const w = this._wave('strings', amps);
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.Q.value = 0.5;
    const top = Math.min(3200, f * 3.5);
    lp.frequency.setValueAtTime(top * 0.4, t); lp.frequency.linearRampToValueAtTime(top, t + a * 1.3);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(0.022 * v, t + a);
    g.gain.setTargetAtTime(0.0001, end - rel, rel / 3);
    for (const det of voices > 1 ? [-6, 6] : [(Math.random() - 0.5) * 6]) {
      const o = ctx.createOscillator(); o.setPeriodicWave(w); o.frequency.value = f; o.detune.value = det;
      this.strVib.connect(o.detune);
      o.connect(lp); o.start(t); o.stop(end + 0.05);
      o.onended = () => { try { this.strVib.disconnect(o.detune); } catch (e) { /* なし */ } };
    }
    lp.connect(g).connect(B);
  }

  // ---- オルガン（パイプ／ドローバー） ----
  // 足の長さの違うパイプ（16'・8'・4'・2 2/3'・2'）を重ねる。鍵盤を押した瞬間の「カチッ」というキークリック、
  // 回転スピーカーのようなゆっくりした揺れ（音量と音程がわずかに波打つ）で、電子音ではなくオルガンらしく
  _organ(B, f, t, dur, v, reg = 'soft') {
    // 実際の楽器の録音があればそれで鳴らす（無いときは下の合成の音）
    if (this._smpNote('organ', B, f, t, dur, v)) return;
    const ctx = this.ctx, end = t + Math.max(0.08, dur);
    // 1オクターブ下を基準にした倍音で、16'・8'・4'・2 2/3'・2' のパイプをまとめて1つの波形に
    const w = reg === 'lead' ? this._wave('organL', [0, 0.25, 1, 0, 0.6, 0, 0.3, 0, 0.25]) : this._wave('organS', [0, 0.45, 1, 0, 0.45, 0, 0.15]);
    const o = ctx.createOscillator(); o.setPeriodicWave(w); o.frequency.value = f / 2;
    const out = ctx.createGain();
    out.gain.setValueAtTime(0.0001, t);
    out.gain.linearRampToValueAtTime(0.028 * v, t + 0.008); // オルガンは押した瞬間から鳴る
    out.gain.setValueAtTime(0.028 * v, Math.max(t + 0.01, end - 0.04));
    out.gain.linearRampToValueAtTime(0.0001, end);
    const trem = ctx.createGain(); trem.gain.value = 1; this.rotaryAmt.connect(trem.gain); // 回転スピーカーの揺れ（共有）
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = reg === 'lead' ? 5000 : 2500; lp.Q.value = 0.3;
    o.connect(trem).connect(lp).connect(out).connect(B);
    o.start(t); o.stop(end + 0.03);
    o.onended = () => { try { this.rotaryAmt.disconnect(trem.gain); } catch (e) { /* なし */ } };
    this.noise(B, t, 0.008, { vol: 0.02 * v, type: 'bandpass', f: 2500, q: 0.8 }); // キークリック
  }

  // ---- フルート（息で鳴らす笛） ----
  // 基音が中心で倍音は少なめ（reedy＝リコーダー・ファイフのように奇数倍音が多め）。
  // 吹き始めの「フッ」というタンギングと、鳴っている間もかすかに混じる息の「サー」、遅れてかかるビブラート
  _flute(B, f, t, dur, v, det = 0, reedy = false) {
    // 実際の楽器の録音があればそれで鳴らす（無いときは下の合成の音）
    if (this._smpNote(reedy ? 'piccolo' : 'flute', B, f, t, dur, v, det)) return;
    const ctx = this.ctx, end = t + Math.max(0.1, dur);
    const att = Math.min(reedy ? 0.03 : 0.05, dur * 0.3), rel = Math.min(0.12, dur * 0.3);
    const out = ctx.createGain();
    out.gain.setValueAtTime(0.0001, t);
    out.gain.linearRampToValueAtTime(0.03 * v, t + att);
    out.gain.setTargetAtTime(0.025 * v, t + att, 0.1);
    out.gain.setTargetAtTime(0.0001, end - rel, rel / 3);
    // 基音が中心で倍音は少なめ（reedy＝リコーダー・ファイフのように奇数倍音が多め）を1つの波形に
    const w = reedy ? this._wave('fife', [0, 1, 0.12, 0.22, 0, 0.06]) : this._wave('flute', [0, 1, 0.28, 0.09, 0.035]);
    const o = ctx.createOscillator(); o.setPeriodicWave(w); o.detune.value = det;
    o.frequency.setValueAtTime(f * 0.992, t); o.frequency.exponentialRampToValueAtTime(f, t + 0.04); // 息が入って音程が定まる
    if (dur > 0.35) {
      const lfo = ctx.createOscillator(), vib = ctx.createGain(); lfo.frequency.value = 5 + Math.random() * 0.5;
      vib.gain.setValueAtTime(0, t); vib.gain.setValueAtTime(0, t + 0.2); vib.gain.linearRampToValueAtTime(9, t + 0.55);
      lfo.connect(vib).connect(o.detune); lfo.start(t); lfo.stop(end + 0.05);
    }
    o.connect(out).connect(B); o.start(t); o.stop(end + 0.05);
    // 息：吹き始めの「フッ」と、続く「サー」
    this.noise(B, t, Math.min(dur, att * 2 + 0.25), { vol: 0.012 * v, type: 'bandpass', f: Math.min(5000, f * 2.5), q: 1 });
  }

  // ---- マリンバ（木の板をマレットで叩く） ----
  // 板の基音（下の共鳴管で長めに響く）＋約4倍・約10倍の高い響き（すぐ消える）＋マレットの「トッ」
  _marimba(B, f, t, v) {
    // 実際の楽器の録音があればそれで鳴らす（無いときは下の合成の音）
    if (this._smpNote('marimba', B, f, t, 0, v)) return;
    const ctx = this.ctx;
    const tau = Math.max(0.12, Math.min(0.6, 0.28 * Math.sqrt(440 / f))); // 低い音ほど長く響く
    for (const [ratio, amp, k] of [[1, 1, 1], [3.93, 0.3, 0.16], [9.2, 0.08, 0.05]]) {
      const fn = f * ratio; if (fn > 12000) continue;
      const o = ctx.createOscillator(); o.type = 'sine'; o.frequency.value = fn;
      const g = ctx.createGain(), d = tau * k;
      g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(0.06 * v * amp, t + 0.004);
      g.gain.setTargetAtTime(0.0001, t + 0.005, d);
      o.connect(g).connect(B); o.start(t); o.stop(t + 0.01 + d * 7);
    }
    this.noise(B, t, 0.012, { vol: 0.03 * v, type: 'lowpass', f: Math.min(2500, f * 3), q: 0.7 }); // マレットの当たり
  }

  // light：ハモリの声部は楽器1つだけで軽く鳴らす
  _lead(f, t, dur, v, light = false) {
    const L = this.leadBus, type = this.def.lead;
    // 高い音ほど耳に強く響くので、ミ（E6）より上は 1オクターブにつき LEAD_HI_DB dB 控えめにする（LEAD_HI_TO より上は同じ）
    const m = 69 + 12 * Math.log2(f / 440);
    if (m > LEAD_HI_FROM) v *= Math.pow(10, (LEAD_HI_DB / 20) * (Math.min(m, LEAD_HI_TO) - LEAD_HI_FROM) / 12);
    if (type === 'bell') {
      // マリンバ：1オクターブ下でも重ねて叩き、弦楽器がその音をやわらかく伸ばして支える
      this._marimba(L, f, t, v);
      if (!light) { this._marimba(L, f / 2, t + 0.004, 0.5 * v); this._strings(L, f, t, Math.max(dur, 0.3), 0.45 * v, 0.12, 1); }
    } else if (type === 'sawtooth') {
      // やわらかい金管（ホルン）に弦楽器を重ね、オルガンがそっと芯を足す
      if (light) { this._strings(L, f, t, dur, 1.1 * v, 0.1, 1); return; }
      this._horn(L, f, t, dur, 0.6 * v, 1);
      this._strings(L, f, t, dur, 1.1 * v, 0.08, 1);
      this._organ(L, f, t, dur, 0.7 * v, 'soft');
    } else {
      // 笛（square＝リコーダー・ファイフのような明るい笛、triangle/sine＝フルート）：
      // 2本でわずかにずらして同じ旋律を吹き、1オクターブ下のアルトフルートがそっと支える
      const reedy = type === 'square';
      const w = v * (reedy ? 1.35 : 1.5);
      if (light) { this._strings(L, f, t, dur, 1.1 * v, 0.1, 1); return; } // ハモリは弦楽器で
      this._flute(L, f, t, dur, 1.1 * w, 3, reedy);
      this._flute(L, f, t + 0.006, dur, 0.6 * w, -4, reedy);
      this._strings(L, f, t, dur, 0.6 * v, 0.1, 1); // 弦楽器がフルートの旋律をやわらかく重ねる
    }
  }
}
