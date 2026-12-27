// 楽器と太鼓の合成（AudioSys に混ぜる部品）。ベース・ホルン・ピアノ・録音の楽器・ドラム・弦・オルガン・フルート・マリンバ・メロディ
import { CHORDS_TRIM, DRUM_GAIN, INST_PLAY, LEAD_HI_DB, LEAD_HI_FROM, LEAD_HI_TO, PIANO_GAIN, PIANO_ONSET } from './data/sounds.js';
import { BASS_TONE, BRASS, CRASH, DRUM_SYNTH, FLUTE, HAT, KICK_SKIN, LATE_VIB, MARIMBA_BARS, METAL, ORGAN, PIANO_BODY, PIANO_SYNTH, SIZZLE, STRINGS, WAVES } from './data/synth.js';
import { canLoad, loadInstruments, loadPianoList, nearest } from './audio-samples.js';

export class Synth {
  // ---- どの楽器も使う部品 ----
  // 周波数のフィルタ：type 種類（lowpass 低い所だけ通す など）、f 周波数（後で動かすなら null）、q 鋭さ、db 持ち上げる量（peaking・highshelf だけ）
  _filter(type, f, q = null, db = null) {
    const n = this.ctx.createBiquadFilter(); n.type = type;
    if (f !== null) n.frequency.value = f;
    if (q !== null) n.Q.value = q;
    if (db !== null) n.gain.value = db;
    return n;
  }
  // 音量のつまみ：時刻 t から att 秒で、無音から peak までふくらむ（いきなり鳴らすと「プツッ」と雑音が出るため）。その後の減り方は呼ぶ側で足す
  _swell(t, peak, att) {
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(peak, t + att);
    return g;
  }

  // ---- ベース（弦をはじく音） ----
  // 弦をはじいた瞬間は明るく、すぐ丸くなる（フィルタが閉じていく）。音量もはじいた後ゆっくり減る。音色の数値は BASS_TONE（upright：ウッドベース）
  _bass(B, f, t, dur, v, upright = false) {
    const T = BASS_TONE[upright ? 'upright' : 'electric'];
    if (this._smpNote(T.smp, B, f, t, dur, v)) return; // 録音があればそれで鳴らす（ほかの楽器も同じ。無いときは下の合成の音）
    const ctx = this.ctx, end = t + Math.max(0.08, dur);
    const lp = this._filter('lowpass', null, T.q);
    const top = Math.min(T.top[1], f * T.top[0]), low = Math.max(T.low[1], f * T.low[0]);
    lp.frequency.setValueAtTime(top, t); lp.frequency.setTargetAtTime(low, t + 0.01, T.close);
    const peak = v * T.peak, sus = peak * T.sus;
    const out = this._swell(t, peak, 0.006);
    out.gain.setTargetAtTime(sus, t + 0.02, T.fall);
    out.gain.setValueAtTime(sus, Math.max(t + 0.03, end - 0.05));
    out.gain.linearRampToValueAtTime(0.0001, end);
    // 弦の倍音（のこぎり波）＋胴の太さ
    const saw = ctx.createOscillator(); saw.type = 'sawtooth'; saw.frequency.value = f;
    const sg = ctx.createGain(); sg.gain.value = T.saw;
    const sub = ctx.createOscillator(); sub.type = T.body[0]; sub.frequency.value = f;
    const bg = ctx.createGain(); bg.gain.value = T.body[1];
    saw.connect(sg).connect(lp); sub.connect(bg).connect(lp);
    lp.connect(out).connect(B);
    for (const o of [saw, sub]) { o.start(t); o.stop(end + 0.02); }
    if (T.thump) this.noise(B, t, 0.035, { vol: v * T.thump, type: 'bandpass', f: 600, q: 1.2 }); // 指が弦をはじいて指板に当たる「ボッ」
  }

