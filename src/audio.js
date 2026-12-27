// 効果音と BGM（WebAudio でその場で合成するオリジナル曲 20 曲）。効果音は audio-se.js、BGM は audio-bgm.js、楽器の合成は audio-synth.js。曲のデータは data/songs.js、音の鳴らし方の表は data/sounds.js、音の通り道の設定値は data/mixer.js、曲の自動作成は songs.js
import { Bgm } from './audio-bgm.js';
import { Drums } from './audio-drums.js';
import { Piano } from './audio-piano.js';
import { Sfx } from './audio-se.js';
import { Synth } from './audio-synth.js';
import { MIXER } from './data/mixer.js';
import { PARTS, SONG_MIX } from './data/songs.js';

// リバーブ用のインパルス応答（指数で減衰するノイズ）を作る。ctx：音の文脈、secs：長さ、decay：減衰の強さ
function impulse(ctx, secs, decay) {
  // 左右2つの音の列に、だんだん小さくなる雑音を入れる
  const len = Math.floor(ctx.sampleRate * secs);
  const buf = ctx.createBuffer(2, len, ctx.sampleRate);
  for (let ch = 0; ch < 2; ch++) {
    const d = buf.getChannelData(ch);
    for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, decay);
  }
  return buf;
}

// フィルタの設定値を動かすとき、1サンプルごとではなく128サンプルごとに計算する（音は変わらず、処理がとても軽くなる）
function lightFilters(ctx) {
  if (ctx._kRate) return;
  const mk = ctx.createBiquadFilter.bind(ctx);
  ctx.createBiquadFilter = () => {
    const f = mk();
    for (const prm of [f.frequency, f.Q, f.gain, f.detune]) { try { prm.automationRate = 'k-rate'; } catch (e) { /* 古いブラウザ */ } }
    return f;
  };
  ctx._kRate = true;
}
// 圧縮器を作る（set：設定値）
function compressor(ctx, set) {
  const c = ctx.createDynamicsCompressor();
  for (const k in set) c[k].value = set[k];
  return c;
}
// 波形を曲げる部品：入力 −1〜1 を n 点に分け、f の値に写す
function shaper(ctx, n, f) {
  const node = ctx.createWaveShaper(), half = (n - 1) / 2;
  node.curve = Float32Array.from({ length: n }, (_, i) => f(i / half - 1));
  return node;
}
// 1 秒ぶんの雑音（打楽器や風の音のもと）
function noiseBuffer(ctx) {
  const nb = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate), nd = nb.getChannelData(0);
  for (let i = 0; i < nd.length; i++) nd[i] = Math.random() * 2 - 1;
  return nb;
}

export class AudioSys {
  // 音の仕組み（AudioSys）の状態：音量・ミュート・曲・楽器の音色サンプル。音は init で初めて作る
  constructor() {
    this.ctx = null;
    this.bgmVol = 0.5; this.seVol = 0.8; this.muted = false;
    this.song = -1; this.timer = null; this.onSongChange = null; this.onSongEnd = null;
    this.loops = 2; this.trans = 0;
    this.stat = { late: 0, skipped: 0, minLead: 1 }; // 計測用（テストから見る）
    this.lookahead = 1.0; // 1秒先まで予約（画面の処理が重くても途切れない。止める時は曲ごとの音量を絞る）
    this.partVol = { melody: 1, piano: 1, chords: 1, bass: 1, drums: 1 };
  }

