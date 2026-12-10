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
  return { spb, A: sec(def.A), B: sec(def.B), order: ['A', 'A2', 'B', 'A'] };
}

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
export class AudioSys {
  constructor() {
    this.ctx = null;
    this.bgmVol = 0.5; this.seVol = 0.8; this.muted = false;
    this.song = -1; this.timer = null; this.onSongChange = null; this.onSongEnd = null;
    this.loopsPerSong = 2;
  }

  init() {
    if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume(); return; }
    const C = window.AudioContext || window.webkitAudioContext;
    if (!C) return;
    const ctx = (this.ctx = new C());
    this.master = ctx.createGain();
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -16; comp.ratio.value = 4; comp.attack.value = 0.005; comp.release.value = 0.2;
    this.master.connect(comp).connect(ctx.destination);

    this.rev = ctx.createConvolver(); this.rev.buffer = impulse(ctx, 2.4, 2.6);
    const revOut = ctx.createGain(); revOut.gain.value = 0.5;
    this.rev.connect(revOut).connect(this.master);

    this.se = ctx.createGain(); this.se.connect(this.master);
    const seSend = ctx.createGain(); seSend.gain.value = 0.35; this.se.connect(seSend).connect(this.rev);

    this.bgm = ctx.createGain(); this.bgm.connect(this.master);
    const bgmSend = ctx.createGain(); bgmSend.gain.value = 0.25; this.bgm.connect(bgmSend).connect(this.rev);
    // リード用のディレイ
    this.dly = ctx.createDelay(1.0);
    const fb = ctx.createGain(); fb.gain.value = 0.3;
    const wet = ctx.createGain(); wet.gain.value = 0.22;
    this.dly.connect(fb).connect(this.dly);
    this.dly.connect(wet).connect(this.bgm);
    this.leadBus = ctx.createGain(); this.leadBus.connect(this.bgm); this.leadBus.connect(this.dly);

