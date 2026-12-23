// 効果音と BGM（WebAudio でその場で合成するオリジナル曲 20 曲）。曲のデータ・曲の自動作成は songs.js
import { DRUMS, MODES, PARTS, PART_NAMES, SONGS, genSong, loopsFor, mtof } from './songs.js';
export { PARTS, PART_NAMES, SONGS };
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
// 同じ効果音を続けて鳴らす最短の間（秒）、0.25 秒の間に鳴らす数の上限、上限を超えても鳴らす大事な音
const SE_GAP = { step: 0.07, roll: 0.06, rollend: 0.05, land: 0.06, jump: 0.08, hop: 0.08, climb: 0.08, spawn: 0.1, push: 0.08, bump: 0.08, match: 0.08, chain: 0.12, one: 0.12 };
const SE_MAX = 5;
const SE_PRIO = { over: 1, win: 1, ui: 1, chain: 1, one: 1 };


// 録音の効果音の大きさ（合成の効果音と同じ条件で鳴らして、同じくらいの大きさになるよう測った値）
const SE_LV = { step: 0.064, roll: 0.185, rollend: 0.114, climb: 0.079, jump: 0.086, hop: 0.103, land: 0.240, push: 0.041, spawn: 0.281, bump: 0.040, match: 0.106, one: 0.093, chain: 0.17, over: 0.209, win: 0.095, ui: 0.074 };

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

  // 音の通り道を作る（テストではオフラインの ctx にも作って、曲を書き出して音量を測る）
  // 音の通り道を組む：効果音とBGMのバス、リバーブ、圧縮器、マスター音量。楽器の音色サンプルの読み込みも始める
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
  // 1つの音を鳴らす（発振器）。f 周波数・t 開始時刻・dur 長さ。o：波形・音量・立ち上がり・余韻・スライド・フィルタ・ビブラートなど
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
  // 効果音を、録音の音色で鳴らす（毎回ほんの少し高さを変えて、繰り返しが機械的に聞こえないようにする）。使えなければ false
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
      case 'match': {
        // 消した目と連鎖の数で高さが上がる分散和音（低い所はビブラフォン、高い所はグロッケン）と、ベルツリーのきらめき
        const base = 60 + [0, 0, 2, 4, 5, 7, 9][a1] + Math.min(a2 - 1, 8) * 2;
        if (a2 >= 2) {
          // 連鎖のとき：木琴・マリンバの音色で、短くはずむ分散和音
          [0, 4, 7, 12, 16, 19].forEach((iv, i) => this._note('marimba', base - 12 + iv, t + i * 0.04, L * 1.1, 0.16)); // 低めの音域
          this._hit('belltree', t + 0.1, L * 0.15);
          break;
        }
        [0, 4, 7, 12, 16, 19].forEach((iv, i) => {
          const m = base + iv;
          this._note(m <= 88 ? 'vibes' : 'glock', m, t + i * 0.045, L * (m <= 88 ? 1 : 0.8));
        });
        this._hit('belltree', t + 0.12, L * 0.3);
        break;
      }
      case 'one':
        for (let i = 0; i < 6; i++) this._note('glock', 84 + i * 3, t + i * 0.035, L);
        break;
      case 'chain': {
        // 連鎖：マリンバ（木琴）で短く「タラララン」。連鎖が増えるほど高く
        const root = 60 + Math.min(a1, 10); // 低めの音域
        [0, 4, 7, 12].forEach((iv, i) => this._note('marimba', root + iv, t + i * 0.04, L * (i === 3 ? 1.2 : 1), i === 3 ? 0.3 : 0.12));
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
  // そろった時の音（合成）。目と連鎖で音の高さが上がる
  _match(t, v, face, chain) {
    const S = this.se;
    const base = 60 + [0, 0, 2, 4, 5, 7, 9][face] + Math.min(chain - 1, 8) * 2;
    const arp = [0, 4, 7, 12, 16, 19];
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
    for (let i = 0; i < 6; i++) this.tone(this.se, mtof(84 + i * 3), t + i * 0.035, 0.2, { type: 'sine', vol: 0.06 * v });
  }
  // 連鎖の音（合成）。連鎖が増えるほど高く
  _chain(t, v, chain) {
    // 録音が読めていないときの連鎖：木琴らしい、すぐ減る丸い音で短く
    const root = 60 + Math.min(chain, 10);
    [0, 4, 7, 12].forEach((iv, i) => {
      const f = mtof(root + iv), tt = t + i * 0.04;
      this.tone(this.se, f, tt, 0.18, { type: 'sine', vol: 0.12 * v });
      this.tone(this.se, f * 4, tt, 0.05, { type: 'sine', vol: 0.03 * v });
    });
  }
  // ゲームオーバーの音（下がる音）
  _over(t) {
    [67, 63, 60, 55, 48].forEach((m, i) => this.tone(this.se, mtof(m), t + i * 0.16, 0.5, { type: 'triangle', vol: 0.12 }));
  }
  // 勝った時の音（上がるファンファーレ）
  _win(t) {
    [[0, 60], [0.12, 64], [0.24, 67], [0.36, 72], [0.6, 72], [0.72, 76], [0.84, 79], [0.96, 84]].forEach(([dt, m]) => {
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
}