  // 初めて呼ぶ時に AudioContext を作る（ブラウザは利用者の操作の後でないと音を出せない）。止まっていれば再開する
  init() {
    if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume(); return; }
    const C = window.AudioContext || window.webkitAudioContext;
    if (!C) return;
    let ctx; try { ctx = new C({ latencyHint: MIXER.latency }); } catch (e) { ctx = new C(); }
    this._build((this.ctx = ctx));
  }

  // 音の通り道を組む：効果音とBGMのバス、リバーブ、圧縮器、マスター音量。楽器の音色サンプルの読み込みも始める
  // （テストではオフラインの ctx にも作って、曲を書き出して音量を測る）
  _build(ctx) {
    this.ctx = ctx;
    lightFilters(ctx);
    this._buildOut(ctx);
    this._buildSends(ctx);
    this._buildParts(ctx);
    this.noiseBuf = noiseBuffer(ctx);
    this._loadPiano(ctx);
    this._loadInst(ctx);
    this.applyVolume();
  }
  // 出口：BGM・効果音それぞれの圧縮器 → 合わせたリミッター → スピーカー
  _buildOut(ctx) {
    this.master = ctx.createGain();
    // BGM と効果音は別々に音量をならしてから混ぜる（効果音が鳴っても BGM が押し下げられないように）
    const comp = (this.bgmComp = compressor(ctx, MIXER.bgmComp));
    const seComp = (this.seComp = compressor(ctx, MIXER.seComp));
    // 音割れ防止：最後にリミッター（合わせた音が上限近くになった時だけ抑える）と、念のためのやわらかいクリップ
    const lim = (this.lim = compressor(ctx, MIXER.limiter));
    const { points, drive } = MIXER.clip, clip = shaper(ctx, points, (x) => Math.tanh(x * drive) / Math.tanh(drive));
    this.master.connect(lim).connect(clip).connect(ctx.destination);
    this.bgmIn = ctx.createGain(); this.bgmIn.gain.value = MIXER.bgmIn; this.bgmIn.connect(comp).connect(this.master);
    // 効果音だけの天井：効果音がいくら重なっても、ここで頭打ちにして BGM 側のリミッターを動かさない
    // （圧縮器は自動で音を持ち上げてしまうので、波形の形で天井を作る：小さい音はそのまま、大きい音だけ丸める）
    const { points: n, max, knee } = MIXER.seCeil;
    const seLim = (this.seLim = shaper(ctx, n, (x) => { const ax = Math.abs(x); return Math.sign(x) * (ax <= knee ? ax : knee + (max - knee) * Math.tanh((ax - knee) / (max - knee))); }));
    this.seIn = ctx.createGain(); this.seIn.gain.value = MIXER.seIn; this.seIn.connect(seComp).connect(seLim).connect(this.master);
  }
  // 響きと遅れ：効果音・BGM からリバーブへ、リードからディレイへ
  _buildSends(ctx) {
    const { reverb, seSoft: soft, delay } = MIXER;
    this.rev = ctx.createConvolver(); this.rev.buffer = impulse(ctx, reverb.secs, reverb.decay);
    const revOut = ctx.createGain(); revOut.gain.value = reverb.out;
    this.rev.connect(revOut).connect(this.master);

    // 効果音はやわらかく：高い所をなだらかに削ってから混ぜる
    this.se = ctx.createGain();
    const seSoft = ctx.createBiquadFilter(); seSoft.type = 'lowpass'; seSoft.frequency.value = soft.f; seSoft.Q.value = soft.q;
    this.se.connect(seSoft).connect(this.seIn);
    const seSend = ctx.createGain(); seSend.gain.value = reverb.se; this.se.connect(seSend).connect(this.rev);

    this.bgm = ctx.createGain(); this.bgm.connect(this.bgmIn);
    const bgmSend = ctx.createGain(); bgmSend.gain.value = reverb.bgm; this.bgm.connect(bgmSend).connect(this.rev);
    // リード用のディレイ
    this.dly = ctx.createDelay(1.0);
    const fb = ctx.createGain(); fb.gain.value = delay.feedback;
    const wet = ctx.createGain(); wet.gain.value = delay.wet;
    this.dly.connect(fb).connect(this.dly);
    this.dly.connect(wet).connect(this.bgm);
    this.leadBus = ctx.createGain();
  }
  // 声部ごとの音量（曲ごとのつり合い × 設定の音量）と、楽器の音で共有する部品
  _buildParts(ctx) {
    // 倍音を1つの発振器にまとめる波形の置き場（音を軽くする）、オルガン全体で共有する回転スピーカーの揺れ
    this.waves = {};
    this.rotary = ctx.createOscillator(); this.rotary.frequency.value = MIXER.rotary.rate; this.rotaryAmt = ctx.createGain(); this.rotaryAmt.gain.value = MIXER.rotary.depth;
    this.rotary.connect(this.rotaryAmt); this.rotary.start();
    // 弦楽器のビブラート（全部の弦の音で共有して軽く）
    this.strLfo = ctx.createOscillator(); this.strLfo.frequency.value = MIXER.strings.rate; this.strVib = ctx.createGain(); this.strVib.gain.value = MIXER.strings.depth;
    this.strLfo.connect(this.strVib); this.strLfo.start();
    this.parts = { melody: this.leadBus };
    for (const k of ['drums', 'bass', 'chords', 'piano']) { const g = ctx.createGain(); this.parts[k] = g; }
    this.songGain = null; this._routeSong();
  }

  // 設定の音量（BGM・効果音）とミュートを、音の通り道に反映する
  applyVolume() {
    if (!this.ctx) return;
    this.master.gain.value = this.muted ? 0 : 1;
    this.se.gain.value = this.seVol;
    this.bgm.gain.value = this.bgmVol * MIXER.bgmMax;
    // 声部の音量：曲ごとのつり合い（SONG_MIX）× 設定（partVol、1＝100%）
    const mix = (this.def && SONG_MIX[this.song]) || {};
    for (const k of PARTS) if (this.parts[k]) this.parts[k].gain.value = (mix[k] ?? 1) * (this.partVol[k] ?? 1);
  }
  setMuted(m) { this.muted = m; this.applyVolume(); } // 音を全部消す／戻す（設定の音量は変えない）

  // ---- 合成の部品 ----
  // 発振器 osc にやわらかいビブラートをかける（少し遅れてかかり始める）
  _vibrato(osc, t, dur, vib) {
    const lfo = this.ctx.createOscillator(), lg = this.ctx.createGain();
    lfo.frequency.value = 5.2; lg.gain.setValueAtTime(0, t); lg.gain.linearRampToValueAtTime(vib, t + Math.min(0.3, dur * 0.6));
    lfo.connect(lg).connect(osc.detune); lfo.start(t); lfo.stop(t + dur + 0.05);
  }
  // 発振器 osc を低い音だけ通すフィルタにつなぎ、そのフィルタを返す。fenv：管楽器のように、吹き始めはこもっていて息が入ると明るく開く
  _lowpass(osc, t, dur, { filt, q, fenv, fa }) {
    const bq = this.ctx.createBiquadFilter(); bq.type = 'lowpass'; bq.Q.value = q;
    if (fenv) { bq.frequency.setValueAtTime(fenv, t); bq.frequency.linearRampToValueAtTime(filt, t + Math.min(fa, dur * 0.6)); }
    else bq.frequency.value = filt;
    osc.connect(bq);
    return bq;
  }
  // 1つの音を鳴らす（発振器）。f 周波数・t 開始時刻・dur 長さ。o：波形・音量・立ち上がり・余韻・スライド・フィルタ・ビブラートなど
  tone(dest, f, t, dur, o = {}) {
    const ctx = this.ctx;
    const { type = 'sine', vol = 0.2, a = 0.005, r = 0.06, slide = 0, filt = 0, q = 1, detune = 0, hold = false, vib = 0, fenv = 0, fa = 0.08 } = o;
    const osc = ctx.createOscillator();
    osc.type = type; osc.frequency.setValueAtTime(f, t);
    if (detune) osc.detune.value = detune;
    if (vib && dur > 0.2) this._vibrato(osc, t, dur, vib);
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
    (filt ? this._lowpass(osc, t, dur, { filt, q, fenv, fa }) : osc).connect(g).connect(dest);
    osc.start(t); osc.stop(t + dur + 0.05);
  }
  // 表 list の発振器とノイズを重ねて鳴らす（合成の効果音 SE_SYNTH と太鼓 DRUM_SYNTH の形）。v：大きさ（fixed の音には掛けない）
  layers(dest, list, t, v) {
    for (const p of list) {
      const tt = t + (p.at || 0), o = { ...p.o, vol: p.fixed ? p.o.vol : p.o.vol * v };
      if (p.noise) this.noise(dest, tt, p.dur, o); else this.tone(dest, p.rand ? p.tone + Math.random() * p.rand : p.tone, tt, p.dur, o);
    }
  }
  // ノイズ（シャーッ・ザッ）を鳴らす。フィルタの種類・周波数・掃引を o で指定
  noise(dest, t, dur, o = {}) {
    const ctx = this.ctx;
    const { vol = 0.2, type = 'highpass', f = 5000, q = 1, sweep = 0 } = o;
    // 用意してある1秒の雑音を流し、フィルタで狙った高さだけ残す
    const src = ctx.createBufferSource(); src.buffer = this.noiseBuf;
    const bq = ctx.createBiquadFilter(); bq.type = type; bq.frequency.setValueAtTime(f, t); bq.Q.value = q;
    if (sweep) bq.frequency.exponentialRampToValueAtTime(sweep, t + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(bq).connect(g).connect(dest);
    // 毎回ちがう所から流して、同じ音のくり返しに聞こえないように
    src.start(t, Math.random() * 0.5); src.stop(t + dur + 0.02);
  }
}

// 効果音・BGM・楽器の合成は別のファイルに分けてあり、ここで1つにまとめる（どれも this は AudioSys）
for (const part of [Sfx, Bgm, Synth, Piano, Drums]) {
  for (const k of Object.getOwnPropertyNames(part.prototype)) if (k !== 'constructor') AudioSys.prototype[k] = part.prototype[k];
}