  // ---- ホルン（金管楽器） ----
  // 暗く丸い音：のこぎり波を、ホルンの響く高さ（約450Hz）を持ち上げたフィルタに通す。
  // 吹き始めは唇で音程を少し下からすくい上げ、息の「フッ」と一緒に音がふくらんで明るくなる。
  // players 人で少しずつずらして吹く（合奏の厚み）。長い音には遅れてゆるいビブラート。bright ならトランペット（音色の数値は BRASS）
  _horn(B, f, t, dur, v, players = 1, bright = false) {
    if (this._smpNote('horn', B, f, t, dur, v * Math.sqrt(players))) return;
    const T = BRASS[bright ? 'trumpet' : 'horn'], ctx = this.ctx, end = t + Math.max(0.12, dur);
    const att = Math.min(T.att, dur * 0.3), rel = Math.min(T.rel, dur * 0.3);
    const out = this._swell(t, 0.022 * v, att);
    out.gain.setTargetAtTime(0.017 * v, t + att, 0.15); // 吹き出しの少し後で落ち着く
    out.gain.setTargetAtTime(0.0001, end - rel, rel / 3);
    // 音色：楽器らしい響き（フォルマント）＋高い成分は削る。吹き始めは閉じていて、息が入ると開く
    const [ringF, ringQ, ringDb] = T.ring, [mul, lo, hi] = T.open;
    const pk = this._filter('peaking', ringF, ringQ, ringDb);
    const lp = this._filter('lowpass', null, 0.6);
    const open = Math.min(hi, Math.max(lo, f * mul));
    lp.frequency.setValueAtTime(open * 0.35, t); lp.frequency.linearRampToValueAtTime(open, t + att * 1.4); lp.frequency.setTargetAtTime(open * 0.85, t + att * 1.5, 0.3);
    pk.connect(lp).connect(out).connect(B);
    const w = this._wave(T.wave), vib = dur > LATE_VIB.brass.dur ? this._lateVibrato(t, end, LATE_VIB.brass) : null;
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
  // 吹き始めから from 秒は揺らさず、to 秒までに depth（音程の揺れ幅、セント）へ育つビブラート。発振器の detune につないで使う。rate・vary：揺れの速さと、毎回のばらつき
  _lateVibrato(t, end, { rate, vary, from, to, depth }) {
    const lfo = this.ctx.createOscillator(), vib = this.ctx.createGain(); lfo.frequency.value = rate + Math.random() * vary;
    vib.gain.setValueAtTime(0, t); vib.gain.setValueAtTime(0, t + from); vib.gain.linearRampToValueAtTime(depth, t + to);
    lfo.connect(vib); lfo.start(t); lfo.stop(end + 0.05);
    return vib;
  }

  // ---- 実際の楽器の録音で鳴らす（ピアノ以外） ----
  // 録音は assets/inst/（作り方と出どころは scripts/build-instruments.py と assets/inst/README.md）。
  // 楽器ごとに、近い高さの録音の再生速度を変えて音程を作る。録音の範囲から外れすぎる高さと、読み込み前は合成の音で鳴らす
  // 録音した楽器 inst の音を、周波数 f に合わせて再生速度を変えて鳴らす（det で少しずらして厚みを出す）
  _smpNote(inst, B, f, t, dur, v, det = 0) {
    const S = this.instSmp && this.instSmp.ready && this.instSmp.inst[inst];
    if (!S) return false;
    const midi = 69 + 12 * Math.log2(f / 440);
    if (midi < S.lo - 3 || midi > S.hi + 4) return false;
    const best = nearest(S.list, midi), ctx = this.ctx, P = INST_PLAY[inst];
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
  // 楽器・太鼓・効果音の録音を読み込んで、使える状態にする（読み込めるまで・読み込めない時は合成の音）
  _loadInst(ctx) {
    const S = (this.instSmp = { ready: false, inst: {}, drums: {}, se: {} }); if (!canLoad(ctx)) return;
    loadInstruments(ctx).then((r) => { if (this.instSmp === S) Object.assign(S, r, { ready: true }); }).catch(() => {}); // 読み込み中に作り直されていたら捨てる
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
    const ctx = this.ctx, end = t + dur, best = nearest(S.list, midi);
    const src = ctx.createBufferSource(); src.buffer = best.buf; src.playbackRate.value = Math.pow(2, (midi - best.midi) / 12);
    // 強く弾くほど大きく明るく（録音は1つの強さなので、音量と高い音の量で強弱をつける）
    const lp = this._filter('lowpass', Math.min(18000, 7000 * Math.pow(2, (v - 0.85) * 3)), 0.5);
    const g = ctx.createGain(), lvl = PIANO_GAIN * best.gain * v * v;
    g.gain.setValueAtTime(lvl, t);
    // 鍵盤を離すとダンパーが弦を止める（すっと消える）
    g.gain.setTargetAtTime(0, Math.max(t + 0.02, end - 0.05), 0.07);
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
    const { center, peak: loud, pan: { oct, max } } = PIANO_SYNTH, high = Math.log2(f / center); // high：真ん中のドから何オクターブ高いか
    const dk = Math.min(1.5, 440 / f + 0.5), peak = loud * v; // dk：響く長さ（低い音ほど長い）
    // 低い音は左、高い音は右へ少し振って、響板へ送る
    const pan = ctx.createStereoPanner(); pan.pan.value = Math.max(-max, Math.min(max, high * oct));
    pan.connect(this._pianoBody(B)); B = pan;
    // 本体：基音と低い倍音。強く弾くほど明るく、時間とともに高い倍音から消えてまろやかになる
    const lp = this._filter('lowpass', null, 0.4);
    lp.frequency.setValueAtTime(Math.min(9000, f * (5 + 4 * v)), t); lp.frequency.setTargetAtTime(Math.max(f * 1.5, Math.min(2600, f * 2.2)), t + 0.02, 0.25 * dk);
    const g = this._swell(t, peak, 0.003);
    g.gain.setTargetAtTime(peak * 0.3, t + 0.004, dk * 0.22); // 叩いた直後に一段落ちる
    g.gain.setTargetAtTime(0.0001, t + 0.004 + dk * 0.6, dk * 1.1); // その後ゆっくり減衰
    g.gain.setTargetAtTime(0.00001, Math.max(t + 0.01, end - 0.1), 0.03); // 鍵盤を離すとダンパーで止まる
    this._pianoStrings(f, t, end).connect(lp).connect(g).connect(B);
    this._pianoShine(B, f, t, end, { vol: peak * v, high, dk });
    // フェルトのハンマーが弦に当たる「コッ」（強く弾くほど明るい）と、響板の低い「トン」
    this.noise(B, t, 0.025, { vol: 0.016 * v * v, type: 'bandpass', f: Math.min(4500, f * (3 + 2 * v)), q: 0.9 });
    this.noise(B, t, 0.06, { vol: 0.01 * v, type: 'lowpass', f: 320, q: 0.7 });
    // ダンパーが弦に触れる「スッ」（とても小さく）
    if (dur > 0.12) this.noise(B, end - 0.1, 0.05, { vol: 0.0025 * v, type: 'bandpass', f: Math.min(2500, f * 2), q: 1.2 });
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
    const { vol: level, det: [lo, hi] } = PIANO_SYNTH.hi, w = this._wave('pianoHi');
    const o = this.ctx.createOscillator(), g = this._swell(t, vol * level, 0.002);
    o.setPeriodicWave(w); o.frequency.value = f; o.detune.value = Math.max(lo, Math.min(hi, 4 + 5 * high));
    g.gain.setTargetAtTime(0.00001, t + 0.003, 0.035 + 0.06 * dk);
    o.connect(g).connect(B); o.start(t); o.stop(Math.min(end, t + 0.6 * dk + 0.2) + 0.02);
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
  // 倍音の並び WAVES[name] から波形を作る（名前ごとに1度だけ作って使い回す）
  _wave(name) {
    if (!this.waves[name]) {
      const amps = WAVES[name];
      this.waves[name] = this.ctx.createPeriodicWave(new Float32Array(amps.length), Float32Array.from(amps));
    }
    return this.waves[name];
  }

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

  // ---- 弦楽器（ストリングス合奏） ----
  // 弓でこする弦の倍音（のこぎり波に近い並び）を、2人ぶん少しずらして重ねる。
  // 弓が当たって音がふくらむようにゆっくり立ち上がり、明るさも少しずつ開く。ビブラートは共有
  // att：立ち上がりの秒、voices：重ねる人数
  _strings(B, f, t, dur, v, att = 0.18, voices = 2) {
    if (this._smpNote('strings', B, f, t, dur, v * Math.sqrt(voices / 2))) return;
    const ctx = this.ctx, end = t + Math.max(0.15, dur);
    // 短い音では、立ち上がりと余韻を縮めて音の中に収める
    const a = Math.min(att, dur * 0.45), rel = Math.min(STRINGS.rel[1], Math.max(STRINGS.rel[0], dur * 0.3));
    const w = this._wave('strings');
    const lp = this._filter('lowpass', null, 0.5);
    const top = Math.min(STRINGS.bright[1], f * STRINGS.bright[0]);
    lp.frequency.setValueAtTime(top * 0.4, t); lp.frequency.linearRampToValueAtTime(top, t + a * 1.3);
    const g = this._swell(t, STRINGS.peak * v, a);
    g.gain.setTargetAtTime(0.0001, end - rel, rel / 3);
    for (const det of voices > 1 ? STRINGS.pair : [(Math.random() - 0.5) * 6]) {
      const o = ctx.createOscillator(); o.setPeriodicWave(w); o.frequency.value = f; o.detune.value = det;
      // 共有のビブラートにつなぎ、鳴り終わったら外す（つないだままだと、鳴り終わった音が残る）
      this.strVib.connect(o.detune);
      o.connect(lp); o.start(t); o.stop(end + 0.05);
      o.onended = () => { try { this.strVib.disconnect(o.detune); } catch (e) { /* なし */ } };
    }
    lp.connect(g).connect(B);
  }

  // ---- オルガン（パイプ／ドローバー） ----
  // 足の長さの違うパイプ（16'・8'・4'・2 2/3'・2'）を重ねる。鍵盤を押した瞬間の「カチッ」というキークリック、
  // 回転スピーカーのようなゆっくりした揺れ（音量と音程がわずかに波打つ）で、電子音ではなくオルガンらしく
  // オルガン（reg で音色）
  _organ(B, f, t, dur, v, reg = 'soft') {
    if (this._smpNote('organ', B, f, t, dur, v)) return;
    const ctx = this.ctx, end = t + Math.max(0.08, dur);
    // 1オクターブ下を基準にした倍音で、16'・8'・4'・2 2/3'・2' のパイプをまとめて1つの波形に
    const [wave, bright] = ORGAN[reg], peak = ORGAN.peak * v, w = this._wave(wave);
    const o = ctx.createOscillator(); o.setPeriodicWave(w); o.frequency.value = f / 2;
    const out = this._swell(t, peak, 0.008); // オルガンは押した瞬間から鳴る
    out.gain.setValueAtTime(peak, Math.max(t + 0.01, end - 0.04));
    out.gain.linearRampToValueAtTime(0.0001, end);
    const trem = ctx.createGain(); trem.gain.value = 1; this.rotaryAmt.connect(trem.gain); // 回転スピーカーの揺れ（共有）
    const lp = this._filter('lowpass', bright, 0.3);
    o.connect(trem).connect(lp).connect(out).connect(B);
    o.start(t); o.stop(end + 0.03);
    o.onended = () => { try { this.rotaryAmt.disconnect(trem.gain); } catch (e) { /* なし */ } };
    this.layers(B, ORGAN.click, t, v); // キークリック
  }

  // ---- フルート（息で鳴らす笛） ----
  // 基音が中心で倍音は少なめ（reedy＝リコーダー・ファイフのように奇数倍音が多め）。
  // 吹き始めの「フッ」というタンギングと、鳴っている間もかすかに混じる息の「サー」、遅れてかかるビブラート
  // フルート（reedy でリードの息っぽい音）
  _flute(B, f, t, dur, v, det = 0, reedy = false) {
    const T = FLUTE[reedy ? 'reedy' : 'plain'];
    if (this._smpNote(T.smp, B, f, t, dur, v, det)) return;
    const ctx = this.ctx, end = t + Math.max(0.1, dur);
    const att = Math.min(T.att, dur * 0.3), rel = Math.min(0.12, dur * 0.3);
    const out = this._swell(t, FLUTE.peak * v, att);
    out.gain.setTargetAtTime(FLUTE.sus * v, t + att, 0.1);
    out.gain.setTargetAtTime(0.0001, end - rel, rel / 3);
    // 基音が中心で倍音は少なめ（reedy＝リコーダー・ファイフのように奇数倍音が多め）を1つの波形に
    const w = this._wave(T.wave);
    const o = ctx.createOscillator(); o.setPeriodicWave(w); o.detune.value = det;
    o.frequency.setValueAtTime(f * 0.992, t); o.frequency.exponentialRampToValueAtTime(f, t + 0.04); // 息が入って音程が定まる
    if (dur > LATE_VIB.flute.dur) this._lateVibrato(t, end, LATE_VIB.flute).connect(o.detune);
    o.connect(out).connect(B); o.start(t); o.stop(end + 0.05);
    // 息：吹き始めの「フッ」と、続く「サー」
    this.noise(B, t, Math.min(dur, att * 2 + 0.25), { vol: 0.012 * v, type: 'bandpass', f: Math.min(5000, f * 2.5), q: 1 });
  }

  // ---- マリンバ（木の板をマレットで叩く） ----
  // 板の基音（下の共鳴管で長めに響く）＋約4倍・約10倍の高い響き（すぐ消える）＋マレットの「トッ」
  _marimba(B, f, t, v) {
    if (this._smpNote('marimba', B, f, t, 0, v)) return;
    const ctx = this.ctx;
    const tau = Math.max(0.12, Math.min(0.6, 0.28 * Math.sqrt(440 / f))); // 低い音ほど長く響く
    for (const [ratio, amp, k] of MARIMBA_BARS) {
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
  // 主旋律の音（曲ごとの lead の音色。light で軽く）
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