    const nb = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const nd = nb.getChannelData(0);
    for (let i = 0; i < nd.length; i++) nd[i] = Math.random() * 2 - 1;
    this.noiseBuf = nb;
    this.applyVolume();
  }

  applyVolume() {
    if (!this.ctx) return;
    this.master.gain.value = this.muted ? 0 : 1;
    this.se.gain.value = this.seVol;
    this.bgm.gain.value = this.bgmVol * 0.55;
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
    this.noise(B, t, upright ? 0.035 : 0.02, { vol: v * (upright ? 0.18 : 0.1), type: 'bandpass', f: upright ? 600 : 1100, q: 1.2 });
  }

  // ---- ホルン（金管楽器） ----
  // 暗く丸い音：のこぎり波を、ホルンの響く高さ（約450Hz）を持ち上げたフィルタに通す。
  // 吹き始めは唇で音程を少し下からすくい上げ、息の「フッ」と一緒に音がふくらんで明るくなる。
  // players 人で少しずつずらして吹く（合奏の厚み）。長い音には遅れてゆるいビブラート
  _horn(B, f, t, dur, v, players = 1, bright = false) {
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
    for (let i = 0; i < players; i++) {
      const det = players > 1 ? (i - (players - 1) / 2) * 7 : 0;
      const o = ctx.createOscillator(); o.type = 'sawtooth';
      o.frequency.setValueAtTime(f * 0.985, t); o.frequency.exponentialRampToValueAtTime(f, t + 0.05); // 唇ですくい上げる
      o.detune.value = det + (Math.random() - 0.5) * 3;
      const o2 = ctx.createOscillator(); o2.type = 'triangle'; o2.frequency.value = f; o2.detune.value = det; // 芯の丸さ
      const g2 = ctx.createGain(); g2.gain.value = bright ? 0.3 : 0.8;
      if (dur > 0.45) {
        const lfo = ctx.createOscillator(), lg = ctx.createGain();
        lfo.frequency.value = 4.6 + Math.random() * 0.6;
        lg.gain.setValueAtTime(0, t); lg.gain.setValueAtTime(0, t + 0.3); lg.gain.linearRampToValueAtTime(5, t + 0.7);
        lfo.connect(lg); lg.connect(o.detune); lg.connect(o2.detune); lfo.start(t); lfo.stop(end + 0.05);
      }
      o.connect(pk); o2.connect(g2).connect(pk);
      for (const x of [o, o2]) { x.start(t); x.stop(end + 0.05); }
    }
    // 息の「フッ」（吹き始めだけ）
    this.noise(B, t, Math.max(0.05, att * 1.2), { vol: 0.012 * v, type: 'bandpass', f: Math.min(1400, f * 2.5), q: 1.4 });
  }

  // ---- ピアノ（ハンマーが弦を叩く音） ----
  // 1つの音に弦2本（わずかに音程がずれてうなる）。倍音は高いものほど早く消え、
  // ピアノ特有のわずかに高めにずれた倍音（インハーモニシティ）を持つ。叩いた瞬間のハンマーの「コッ」も入れる
  _piano(B, f, t, dur, v) {
    const ctx = this.ctx, end = t + dur;
    const out = ctx.createGain(), lp = ctx.createBiquadFilter();
    lp.type = 'lowpass'; lp.Q.value = 0.4;
    // 強く弾くほど明るく、時間とともに音がまろやかになる
    lp.frequency.setValueAtTime(Math.min(9000, f * (6 + 4 * v)), t); lp.frequency.setTargetAtTime(Math.min(4000, f * 3), t + 0.02, 0.25);
    out.gain.value = 1;
    const B2 = 0.0004; // 倍音のずれ
    const parts = [[1, 1, 1.6], [2, 0.5, 1.0], [3, 0.28, 0.6], [4, 0.16, 0.4], [5, 0.1, 0.28], [6, 0.06, 0.2]];
    for (const [n, amp, decay] of parts) {
      const fn = f * n * Math.sqrt(1 + B2 * n * n);
      if (fn > 12000) continue;
      const g = ctx.createGain(), peak = 0.028 * v * amp, dk = decay * Math.min(1.5, 440 / f + 0.5);
      g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(peak, t + 0.003);
      g.gain.setTargetAtTime(peak * 0.25, t + 0.004, dk * 0.18); // 叩いた直後に一段落ちる
      g.gain.setTargetAtTime(0.0001, t + 0.004 + dk * 0.5, dk * 0.6); // その後ゆっくり減衰
      g.gain.setTargetAtTime(0.00001, Math.max(t + 0.01, end - 0.1), 0.025); // 鍵盤を離すとダンパーで止まる
      for (const det of n === 1 ? [-1.6, 1.6] : [0]) { // 基音は弦2本ぶん
        const o = ctx.createOscillator(); o.type = 'sine'; o.frequency.value = fn; o.detune.value = det;
        o.connect(g); o.start(t); o.stop(end + 0.02);
      }
      g.connect(lp);
    }
    lp.connect(out).connect(B);
    this.noise(B, t, 0.015, { vol: 0.03 * v, type: 'bandpass', f: Math.min(3000, f * 2), q: 1.5 }); // ハンマーの「コッ」
  }

  // ---- ドラム（生の楽器に近い音） ----
  // バスドラム：皮の胴鳴り（音程が下がりながら響く）＋ビーターの当たる「ドッ」
  _kick(B, t, v) {
    const ctx = this.ctx, o = ctx.createOscillator(), g = ctx.createGain();
    o.type = 'sine'; o.frequency.setValueAtTime(115, t); o.frequency.exponentialRampToValueAtTime(52, t + 0.09); o.frequency.exponentialRampToValueAtTime(44, t + 0.4);
    g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(0.6 * v, t + 0.004); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.42);
    o.connect(g).connect(B); o.start(t); o.stop(t + 0.45);
    this.tone(B, 72, t, 0.25, { type: 'triangle', vol: 0.12 * v, slide: 50 }); // 胴の低い響き
    this.noise(B, t, 0.018, { vol: 0.12 * v, type: 'lowpass', f: 2800, q: 0.7 }); // ビーターの当たり
  }
  // スネア：胴の2つの響き＋裏のスナッピー（響き線）のザーッ
  _snare(B, t, v) {
    this.tone(B, 185, t, 0.11, { type: 'triangle', vol: 0.16 * v, slide: 168 });
    this.tone(B, 330, t, 0.07, { type: 'sine', vol: 0.08 * v, slide: 300 });
    this.noise(B, t, 0.2, { vol: 0.13 * v, type: 'highpass', f: 1800, q: 0.6 });
    this.noise(B, t, 0.12, { vol: 0.09 * v, type: 'bandpass', f: 4800, q: 0.9 });
    this.noise(B, t, 0.012, { vol: 0.1 * v, type: 'bandpass', f: 1200, q: 1 }); // スティックの当たり
  }
  // クロススティック（ボサノバのリム）：木と金属の「コッ」
  _rim(B, t, v) {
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
    const hp = ctx.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 5500; hp.Q.value = 0.5;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(vol, t + a); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(hp);
    for (const [f, q, m] of [[7200, 2.5, 0.8], [10200, 2, 1], [13300, 1.5, 0.7]]) {
      const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = f; bp.Q.value = q;
      const bg = ctx.createGain(); bg.gain.value = m;
      hp.connect(bp).connect(bg).connect(g);
    }
    const air = ctx.createGain(); air.gain.value = 0.35; hp.connect(air).connect(g); // 全体の「サー」
    g.connect(B);
    src.start(t, Math.random() * 0.5); src.stop(t + dur + 0.02);
  }
  // ハイハット：スティックの先が当たる「チッ」＋短い「ツ」（閉じた音）／長く鳴る「シャーン」（開いた音）
  _hat(B, t, open, v) {
    this.noise(B, t, 0.006, { vol: 0.05 * v, type: 'bandpass', f: 3800, q: 1.5 }); // スティックの当たり
    if (open) {
      this._sizzle(B, t, 0.45, 0.09 * v, 0.004);
      this._metal(B, t, 0.35, 0.008 * v, 8000); // かすかな金属の鳴り
    } else {
      this._sizzle(B, t, 0.045 + Math.random() * 0.015, 0.1 * v);
      this._metal(B, t, 0.03, 0.006 * v, 9000);
    }
  }
  // クラッシュシンバル（ループの頭）：当たった瞬間の「バシャ」と、長く広がる「シャーン」
  _crash(B, t, v) {
    this.noise(B, t, 0.08, { vol: 0.07 * v, type: 'bandpass', f: 2500, q: 0.6 });
    this._sizzle(B, t, 1.8, 0.11 * v, 0.003);
    this.noise(B, t, 1.2, { vol: 0.03 * v, type: 'bandpass', f: 4500, q: 0.8 });
    this._metal(B, t, 1.4, 0.015 * v, 5000);
  }

  // ---- 効果音 ----
  _ok() { return this.ctx && !this.muted; }
  sfx(name, v = 1, arg1 = 0, arg2 = 0) {
    if (!this._ok() || v <= 0.02) return;
    const t = this.ctx.currentTime + 0.005, S = this.se;
    switch (name) {
      case 'step':
        this.tone(S, 520 + Math.random() * 60, t, 0.06, { type: 'sine', vol: 0.06 * v, slide: 700 });
        break;
      case 'roll':
        this.noise(S, t, 0.07, { vol: 0.12 * v, type: 'bandpass', f: 700, q: 2 });
        this.tone(S, 150 + Math.random() * 20, t, 0.1, { type: 'sine', vol: 0.18 * v, slide: 80 });
        this.tone(S, 900 + Math.random() * 100, t, 0.04, { type: 'triangle', vol: 0.03 * v });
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
      case 'chain': this._chain(t, v, arg1); break;
      case 'over': this._over(t); break;
      case 'win': this._win(t); break;
      case 'ui':
        this.tone(S, 880, t, 0.06, { type: 'triangle', vol: 0.08 });
        this.tone(S, 1320, t + 0.04, 0.08, { type: 'triangle', vol: 0.06 });
        break;
    }
  }
  _match(t, v, face, chain) {
    const S = this.se;
    const base = 60 + [0, 0, 2, 4, 5, 7, 9][face] + Math.min(chain - 1, 8) * 2;
    const arp = [0, 4, 7, 12, 16, 19];
    arp.forEach((iv, i) => {
      const f = mtof(base + iv);
      this.tone(S, f, t + i * 0.045, 0.45, { type: 'triangle', vol: 0.09 * v });
      this.tone(S, f * 2, t + i * 0.045, 0.3, { type: 'sine', vol: 0.03 * v });
    });
    for (let i = 0; i < 10; i++) {
      this.tone(S, 1800 + Math.random() * 3000, t + 0.15 + Math.random() * 0.5, 0.12, { type: 'sine', vol: 0.025 * v });
    }
    this.noise(S, t, 0.5, { vol: 0.05 * v, type: 'highpass', f: 6000, sweep: 12000 });
  }
  _one(t, v) {
    for (let i = 0; i < 6; i++) this.tone(this.se, mtof(84 + i * 3), t + i * 0.035, 0.2, { type: 'sine', vol: 0.06 * v });
  }
  _chain(t, v, chain) {
    const S = this.se;
    const root = 60 + Math.min(chain, 10);
    for (const [dt, ivs] of [[0, [0, 4, 7]], [0.14, [0, 4, 7]], [0.28, [5, 9, 12]], [0.42, [7, 12, 16]]]) {
      for (const iv of ivs) {
        this.tone(S, mtof(root + iv), t + dt, 0.32, { type: 'sawtooth', vol: 0.045 * v, filt: 2600, detune: 6 });
        this.tone(S, mtof(root + iv), t + dt, 0.32, { type: 'square', vol: 0.025 * v, filt: 2000, detune: -6 });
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
    this.step = 0;
    this.nextT = this.ctx.currentTime + 0.12;
    this.timer = setInterval(() => this._tick(), 25);
    if (this.onSongChange) this.onSongChange(this.song, this.def.title);
  }
  stop() { if (this.timer) clearInterval(this.timer); this.timer = null; }

  _tick() {
    const ctx = this.ctx;
    const stepDur = 60 / this.def.bpm / 4;
    const loopLen = this.gen.spb * 4 * this.gen.order.length;
    while (this.nextT < ctx.currentTime + 0.15) {
      if (this.step >= loopLen * this.loopsPerSong && this.onSongEnd) {
        this.onSongEnd(this.song);
        return;
      }
      this._playStep(this.step, this.nextT, stepDur);
      this.nextT += stepDur;
      this.step++;
    }
  }

  _deg(d) {
    const m = MODES[this.def.mode];
    return this.def.key + 12 * Math.floor(d / 7) + m[((d % 7) + 7) % 7];
  }

  _playStep(g, t0, sd) {
    const def = this.def, gen = this.gen, spb = gen.spb, B = this.bgm;
    const secLen = spb * 4;
    const loopLen = secLen * gen.order.length;
    const secName = gen.order[Math.floor((g % loopLen) / secLen)];
    const sec = secName === 'B' ? gen.B : gen.A;
    const local = g % secLen, bar = Math.floor(local / spb), s = local % spb;
    const lastBarOfLoop = (g % loopLen) >= loopLen - spb;
    let t = t0;
    if (def.swing && s % 2 === 1) t += def.swing * sd * 2;
    const chord = sec.chords[bar];
    const triad = [chord, chord + 2, chord + 4];

    // ドラム
    const dp = DRUMS[def.drums];
    const fill = lastBarOfLoop && s >= spb - 4 && def.drums !== 'none';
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
    const bs = (m, len, v = 0.2) => this._bass(B, mtof(m), t, sd * len, v * (0.92 + Math.random() * 0.16), def.bass === 'walk');
    switch (def.bass) {
      case 'pop': if (s === 0) bs(root, 6); else if (s === 6) bs(root, 2); else if (s === 8) bs(fifth, 4); else if (s === 12) bs(root + 12, 3, 0.15); break;
      case 'march': if (s % 4 === 0) bs(s % 8 === 0 ? root : fifth, 3); break;
      case 'root8': if (s % 2 === 0) bs(s === 14 ? fifth : root, 1.6, 0.17); break;
      case 'walk': if (s % 4 === 0) bs(this._deg(triad[(s / 4) % 3] + (s === 12 ? 1 : 0)) - 24, 3.5); break;
      case 'long': if (s === 0) bs(root, spb - 0.5, 0.18); break;
      case 'waltz': if (s === 0) bs(root, 4); else if (s === 4 || s === 8) bs(fifth + 12, 3, 0.1); break;
    }

    // パッド
    if (def.pad && s === 0) {
      for (const d of triad) {
        const f = mtof(this._deg(d) - 12);
        const len = sd * spb, hold = { hold: true, r: 0.25 };
        // オルガンの和音（8'・4'・2 2/3' のドローバーを重ねたような音）
        this._organ(B, f, t, len, 0.75, 'soft');
        // 後ろでやわらかく伸ばすホルンの和音
        this._horn(B, f, t, len, 0.2, 2);
      }
    }
    // アルペジオ
    if (def.arp && s % 2 === 0) {
      const seq = [triad[0], triad[1], triad[2], triad[0] + 7, triad[2], triad[1]];
      const d = seq[(s / 2) % seq.length];
      // ピアノの分散和音（次の音が鳴るまで少し響きを残す）
      const f = mtof(this._deg(d) + 12);
      this._piano(B, f, t, Math.max(0.5, sd * 4), 0.85 + Math.random() * 0.15 + (s % 8 === 0 ? 0.1 : 0));
    }

    // メロディ
    const n = sec.mel.get(local);
    if (n) {
      const loopNo = Math.floor(g / loopLen);
      const m = this._deg(n.deg) + 12;
      const dur = sd * n.len * 0.95;
      this._lead(mtof(m), t, dur, 1);
      if (secName === 'A2' || loopNo % 2 === 1) this._lead(mtof(this._deg(n.deg - 2) + 12), t, dur, 0.45);
    }
  }

  // ---- オルガン（パイプ／ドローバー） ----
  // 足の長さの違うパイプ（16'・8'・4'・2 2/3'・2'）を重ねる。鍵盤を押した瞬間の「カチッ」というキークリック、
  // 回転スピーカーのようなゆっくりした揺れ（音量と音程がわずかに波打つ）で、電子音ではなくオルガンらしく
  _organ(B, f, t, dur, v, reg = 'soft') {
    const ctx = this.ctx, end = t + Math.max(0.08, dur);
    const bars = reg === 'lead'
      ? [[0.5, 0.25], [1, 1], [2, 0.6], [3, 0.3], [4, 0.25]]
      : [[0.5, 0.45], [1, 1], [2, 0.45], [3, 0.15]];
    const out = ctx.createGain();
    out.gain.setValueAtTime(0.0001, t);
    out.gain.linearRampToValueAtTime(0.02 * v, t + 0.008); // オルガンは押した瞬間から鳴る
    out.gain.setValueAtTime(0.02 * v, Math.max(t + 0.01, end - 0.04));
    out.gain.linearRampToValueAtTime(0.0001, end);
    // 回転スピーカーの揺れ
    const trem = ctx.createGain(); trem.gain.value = 1;
    const lfo = ctx.createOscillator(), lg = ctx.createGain(), dg = ctx.createGain();
    lfo.frequency.value = 5.8 + Math.random() * 0.6; lg.gain.value = 0.12; dg.gain.value = 4;
    lfo.connect(lg).connect(trem.gain); lfo.start(t); lfo.stop(end + 0.03);
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = reg === 'lead' ? 5000 : 2500; lp.Q.value = 0.3;
    trem.connect(lp).connect(out).connect(B);
    for (const [r, amp] of bars) {
      const fn = f * r; if (fn < 30 || fn > 9000) continue;
      const o = ctx.createOscillator(); o.type = 'sine'; o.frequency.value = fn;
      lfo.connect(dg).connect(o.detune);
      const g = ctx.createGain(); g.gain.value = amp;
      o.connect(g).connect(trem); o.start(t); o.stop(end + 0.03);
    }
    this.noise(B, t, 0.008, { vol: 0.02 * v, type: 'bandpass', f: 2500, q: 0.8 }); // キークリック
  }

  // ---- フルート（息で鳴らす笛） ----
  // 基音が中心で倍音は少なめ（reedy＝リコーダー・ファイフのように奇数倍音が多め）。
  // 吹き始めの「フッ」というタンギングと、鳴っている間もかすかに混じる息の「サー」、遅れてかかるビブラート
  _flute(B, f, t, dur, v, det = 0, reedy = false) {
    const ctx = this.ctx, end = t + Math.max(0.1, dur);
    const att = Math.min(reedy ? 0.03 : 0.05, dur * 0.3), rel = Math.min(0.12, dur * 0.3);
    const out = ctx.createGain();
    out.gain.setValueAtTime(0.0001, t);
    out.gain.linearRampToValueAtTime(0.03 * v, t + att);
    out.gain.setTargetAtTime(0.025 * v, t + att, 0.1);
    out.gain.setTargetAtTime(0.0001, end - rel, rel / 3);
    out.connect(B);
    const vib = ctx.createGain();
    if (dur > 0.35) {
      const lfo = ctx.createOscillator(); lfo.frequency.value = 5 + Math.random() * 0.5;
      vib.gain.setValueAtTime(0, t); vib.gain.setValueAtTime(0, t + 0.2); vib.gain.linearRampToValueAtTime(9, t + 0.55);
      lfo.connect(vib); lfo.start(t); lfo.stop(end + 0.05);
    }
    const parts = reedy ? [[1, 1], [2, 0.12], [3, 0.22], [5, 0.06]] : [[1, 1], [2, 0.28], [3, 0.09], [4, 0.035]];
    for (const [n, amp] of parts) {
      if (f * n > 12000) continue;
      const o = ctx.createOscillator(); o.type = 'sine';
      o.frequency.setValueAtTime(f * n * 0.992, t); o.frequency.exponentialRampToValueAtTime(f * n, t + 0.04); // 息が入って音程が定まる
      o.detune.value = det; vib.connect(o.detune);
      const g = ctx.createGain(); g.gain.value = amp;
      o.connect(g).connect(out); o.start(t); o.stop(end + 0.05);
    }
    // 息：吹き始めの「フッ」と、鳴っている間の「サー」
    this.noise(B, t, att * 2 + 0.03, { vol: 0.014 * v, type: 'bandpass', f: Math.min(5000, f * 3), q: 1.2 });
    const src = ctx.createBufferSource(); src.buffer = this.noiseBuf; src.loop = true;
    const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = Math.min(6000, f * 2); bp.Q.value = 0.9;
    const bg = ctx.createGain(); bg.gain.setValueAtTime(0.0001, t); bg.gain.linearRampToValueAtTime(0.004 * v, t + att); bg.gain.setTargetAtTime(0.0001, end - rel, rel / 3);
    src.connect(bp).connect(bg).connect(B); src.start(t, Math.random() * 0.5); src.stop(end + 0.05);
  }

  // ---- マリンバ（木の板をマレットで叩く） ----
  // 板の基音（下の共鳴管で長めに響く）＋約4倍・約10倍の高い響き（すぐ消える）＋マレットの「トッ」
  _marimba(B, f, t, v) {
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

  _lead(f, t, dur, v) {
    const L = this.leadBus, type = this.def.lead;
    if (type === 'bell') {
      // マリンバ：メロディを1オクターブ下でも重ねて叩く（2台で厚みを出す）
      this._marimba(L, f, t, v);
      this._marimba(L, f / 2, t + 0.004, 0.5 * v);
    } else if (type === 'sawtooth') {
      // 金管（トランペット＋ホルン）とオルガンの組み合わせ
      this._horn(L, f, t, dur, 0.52 * v, 1, true);
      this._horn(L, f, t, dur, 0.46 * v, 1);
      this._organ(L, f, t, dur, 1.33 * v, 'lead');
    } else {
      // 笛（square＝リコーダー・ファイフのような明るい笛、triangle/sine＝フルート）：
      // 2本でわずかにずらして同じ旋律を吹き、1オクターブ下のアルトフルートがそっと支える
      const reedy = type === 'square';
      const w = v * (reedy ? 1.35 : 1.5);
      this._flute(L, f, t, dur, w, 3, reedy);
      this._flute(L, f, t + 0.006, dur, 0.7 * w, -4, reedy);
      if (f / 2 > 180) this._flute(L, f / 2, t, dur, 0.35 * w, 0, false);
    }
  }
}
