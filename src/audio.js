// 効果音と BGM（WebAudio でその場で合成するオリジナル曲 20 曲）。曲のデータは data/songs.js、音の鳴らし方の表は data/sounds.js、曲の自動作成は songs.js
import { nearest } from './audio-samples.js';
import { DRUMS, MODES, PARTS, PART_NAMES, SONGS, SONG_MIX } from './data/songs.js';
import { CHAIN, FACE_STEP, MATCH, ONE, OVER, SE_GAP, SE_LV, SE_MAX, SE_PRIO, SE_REC, SE_SYNTH, WIN } from './data/sounds.js';
import { genSong, loopsFor, mtof } from './songs.js';
export { PARTS, PART_NAMES, SONGS };

// リバーブ用のインパルス応答（指数で減衰するノイズ）を作る。ctx：音の文脈、secs：長さ、decay：減衰の強さ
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
// 旋律のある効果音を鳴らす関数の名前（合成の音・録音の音）。引数は (時刻, 音量, 目か連鎖の数, 連鎖の数)
const SYN_TUNE = { match: '_match', one: '_one', chain: '_chain', over: '_over', win: '_win' };
const SMP_TUNE = { match: '_matchSmp', one: '_oneSmp', chain: '_chainSmp', over: '_overSmp', win: '_winSmp' };
// そろった音の一番低い音（MIDI）：目 face と連鎖の数 chain が大きいほど高い
const matchBase = (face, chain) => MATCH.base + FACE_STEP[face] + Math.min(chain - 1, MATCH.chainMax) * MATCH.chainStep;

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
    // 音の処理にゆとりを持たせる（0.05 秒の余裕：重い瞬間でも音が途切れにくい。効果音の遅れは気にならない程度）
    let ctx; try { ctx = new C({ latencyHint: 0.05 }); } catch (e) { ctx = new C(); }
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
    const comp = (this.bgmComp = compressor(ctx, { threshold: -16, ratio: 4, attack: 0.005, release: 0.2 }));
    const seComp = (this.seComp = compressor(ctx, { threshold: -14, ratio: 4, attack: 0.003, release: 0.15 }));
    // 音割れ防止：最後にリミッター（合わせた音が上限近くになった時だけ抑える）と、念のためのやわらかいクリップ
    const lim = (this.lim = compressor(ctx, { threshold: -2, knee: 0, ratio: 20, attack: 0.002, release: 0.15 }));
    const clip = shaper(ctx, 1025, (x) => Math.tanh(x * 1.2) / Math.tanh(1.2));
    this.master.connect(lim).connect(clip).connect(ctx.destination);
    this.bgmIn = ctx.createGain(); this.bgmIn.gain.value = 1.2; this.bgmIn.connect(comp).connect(this.master);
    // 効果音だけの天井：効果音がいくら重なっても、ここで頭打ちにして BGM 側のリミッターを動かさない
    // （圧縮器は自動で音を持ち上げてしまうので、波形の形で天井を作る：小さい音はそのまま、大きい音だけ丸める）
    const CEIL = 0.32, KNEE = 0.2;
    const seLim = (this.seLim = shaper(ctx, 2049, (x) => { const ax = Math.abs(x); return Math.sign(x) * (ax <= KNEE ? ax : KNEE + (CEIL - KNEE) * Math.tanh((ax - KNEE) / (CEIL - KNEE))); }));
    this.seIn = ctx.createGain(); this.seIn.gain.value = 0.7; this.seIn.connect(seComp).connect(seLim).connect(this.master);

  }
  // 響きと遅れ：効果音・BGM からリバーブへ、リードからディレイへ
  _buildSends(ctx) {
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
  }
  // 声部ごとの音量（曲ごとのつり合い × 設定の音量）と、楽器の音で共有する部品
  _buildParts(ctx) {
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
  }

  // 設定の音量（BGM・効果音）とミュートを、音の通り道に反映する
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
  // ノイズ（シャーッ・ザッ）を鳴らす。フィルタの種類・周波数・掃引を o で指定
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
  // ---- 効果音 ----
  _ok() { return this.ctx && !this.muted; }
  // 効果音の間引き：同じ音が短い間に何度も鳴る時はまとめて1回にし、同時に鳴る数にも上限をつける
  // （音の部品を作りすぎると音の処理が追いつかず、BGM が途切れるため）
  // 同じ効果音が短い間に何度も鳴って濁らないよう、間隔を空ける（名前ごとの最小の間隔）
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
  // 効果音を鳴らす入口。name で種類（match・chain・jump など）、v 音量（距離で小さくなる）。録音の音色が読めていればそれを、無ければ合成音を使う
  sfx(name, v = 1, arg1 = 0, arg2 = 0) {
    if (this.muted || !this._ok() || v <= 0.02) return;
    if (!this._seGate(name, v)) return;
    const t = this.ctx.currentTime + 0.005, S = this.se;
    if (this._sfxSmp(name, t, v, arg1, arg2)) return;
    if (SYN_TUNE[name]) { this[SYN_TUNE[name]](t, v, arg1, arg2); return; }
    for (const p of SE_SYNTH[name] || []) {
      const tt = t + (p.at || 0), o = { ...p.o, vol: p.fixed ? p.o.vol : p.o.vol * v };
      if (p.noise) this.noise(S, tt, p.dur, o); else this.tone(S, p.rand ? p.tone + Math.random() * p.rand : p.tone, tt, p.dur, o);
    }
  }
  // ---- 録音の効果音 ----
  // 録音は assets/se/（手で叩くフレームドラム・スリットドラム・ボンゴ・シェイカー・ベルツリー・ウィンドチャイム、
  // 旋律はそっと叩いたグロッケン・やわらかいマレットのビブラフォン、BGM のマリンバ・ホルン。出どころは assets/se/README.md）。読み込み前は合成の音で鳴らす
  // 録音した効果音（打楽器など）を1回鳴らす。rate で高さを変える
  _hit(id, t, vol, rate = 1) {
    const x = this.instSmp.se[id];
    if (!x) return;
    const src = this.ctx.createBufferSource(); src.buffer = x.buf; src.playbackRate.value = rate;
    // 立ち上がりを 6ms かけてふわっと（叩いた瞬間の硬い「カッ」をやわらげる）
    const g = this.ctx.createGain(); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(x.gain * vol, t + 0.006);
    src.connect(g).connect(this.se); src.start(t);
  }
  // 録音した楽器の音を、MIDI 音番号 m の高さで鳴らす
  _note(inst, m, t, vol, dur = 0) {
    const S = this.instSmp.inst[inst];
    if (!S) return;
    // 録音の範囲から少し外れても、効果音では再生速度を変えて鳴らす
    const best = nearest(S.list, m), src = this.ctx.createBufferSource(); src.buffer = best.buf;
    src.playbackRate.value = Math.pow(2, (m - best.midi) / 12);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.1 * best.gain * vol, t + 0.006); // どの楽器も2乗平均 0.1 くらいにそろう
    if (dur > 0) g.gain.setTargetAtTime(0, t + dur, 0.06);
    src.connect(g).connect(this.se); src.start(t);
    src.stop(t + (dur > 0 ? dur + 0.4 : best.buf.duration / src.playbackRate.value) + 0.02);
  }
  // 効果音を、録音の音色で鳴らす（毎回ほんの少し高さを変えて、繰り返しが機械的に聞こえないようにする）。使えなければ false
  _sfxSmp(name, t, v, a1, a2) {
    if (!this.instSmp || !this.instSmp.ready || !this.instSmp.se.handhi) return false;
    const L = v * SE_LV[name], r = () => 1 + (Math.random() - 0.5) * 0.08; // 毎回少しだけ高さを変えて、同じ音の繰り返しに聞こえないように
    if (SE_REC[name]) {
      for (const { hit, note, midi, at = 0, vol = 1, rate = 1 } of SE_REC[name]) {
        if (hit) this._hit(hit, t + at, L * vol, rate * r()); else this._note(note, midi, t + at, L * vol);
      }
      return true;
    }
    if (!SMP_TUNE[name]) return false;
    this[SMP_TUNE[name]](t, L, a1, a2);
    return true;
  }
  // そろった（録音）：消した目と連鎖の数で高さが上がる分散和音（低い所はビブラフォン、高い所はグロッケン）と、ベルツリーのきらめき
  _matchSmp(t, L, face, chain) {
    const base = matchBase(face, chain);
    if (chain >= 2) { // 連鎖のとき：木琴・マリンバの音色で、短くはずむ分散和音（低めの音域）
      MATCH.arp.forEach((iv, i) => this._note('marimba', base - 12 + iv, t + i * 0.04, L * 1.1, 0.16));
      this._hit('belltree', t + 0.1, L * 0.15);
      return;
    }
    MATCH.arp.forEach((iv, i) => {
      const m = base + iv;
      this._note(m <= 88 ? 'vibes' : 'glock', m, t + i * 0.045, L * (m <= 88 ? 1 : 0.8));
    });
    this._hit('belltree', t + 0.12, L * 0.3);
  }
  _oneSmp(t, L) { for (let i = 0; i < ONE.count; i++) this._note('glock', ONE.from + i * ONE.step, t + i * ONE.gap, L); }
  // 連鎖（録音）：マリンバ（木琴）で短く「タラララン」。連鎖が増えるほど高く
  _chainSmp(t, L, chain) {
    const root = CHAIN.base + Math.min(chain, CHAIN.max); // 低めの音域
    CHAIN.arp.forEach((iv, i) => this._note('marimba', root + iv, t + i * CHAIN.gap, L * (i === 3 ? 1.2 : 1), i === 3 ? 0.3 : 0.12));
  }
  _overSmp(t, L) { OVER.notes.forEach((m, i) => this._note('vibes', m, t + i * OVER.gap, L)); }
  // 勝ち（録音）：やわらかい金管（BGM のホルン）とビブラフォンのファンファーレ、最後にウィンドチャイム
  _winSmp(t, L) {
    WIN.forEach(([dt, m]) => {
      this._note('horn', m, t + dt, L, dt < 0.9 ? 0.3 : 0.8);
      this._note('vibes', m - 12, t + dt, L * 0.7);
    });
    this._hit('chimes', t + 0.96, L * 0.5);
  }
  // そろった時の音（合成）。目と連鎖で音の高さが上がる
  _match(t, v, face, chain) {
    const S = this.se;
    const base = matchBase(face, chain);
    const { arp } = MATCH;
    if (chain >= 2) { arp.forEach((iv, i) => this._marimba(S, mtof(base - 12 + iv), t + i * 0.04, 1.6 * v)); return; } // 連鎖：木琴・マリンバ
    arp.forEach((iv, i) => {
      const f = mtof(base + iv);
      this.tone(S, f, t + i * 0.045, 0.45, { type: 'triangle', vol: 0.09 * v });
      this.tone(S, f * 2, t + i * 0.045, 0.3, { type: 'sine', vol: 0.03 * v });
    });
    for (let i = 0; i < 5; i++) {
      this.tone(S, 1800 + Math.random() * 3000, t + 0.15 + Math.random() * 0.5, 0.12, { type: 'sine', vol: 0.03 * v });
    }
    this.noise(S, t, 0.5, { vol: 0.05 * v, type: 'highpass', f: 6000, sweep: 12000 });
  }
  // 1の目のおまけの音（高い音のきらめき）
  _one(t, v) {
    for (let i = 0; i < ONE.count; i++) this.tone(this.se, mtof(ONE.from + i * ONE.step), t + i * ONE.gap, 0.2, { type: 'sine', vol: 0.06 * v });
  }
  // 連鎖の音（合成）。連鎖が増えるほど高く
  _chain(t, v, chain) {
    // 録音が読めていないときの連鎖：木琴らしい、すぐ減る丸い音で短く
    const root = CHAIN.base + Math.min(chain, CHAIN.max);
    CHAIN.arp.forEach((iv, i) => {
      const f = mtof(root + iv), tt = t + i * CHAIN.gap;
      this.tone(this.se, f, tt, 0.18, { type: 'sine', vol: 0.12 * v });
      this.tone(this.se, f * 4, tt, 0.05, { type: 'sine', vol: 0.03 * v });
    });
  }
  // ゲームオーバーの音（下がる音）
  _over(t) {
    OVER.notes.forEach((m, i) => this.tone(this.se, mtof(m), t + i * OVER.gap, 0.5, { type: 'triangle', vol: 0.12 }));
  }
  // 勝った時の音（上がるファンファーレ）
  _win(t) {
    WIN.forEach(([dt, m]) => {
      this.tone(this.se, mtof(m), t + dt, 0.4, { type: 'square', vol: 0.06, filt: 3000 });
      this.tone(this.se, mtof(m - 12), t + dt, 0.4, { type: 'triangle', vol: 0.08 });
    });
    this.noise(this.se, t + 0.96, 1.5, { vol: 0.1, type: 'highpass', f: 6000 });
  }

  // ---- BGM ----
  // 曲 i を鳴らし始める（前の曲は止める）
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
  // 曲を止める（予約済みの音は素早く絞って、切り替えがすぐ聞こえるように）
  stop() {
    if (this.timer) clearInterval(this.timer); this.timer = null;
    // 先まで予約してある音は、曲ごとの音量を素早く絞って消す（曲の切り替えがすぐ聞こえるように）
    if (this.ctx && this.songGain) { const t = this.ctx.currentTime; this.songGain.gain.setValueAtTime(this.songGain.gain.value, t); this.songGain.gain.linearRampToValueAtTime(0, t + 0.05); this._routeSong(); }
  }
  // 曲ごとの音量のつまみを新しく作り、各声部をつなぎ直す（古いつまみは絞ったまま捨てる）
  // 曲ごとの音の通り道（音量）を新しく作り、前の曲のものと入れ替える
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

  // 曲の先読みの予約：少し先の拍まで、小節ごとに音を予約していく（一定間隔のタイマーで呼ばれる）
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

  // 音階の度数 d を、曲の調（key・mode・移調）に合わせた MIDI 音番号にする
  _deg(d) {
    const m = MODES[this.def.mode];
    return this.def.key + this.trans + 12 * Math.floor(d / 7) + m[((d % 7) + 7) % 7];
  }

  // 曲の1ステップ（16分音符）ぶんの音を予約する：メロディ・ピアノ・コード・ベース・ドラムの各声部
  _playStep(g, t0, sd) {
    const def = this.def, gen = this.gen, spb = gen.spb;
    const secLen = spb * 4;
    const loopLen = secLen * gen.order.length;
    const loopNo = Math.floor(g / loopLen);
    const secName = gen.order[Math.floor((g % loopLen) / secLen)];
    // 周ごとに変化をつける：奇数周のサビ前（B）は別の旋律（C）、4周に1回は A2 をドラム抜きの静かな場面に、
    // 3周以上ある曲の最後の周は全音上げて盛り上げる
    const sec = secName === 'B' ? (loopNo % 2 === 1 ? gen.C : gen.B) : gen.A;
    const quiet = secName === 'A2' && loopNo % 4 === 2;
    this.trans = this.loops >= 3 && loopNo === this.loops - 1 ? 2 : 0;
    const local = g % secLen, bar = Math.floor(local / spb), s = local % spb; // s：小節の中の何ステップ目か
    let t = t0;
    if (def.swing && s % 2 === 1) t += def.swing * sd * 2;
    const chord = sec.chords[bar], triad = [chord, chord + 2, chord + 4];
    this._drumStep(t, s, { quiet, fill: (g % loopLen) >= loopLen - spb && s >= spb - 4 && def.drums !== 'none', crash: g % loopLen === 0 && g > 0 });
    this._bassStep(t, s, sd, triad);
    if (s === 0) this._chordStep(t, sd * spb, triad);
    if (def.arp && s % 2 === 0) this._arpStep(t, s, sd, triad);
    const n = sec.mel.get(local);
    if (n) this._melodyStep(t, sd * n.len * 0.95, n.deg, secName === 'A2' || loopNo % 2 === 1);
  }
  // ドラム。quiet：ドラム抜き／fill：周の終わりのおかず／crash：周の頭のシンバル
  _drumStep(t, s, { quiet, fill, crash }) {
    const B = this.parts.drums, { drums } = this.def, dp = quiet ? DRUMS.none : DRUMS[drums];
    // 人が叩くように：拍の頭を少し強く、毎回わずかに強さを揺らす
    const hum = () => 0.88 + Math.random() * 0.24;
    const acc = s % 4 === 0 ? 1 : 0.8;
    if (dp.k[s] === 'x') this._kick(B, t, hum() * (s === 0 ? 1 : 0.9));
    if (dp.s[s] === 'x' || fill) {
      if (drums === 'bossa' && !fill) this._rim(B, t, hum());
      else this._snare(B, t, hum() * (fill ? 0.7 + 0.3 * ((s % 4) / 3) : 1));
    }
    if (dp.h[s] === 'x' || dp.h[s] === 'o') this._hat(B, t, dp.h[s] === 'o', hum() * acc);
    if (crash) this._crash(B, t, 1);
  }
  // ベース：曲ごとの弾き方（def.bass）
  _bassStep(t, s, sd, triad) {
    const { bass } = this.def, root = this._deg(triad[0]) - 24, fifth = this._deg(triad[2]) - 24;
    const bs = (m, len, v = 0.2) => this._bass(this.parts.bass, mtof(m), t, sd * len, v * (0.92 + Math.random() * 0.16), bass === 'walk');
    switch (bass) {
      case 'pop': if (s === 0) bs(root, 6); else if (s === 6) bs(root, 2); else if (s === 8) bs(fifth, 4); else if (s === 12) bs(root + 12, 3, 0.15); break;
      case 'march': if (s % 4 === 0) bs(s % 8 === 0 ? root : fifth, 3); break;
      case 'root8': if (s % 2 === 0) bs(s === 14 ? fifth : root, 1.6, 0.17); break;
      case 'walk': if (s % 4 === 0) bs(this._deg(triad[(s / 4) % 3] + (s === 12 ? 1 : 0)) - 24, 3.5); break;
      case 'long': if (s === 0) bs(root, this.gen.spb - 0.5, 0.18); break;
      case 'waltz': if (s === 0) bs(root, 4); else if (s === 4 || s === 8) bs(fifth + 12, 3, 0.1); break;
    }
  }
  // 伴奏の和音（小節の頭）：弦楽器を土台に、やわらかいオルガンとホルンを重ねる（和音のない曲も弦だけで支える）
  _chordStep(t, len, triad) {
    const B = this.parts.chords, { pad } = this.def;
    triad.forEach((d, i) => {
      const f = mtof(this._deg(d) - 12);
      this._strings(B, f, t, len, pad ? 0.8 : 0.6, 0.3);
      if (pad) {
        this._organ(B, f, t, len, 0.45, 'soft');
        if (i !== 1) this._horn(B, f, t, len, 0.22, 1); // ホルンは根音と5度だけ（重くならないように）
      }
    });
  }
  // ピアノの分散和音（次の音が鳴るまで少し響きを残す）
  _arpStep(t, s, sd, triad) {
    const seq = [triad[0], triad[1], triad[2], triad[0] + 7, triad[2], triad[1]];
    const f = mtof(this._deg(seq[(s / 2) % seq.length]) + 12);
    this._piano(this.parts.piano, f, t, Math.max(0.5, sd * 4), 0.85 + Math.random() * 0.15 + (s % 8 === 0 ? 0.1 : 0));
  }
  // メロディ。harmony：3度下のハモりを付ける
  _melodyStep(t, dur, deg, harmony) {
    this._lead(mtof(this._deg(deg) + 12), t, dur, 1);
    if (harmony) this._lead(mtof(this._deg(deg - 2) + 12), t, dur, 0.45, true);
  }
}
