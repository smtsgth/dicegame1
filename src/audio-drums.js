// 太鼓とシンバル（AudioSys に混ぜる部品）。録音があればそれを、読めない時は合成の音を鳴らす
import { DRUM_GAIN } from './data/sounds.js';
import { CRASH, DRUM_SYNTH, HAT, KICK_SKIN, METAL, SIZZLE } from './data/synth.js';

export class Drums {
  // ---- ドラム（生の楽器に近い音） ----
  // バスドラム：皮の胴鳴り（音程が下がりながら響く）＋ビーターの当たる「ドッ」
  _kick(B, t, v) {
    if (this._smpDrum('kick', B, t, v)) return;
    const { pitch: [from, ...drops], vol, att, fall } = KICK_SKIN, o = this.ctx.createOscillator(), g = this._swell(t, vol * v, att);
    o.type = 'sine'; o.frequency.setValueAtTime(from, t);
    for (const [f, at] of drops) o.frequency.exponentialRampToValueAtTime(f, t + at);
    g.gain.exponentialRampToValueAtTime(0.0001, t + fall);
    o.connect(g).connect(B); o.start(t); o.stop(t + fall + 0.03);
    this.layers(B, DRUM_SYNTH.kick, t, v);
  }
  // スネアとリム（クロススティック）：重ねる音は DRUM_SYNTH の表のとおり
  _snare(B, t, v) { if (!this._smpDrum('snare', B, t, v)) this.layers(B, DRUM_SYNTH.snare, t, v); }
  _rim(B, t, v) { if (!this._smpDrum('rim', B, t, v)) this.layers(B, DRUM_SYNTH.rim, t, v); }
  // シンバルの金属音：ずれた高さの四角波を重ね、高い所だけ通す（本物のシンバルの複雑な倍音に近づける）
  _metal(B, t, dur, vol, hp) {
    const ctx = this.ctx, mix = ctx.createGain(); mix.gain.value = METAL.level;
    const bp = this._filter('bandpass', ...METAL.band), hi = this._filter('highpass', hp), g = this._swell(t, vol, 0.002);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    for (const r of METAL.ratios) {
      const o = ctx.createOscillator(); o.type = 'square'; o.frequency.value = METAL.base * r * METAL.scale; o.connect(mix); o.start(t); o.stop(t + dur + 0.02);
    }
    mix.connect(bp).connect(hi).connect(g).connect(B);
  }
  // シンバルの「シャー」：明るい雑音を、シンバル特有の響く高さ（約7k・10k・13kHz）に寄せる
  _sizzle(B, t, dur, vol, a = 0.001) {
    const ctx = this.ctx, src = ctx.createBufferSource(); src.buffer = this.noiseBuf;
    const hp = this._filter('highpass', ...SIZZLE.cut);
    const bp = this._filter('peaking', ...SIZZLE.ring); // シンバルの響く高さ
    const g = this._swell(t, vol, a); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(hp).connect(bp).connect(g).connect(B);
    src.start(t, Math.random() * 0.5); src.stop(t + dur + 0.02);
  }
  // ハイハット：スティックの先が当たる「チッ」＋短い「ツ」（閉じた音）／長く鳴る「シャーン」（開いた音）
  _hat(B, t, open, v) {
    if (this._smpDrum(open ? 'ohat' : 'hat', B, t, v)) return;
    if (open) {
      const { sizzle: [dur, vol, a], metal: [mDur, mVol, hp] } = HAT.open;
      this._sizzle(B, t, dur, vol * v, a);
      this._metal(B, t, mDur, mVol * v, hp); // かすかな金属の鳴り
    } else {
      const { dur, vary, o } = HAT.closed;
      this.noise(B, t, dur + Math.random() * vary, { ...o, vol: o.vol * v }); // 閉じた「ツ」（フィルタ1つで軽く）
    }
  }
  // クラッシュシンバル（ループの頭）：当たった瞬間の「バシャ」と、長く広がる「シャーン」
  _crash(B, t, v) {
    if (this._smpDrum('crash', B, t, v)) return;
    const { hit, sizzle: [dur, vol, a], wash, metal: [mDur, mVol, hp] } = CRASH;
    this.layers(B, hit, t, v);
    this._sizzle(B, t, dur, vol * v, a);
    this.layers(B, wash, t, v);
    this._metal(B, t, mDur, mVol * v, hp);
  }

  // 録音したドラム name を鳴らす
  _smpDrum(name, B, t, v) {
    const S = this.instSmp && this.instSmp.ready && this.instSmp.drums[name];
    if (!S) return false;
    const x = S[(this._rr = (this._rr || 0) + 1) % S.length]; // 同じ太鼓でも毎回少し違う叩き方の録音を順に使う
    const src = this.ctx.createBufferSource(); src.buffer = x.buf;
    const g = this.ctx.createGain(); g.gain.value = DRUM_GAIN[name] * x.gain * v;
    src.connect(g).connect(B); src.start(t);
    return true;
  }
}
