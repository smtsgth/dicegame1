// ピアノ（AudioSys に混ぜる部品）：録音のピアノと、録音が読めるまでの合成のピアノ
import { PIANO_GAIN, PIANO_ONSET, PIANO_PLAY } from './data/sounds.js';
import { PIANO_BODY, PIANO_SYNTH } from './data/synth.js';
import { ftom } from './songs.js';
import { canLoad, loadPianoList, nearest } from './audio-samples.js';

export class Piano {
  // ---- ピアノ（実際のグランドピアノの録音） ----
  // Salamander Grand Piano V3（Alexander Holm, CC BY 3.0。assets/piano/README.md）を、短3度おきの16音（C4〜A7）で使う。
  // 間の音程は、近い録音の再生速度を変えて作る（最大で半音1.5個分なので、音色はほとんど変わらない）。
  // 録音を読み込み終わるまでの最初の数秒だけは、合成のピアノで鳴らす
  _piano(B, f, t, dur, v) {
    const S = this.pianoSmp, { range, bright: [top, mid, at, much], q, damp } = PIANO_PLAY;
    const midi = ftom(f);
    // 録音が無い高さ（C4 より 3 半音以上低い・A7 より 3 半音以上高い）は合成のピアノで鳴らす（ゲームの BGM では使わない高さ）
    if (!S || !S.ready || midi < range[0] || midi > range[1]) return this._pianoSynth(B, f, t, dur, v);
    const ctx = this.ctx, end = t + dur, best = nearest(S.list, midi);
    const src = ctx.createBufferSource(); src.buffer = best.buf; src.playbackRate.value = Math.pow(2, (midi - best.midi) / 12);
    // 強く弾くほど大きく明るく（録音は1つの強さなので、音量と高い音の量で強弱をつける）
    const lp = this._filter('lowpass', Math.min(top, mid * Math.pow(2, (v - at) * much)), q);
    const g = ctx.createGain(), lvl = PIANO_GAIN * best.gain * v * v;
    g.gain.setValueAtTime(lvl, t);
    // 鍵盤を離すとダンパーが弦を止める（すっと消える）
    g.gain.setTargetAtTime(0, Math.max(t + 0.02, end - damp[0]), damp[1]);
    src.connect(lp).connect(g).connect(B);
    src.start(t, PIANO_ONSET); src.stop(end + 0.5);
  }
  // ピアノの録音を読み込む
  _loadPiano(ctx) {
    const S = (this.pianoSmp = { ready: false, list: [] }); if (!canLoad(ctx)) return;
    loadPianoList(ctx).then((list) => { if (this.pianoSmp === S) Object.assign(S, { list, ready: true }); }).catch(() => {});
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
    const { center, peak: loud, pan: { oct, max }, long, open, fall, feel } = PIANO_SYNTH, high = Math.log2(f / center); // high：真ん中のドから何オクターブ高いか
    const dk = Math.min(long.max, long.at / f + long.add), peak = loud * v; // dk：響く長さ（低い音ほど長い）
    // 低い音は左、高い音は右へ少し振って、響板へ送る
    const pan = ctx.createStereoPanner(); pan.pan.value = Math.max(-max, Math.min(max, high * oct));
    pan.connect(this._pianoBody(B)); B = pan;
    // 本体：基音と低い倍音。強く弾くほど明るく、時間とともに高い倍音から消えてまろやかになる
    const lp = this._filter('lowpass', null, open.q);
    lp.frequency.setValueAtTime(Math.min(open.top, f * (open.times[0] + open.times[1] * v)), t); lp.frequency.setTargetAtTime(Math.max(f * open.shut[0], Math.min(open.shutTop, f * open.shut[1])), t + open.wait, open.secs * dk);
    const g = this._swell(t, peak, fall.att);
    g.gain.setTargetAtTime(peak * fall.first, t + fall.wait, dk * fall.quick); // 叩いた直後に一段落ちる
    g.gain.setTargetAtTime(0.0001, t + fall.wait + dk * fall.then, dk * fall.slow); // その後ゆっくり減衰
    g.gain.setTargetAtTime(0.00001, Math.max(t + 0.01, end - fall.damp[0]), fall.damp[1]); // 鍵盤を離すとダンパーで止まる
    this._pianoStrings(f, t, end).connect(lp).connect(g).connect(B);
    this._pianoShine(B, f, t, end, { vol: peak * v, high, dk });
    // フェルトのハンマーが弦に当たる「コッ」（強く弾くほど明るい）と、響板の低い「トン」
    this.noise(B, t, feel.hammer.secs, { vol: feel.hammer.vol * v * v, type: 'bandpass', f: Math.min(feel.hammer.top, f * (feel.hammer.times[0] + feel.hammer.times[1] * v)), q: feel.hammer.q });
    this.noise(B, t, feel.board.secs, { vol: feel.board.vol * v, type: 'lowpass', f: feel.board.f, q: feel.board.q });
    // ダンパーが弦に触れる「スッ」（とても小さく）
    if (dur > feel.damper.from) this.noise(B, end - fall.damp[0], feel.damper.secs, { vol: feel.damper.vol * v, type: 'bandpass', f: Math.min(feel.damper.top, f * feel.damper.times), q: feel.damper.q });
  }
  // 弦：真ん中より上は3本、下は2本を、わずかにずらしてうなる。まとめた出口を返す
  _pianoStrings(f, t, end) {
    const { center, strings: { few, many, manyFrom, vary, level } } = PIANO_SYNTH, ctx = this.ctx, w = this._wave('piano');
    // うなりの速さが音の高さによらず同じくらいになるよう、高い音ほどずれを小さくする
    const strings = f > manyFrom ? many : few, sc = Math.min(1, center / f);
    const sg = ctx.createGain(); sg.gain.value = level / strings.length;
    for (const c of strings) {
      const o = ctx.createOscillator(); o.setPeriodicWave(w); o.frequency.value = f; o.detune.value = (c + (Math.random() - 0.5) * vary) * sc;
      o.connect(sg); o.start(t); o.stop(end + 0.02);
    }
    return sg;
  }
  // 高い倍音の層：叩いた直後だけ鳴ってすぐ消える。弦の硬さで少し高めにずれる（高い音 high ほど強く）
  _pianoShine(B, f, t, end, { vol, high, dk }) {
    const { vol: level, det: [lo, hi], stiff, att, wait, fall, last } = PIANO_SYNTH.hi, w = this._wave('pianoHi');
    const o = this.ctx.createOscillator(), g = this._swell(t, vol * level, att);
    o.setPeriodicWave(w); o.frequency.value = f; o.detune.value = Math.max(lo, Math.min(hi, stiff[0] + stiff[1] * high));
    g.gain.setTargetAtTime(0.00001, t + wait, fall[0] + fall[1] * dk);
    o.connect(g).connect(B); o.start(t); o.stop(Math.min(end, t + last[0] * dk + last[1]) + 0.02);
  }
  // ピアノの響板と胴（声部の出口ごとに1つ作って、全部の音で共有する）
  _pianoBody(B) {
    if (!this._pbody) this._pbody = new WeakMap();
    let n = this._pbody.get(B);
    if (n) return n;
    const ctx = this.ctx, { level, lo, mid, hs, ring } = PIANO_BODY;
    n = ctx.createGain(); n.gain.value = level; // 左右に振った分（中央で左右それぞれ約0.7倍）と高い所を丸めた分を戻して、前と同じ大きさに
    // 響板が得意な帯域（低めの胴鳴りと、明るさの出る中高域）を少し持ち上げ、とても高い所は少し丸める
    const low = this._filter('peaking', ...lo), middle = this._filter('peaking', ...mid), shelf = this._filter('highshelf', hs[0], null, hs[1]);
    n.connect(low).connect(middle).connect(shelf).connect(B);
    // 胴鳴り：ごく短い響きを少しだけ混ぜる
    const cv = ctx.createConvolver(); cv.buffer = this._bodyRing();
    const wet = ctx.createGain(); wet.gain.value = ring.wet;
    shelf.connect(cv).connect(wet).connect(B);
    this._pbody.set(B, n);
    return n;
  }
  // 胴鳴りの響き（左右で別の、こもった雑音が減っていく形）。1度だけ作って使い回す
  _bodyRing() {
    if (this._sbBuf) return this._sbBuf;
    const { secs, fall, soft } = PIANO_BODY.ring, rate = this.ctx.sampleRate, len = Math.floor(rate * secs), buf = this.ctx.createBuffer(2, len, rate);
    for (let ch = 0; ch < 2; ch++) {
      const d = buf.getChannelData(ch); let y = 0; // y：前の値に少しずつ近づけて、高い音を減らした雑音
      for (let i = 0; i < len; i++) { y += soft * ((Math.random() * 2 - 1) - y); d[i] = y * Math.exp(-i / (rate * fall)); }
    }
    return (this._sbBuf = buf);
  }
}
