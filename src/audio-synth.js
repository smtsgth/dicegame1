// 楽器の合成と、録音の楽器の鳴らし方（AudioSys に混ぜる部品）。ベース・ホルン・弦・オルガン・フルート・マリンバ・主旋律（ピアノは audio-piano.js、太鼓は audio-drums.js）
import { CHORDS_TRIM, INST_PLAY, INST_REACH, LEAD_HI_DB, LEAD_HI_FROM, LEAD_HI_TO } from './data/sounds.js';
import { BASS_PLAY, BASS_TONE, BRASS, FLUTE, LATE_VIB, LEAD, MARIMBA, MARIMBA_BARS, ORGAN, STRINGS, WAVES } from './data/synth.js';
import { canLoad, loadInstruments, nearest } from './audio-samples.js';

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
    const ctx = this.ctx, { shortest, att, rel, thump } = BASS_PLAY, end = t + Math.max(shortest, dur);
    const lp = this._filter('lowpass', null, T.q);
    const top = Math.min(T.top[1], f * T.top[0]), low = Math.max(T.low[1], f * T.low[0]);
    lp.frequency.setValueAtTime(top, t); lp.frequency.setTargetAtTime(low, t + 0.01, T.close);
    const peak = v * T.peak, sus = peak * T.sus;
    const out = this._swell(t, peak, att);
    out.gain.setTargetAtTime(sus, t + 0.02, T.fall);
    out.gain.setValueAtTime(sus, Math.max(t + 0.03, end - rel));
    out.gain.linearRampToValueAtTime(0.0001, end);
    // 弦の倍音（のこぎり波）＋胴の太さ
    const saw = ctx.createOscillator(); saw.type = 'sawtooth'; saw.frequency.value = f;
    const sg = ctx.createGain(); sg.gain.value = T.saw;
    const sub = ctx.createOscillator(); sub.type = T.body[0]; sub.frequency.value = f;
    const bg = ctx.createGain(); bg.gain.value = T.body[1];
    saw.connect(sg).connect(lp); sub.connect(bg).connect(lp);
    lp.connect(out).connect(B);
    for (const o of [saw, sub]) { o.start(t); o.stop(end + 0.02); }
    if (T.thump) this.noise(B, t, thump[0], { vol: v * T.thump, type: 'bandpass', f: thump[1], q: thump[2] }); // 指が弦をはじいて指板に当たる「ボッ」
  }

  // ---- ホルン（金管楽器） ----
  // 暗く丸い音：のこぎり波を、ホルンの響く高さ（約450Hz）を持ち上げたフィルタに通す。
  // 吹き始めは唇で音程を少し下からすくい上げ、息の「フッ」と一緒に音がふくらんで明るくなる。
  // players 人で少しずつずらして吹く（合奏の厚み）。長い音には遅れてゆるいビブラート。bright ならトランペット（音色の数値は BRASS）
  _horn(B, f, t, dur, v, players = 1, bright = false) {
    if (this._smpNote('horn', B, f, t, dur, v * Math.sqrt(players))) return;
    const T = BRASS[bright ? 'trumpet' : 'horn'], A = BRASS.all, ctx = this.ctx, end = t + Math.max(A.shortest, dur);
    const att = Math.min(T.att, dur * A.fit), rel = Math.min(T.rel, dur * A.fit);
    const out = this._swell(t, A.peak * v, att);
    out.gain.setTargetAtTime(A.sus * v, t + att, A.settle); // 吹き出しの少し後で落ち着く
    out.gain.setTargetAtTime(0.0001, end - rel, rel / 3);
    // 音色：楽器らしい響き（フォルマント）＋高い成分は削る。吹き始めは閉じていて、息が入ると開く
    const [ringF, ringQ, ringDb] = T.ring, [mul, lo, hi] = T.open, [shut, openBy, calm, calmFrom, calmIn] = A.bloom;
    const pk = this._filter('peaking', ringF, ringQ, ringDb);
    const lp = this._filter('lowpass', null, A.q);
    const open = Math.min(hi, Math.max(lo, f * mul));
    lp.frequency.setValueAtTime(open * shut, t); lp.frequency.linearRampToValueAtTime(open, t + att * openBy); lp.frequency.setTargetAtTime(open * calm, t + att * calmFrom, calmIn);
    pk.connect(lp).connect(out).connect(B);
    const w = this._wave(T.wave), vib = dur > LATE_VIB.brass.dur ? this._lateVibrato(t, end, LATE_VIB.brass) : null;
    for (let i = 0; i < players; i++) {
      const o = ctx.createOscillator(); o.setPeriodicWave(w);
      o.frequency.setValueAtTime(f * A.scoop[0], t); o.frequency.exponentialRampToValueAtTime(f, t + A.scoop[1]); // 唇ですくい上げる
      o.detune.value = (players > 1 ? (i - (players - 1) / 2) * A.spread : 0) + (Math.random() - 0.5) * A.vary;
      if (vib) vib.connect(o.detune);
      o.connect(pk); o.start(t); o.stop(end + 0.05);
    }
    // 息の「フッ」（吹き始めだけ）
    const { secs, vol, f: [top, times], q } = A.breath;
    this.noise(B, t, Math.max(secs[0], att * secs[1]), { vol: vol * v, type: 'bandpass', f: Math.min(top, f * times), q });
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
    if (midi < S.lo - INST_REACH[0] || midi > S.hi + INST_REACH[1]) return false;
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
  // 楽器・太鼓・効果音の録音を読み込んで、使える状態にする（読み込めるまで・読み込めない時は合成の音）
  _loadInst(ctx) {
    const S = (this.instSmp = { ready: false, inst: {}, drums: {}, se: {} }); if (!canLoad(ctx)) return;
    loadInstruments(ctx).then((r) => { if (this.instSmp === S) Object.assign(S, r, { ready: true }); }).catch(() => {}); // 読み込み中に作り直されていたら捨てる
  }

  // 倍音の並び WAVES[name] から波形を作る（名前ごとに1度だけ作って使い回す）
  _wave(name) {
    if (!this.waves[name]) {
      const amps = WAVES[name];
      this.waves[name] = this.ctx.createPeriodicWave(new Float32Array(amps.length), Float32Array.from(amps));
    }
    return this.waves[name];
  }

  // ---- 弦楽器（ストリングス合奏） ----
  // 弓でこする弦の倍音（のこぎり波に近い並び）を、2人ぶん少しずらして重ねる。
  // 弓が当たって音がふくらむようにゆっくり立ち上がり、明るさも少しずつ開く。ビブラートは共有
  // att：立ち上がりの秒、voices：重ねる人数
  _strings(B, f, t, dur, v, att = 0.18, voices = 2) {
    if (this._smpNote('strings', B, f, t, dur, v * Math.sqrt(voices / 2))) return;
    const ctx = this.ctx, end = t + Math.max(STRINGS.shortest, dur), { fit, open } = STRINGS;
    // 短い音では、立ち上がりと余韻を縮めて音の中に収める
    const a = Math.min(att, dur * fit[0]), rel = Math.min(STRINGS.rel[1], Math.max(STRINGS.rel[0], dur * fit[1]));
    const w = this._wave('strings');
    const lp = this._filter('lowpass', null, STRINGS.q);
    const top = Math.min(STRINGS.bright[1], f * STRINGS.bright[0]);
    lp.frequency.setValueAtTime(top * open[0], t); lp.frequency.linearRampToValueAtTime(top, t + a * open[1]);
    const g = this._swell(t, STRINGS.peak * v, a);
    g.gain.setTargetAtTime(0.0001, end - rel, rel / 3);
    for (const det of voices > 1 ? STRINGS.pair : [(Math.random() - 0.5) * STRINGS.vary]) {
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
    const ctx = this.ctx, end = t + Math.max(ORGAN.shortest, dur);
    // 1オクターブ下を基準にした倍音で、16'・8'・4'・2 2/3'・2' のパイプをまとめて1つの波形に
    const [wave, bright] = ORGAN[reg], peak = ORGAN.peak * v, w = this._wave(wave);
    const o = ctx.createOscillator(); o.setPeriodicWave(w); o.frequency.value = f / 2;
    const out = this._swell(t, peak, ORGAN.att); // オルガンは押した瞬間から鳴る
    out.gain.setValueAtTime(peak, Math.max(t + 0.01, end - ORGAN.rel));
    out.gain.linearRampToValueAtTime(0.0001, end);
    const trem = ctx.createGain(); trem.gain.value = 1; this.rotaryAmt.connect(trem.gain); // 回転スピーカーの揺れ（共有）
    const lp = this._filter('lowpass', bright, ORGAN.q);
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
    const ctx = this.ctx, end = t + Math.max(FLUTE.shortest, dur);
    const att = Math.min(T.att, dur * FLUTE.fit), rel = Math.min(FLUTE.rel, dur * FLUTE.fit);
    const out = this._swell(t, FLUTE.peak * v, att);
    out.gain.setTargetAtTime(FLUTE.sus * v, t + att, FLUTE.settle);
    out.gain.setTargetAtTime(0.0001, end - rel, rel / 3);
    // 基音が中心で倍音は少なめ（reedy＝リコーダー・ファイフのように奇数倍音が多め）を1つの波形に
    const w = this._wave(T.wave);
    const o = ctx.createOscillator(); o.setPeriodicWave(w); o.detune.value = det;
    o.frequency.setValueAtTime(f * FLUTE.scoop[0], t); o.frequency.exponentialRampToValueAtTime(f, t + FLUTE.scoop[1]); // 息が入って音程が定まる
    if (dur > LATE_VIB.flute.dur) this._lateVibrato(t, end, LATE_VIB.flute).connect(o.detune);
    o.connect(out).connect(B); o.start(t); o.stop(end + 0.05);
    // 息：吹き始めの「フッ」と、続く「サー」
    const { secs, vol, f: [top, times], q } = FLUTE.breath;
    this.noise(B, t, Math.min(dur, att * secs[0] + secs[1]), { vol: vol * v, type: 'bandpass', f: Math.min(top, f * times), q });
  }

  // ---- マリンバ（木の板をマレットで叩く） ----
  // 板の基音（下の共鳴管で長めに響く）＋約4倍・約10倍の高い響き（すぐ消える）＋マレットの「トッ」
  _marimba(B, f, t, v) {
    if (this._smpNote('marimba', B, f, t, 0, v)) return;
    const ctx = this.ctx, { ring, peak, att, top, tail, mallet } = MARIMBA;
    const tau = Math.max(ring.min, Math.min(ring.max, ring.base * Math.sqrt(ring.at / f))); // 低い音ほど長く響く
    for (const [ratio, amp, k] of MARIMBA_BARS) {
      const fn = f * ratio; if (fn > top) continue;
      const o = ctx.createOscillator(); o.type = 'sine'; o.frequency.value = fn;
      const g = ctx.createGain(), d = tau * k;
      g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(peak * v * amp, t + att);
      g.gain.setTargetAtTime(0.0001, t + 0.005, d);
      o.connect(g).connect(B); o.start(t); o.stop(t + 0.01 + d * tail);
    }
    this.noise(B, t, mallet.dur, { vol: mallet.vol * v, type: 'lowpass', f: Math.min(mallet.f[0], f * mallet.f[1]), q: mallet.q }); // マレットの当たり
  }

  // light：ハモリの声部は楽器1つだけで軽く鳴らす
  // 主旋律の音（曲ごとの lead の音色。light で軽く）
  _lead(f, t, dur, v, light = false) {
    const L = this.leadBus, type = this.def.lead;
    // 高い音ほど耳に強く響くので、ミ（E6）より上は 1オクターブにつき LEAD_HI_DB dB 控えめにする（LEAD_HI_TO より上は同じ）
    const m = 69 + 12 * Math.log2(f / 440);
    if (m > LEAD_HI_FROM) v *= Math.pow(10, (LEAD_HI_DB / 20) * (Math.min(m, LEAD_HI_TO) - LEAD_HI_FROM) / 12);
    if (type === 'bell') this._leadBell(L, f, t, dur, v, light);
    else if (light) this._strings(L, f, t, dur, LEAD.light.v * v, LEAD.light.att, 1); // ハモリは弦楽器だけで
    else if (type === 'sawtooth') this._leadBrass(L, f, t, dur, v);
    else this._leadFlute(L, f, t, dur, v, type === 'square');
  }
  // マリンバ：1オクターブ下でも重ねて叩き、弦楽器がその音をやわらかく伸ばして支える
  _leadBell(L, f, t, dur, v, light) {
    const { low, strings: st } = LEAD.bell;
    this._marimba(L, f, t, v);
    if (light) return;
    this._marimba(L, f / 2, t + low.at, low.v * v);
    this._strings(L, f, t, Math.max(dur, st.dur), st.v * v, st.att, 1);
  }
  // やわらかい金管（ホルン）に弦楽器を重ね、オルガンがそっと芯を足す
  _leadBrass(L, f, t, dur, v) {
    const { horn, strings: st, organ } = LEAD.brass;
    this._horn(L, f, t, dur, horn * v, 1);
    this._strings(L, f, t, dur, st.v * v, st.att, 1);
    this._organ(L, f, t, dur, organ * v, 'soft');
  }
  // 笛（reedy＝リコーダー・ファイフのような明るい笛、そうでなければフルート）：
  // 2本でわずかにずらして同じ旋律を吹き、弦楽器がやわらかく重ねる
  _leadFlute(L, f, t, dur, v, reedy) {
    const { level, first, second, strings: st } = LEAD.flute, w = v * level[reedy ? 'reedy' : 'plain'];
    this._flute(L, f, t, dur, first.v * w, first.det, reedy);
    this._flute(L, f, t + second.at, dur, second.v * w, second.det, reedy);
    this._strings(L, f, t, dur, st.v * v, st.att, 1);
  }
}
