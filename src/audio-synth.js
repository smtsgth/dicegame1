// 楽器と太鼓の合成（AudioSys に差し込む部品）。ベース・ホルン・ピアノ・録音の楽器・ドラム・弦・オルガン・フルート・マリンバ・メロディ
import { AudioSys } from './audio.js';
import { mtof } from './songs.js';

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
// メロディの高い音を控えめにする：LEAD_HI_FROM（MIDI）より上を 1オクターブにつき LEAD_HI_DB dB、LEAD_HI_TO まで
const LEAD_HI_FROM = 88, LEAD_HI_TO = 104, LEAD_HI_DB = -5;
const DRUM_GAIN = { kick: 2.158, snare: 1.074, rim: 0.71, hat: 0.896, ohat: 2.214, crash: 1.846 };

const CHORDS_TRIM = 0.42;

class Synth {

  // ---- ベース（弦をはじく音） ----
  // エレキベース：はじいた瞬間は明るく、すぐ丸くなる（フィルタが閉じていく）。音量もはじいた後ゆっくり減る
  // upright：ウッドベース（ジャズのウォーキング）。こもった「ボン」という胴鳴りで、減りが早い
  // ベース（録音があればそれ、無ければ合成。upright で ウッドベース風）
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
  // ホーン（金管・木管の合奏風。players で重ねる数、bright で明るさ）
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
  // 録音した楽器 inst の音を、周波数 f に合わせて再生速度を変えて鳴らす（det で少しずらして厚みを出す）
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
  // 録音の読み込み：一覧（manifest.json）を読み、楽器ごとに録音を音にする。録音ごとの大きさのばらつきはならす
  // 楽器・ドラム・効果音の録音（assets）を読み込んで、使える状態にする（読み込めるまでは合成音で代用）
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
  // ピアノ：録音（音の高さごとのサンプル）があればそれ、無ければ合成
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
  // ピアノの録音を読み込む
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
  // ピアノの合成音（録音が無い時）：倍音と、減衰の違う複数の発振器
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
  // ピアノの胴の響き（共鳴フィルタ）を作る。バスごとに1度だけ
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
  // 倍音の振幅から波形を作って覚える（名前ごとに1度だけ）
  _wave(name, amps) {
    if (!this.waves[name]) {
      const re = new Float32Array(amps.length), im = Float32Array.from(amps);
      this.waves[name] = this.ctx.createPeriodicWave(re, im);
    }
    return this.waves[name];
  }

  // ---- ドラム（生の楽器に近い音） ----
  // バスドラム：皮の胴鳴り（音程が下がりながら響く）＋ビーターの当たる「ドッ」
  // キック（バスドラム）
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
  // スネア
  _snare(B, t, v) {
    // 実際の楽器の録音があればそれで鳴らす（無いときは下の合成の音）
    if (this._smpDrum('snare', B, t, v)) return;
    this.tone(B, 185, t, 0.11, { type: 'triangle', vol: 0.16 * v, slide: 168 });
    this.tone(B, 330, t, 0.07, { type: 'sine', vol: 0.08 * v, slide: 300 });
    this.noise(B, t, 0.2, { vol: 0.16 * v, type: 'highpass', f: 2000, q: 0.6 });
    this.noise(B, t, 0.012, { vol: 0.1 * v, type: 'bandpass', f: 1200, q: 1 }); // スティックの当たり
  }
  // クロススティック（ボサノバのリム）：木と金属の「コッ」
  // リムショット
  _rim(B, t, v) {
    // 実際の楽器の録音があればそれで鳴らす（無いときは下の合成の音）
    if (this._smpDrum('rim', B, t, v)) return;
    this.tone(B, 1650, t, 0.035, { type: 'triangle', vol: 0.08 * v });
    this.tone(B, 520, t, 0.05, { type: 'sine', vol: 0.07 * v });
    this.noise(B, t, 0.02, { vol: 0.06 * v, type: 'bandpass', f: 3000, q: 2 });
  }
  // シンバルの金属音：ずれた高さの四角波を重ね、高い所だけ通す（本物のシンバルの複雑な倍音に近づける）
  // 金属的な音（ハイハット・シンバルの元）：複数の高い周波数の矩形波を重ねる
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
  // シャーッというノイズの余韻（シンバルなど）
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
  // ハイハット（open で開いた音）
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
  // クラッシュシンバル
  _crash(B, t, v) {
    // 実際の楽器の録音があればそれで鳴らす（無いときは下の合成の音）
    if (this._smpDrum('crash', B, t, v)) return;
    this.noise(B, t, 0.08, { vol: 0.07 * v, type: 'bandpass', f: 2500, q: 0.6 });
    this._sizzle(B, t, 1.8, 0.09 * v, 0.003);
    this.noise(B, t, 1.2, { vol: 0.03 * v, type: 'bandpass', f: 4500, q: 0.8 });
    this._metal(B, t, 1.4, 0.015 * v, 5000);
  }



  // ---- 弦楽器（ストリングス合奏） ----
  // 弓でこする弦の倍音（のこぎり波に近い並び）を、2人ぶん少しずらして重ねる。
  // 弓が当たって音がふくらむようにゆっくり立ち上がり、明るさも少しずつ開く。ビブラートは共有
  // ストリングス（att で立ち上がり、voices で重ねる数）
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
  // オルガン（reg で音色）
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
  // フルート（reedy でリードの息っぽい音）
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
  // マリンバ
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

for (const k of Object.getOwnPropertyNames(Synth.prototype)) if (k !== 'constructor') AudioSys.prototype[k] = Synth.prototype[k];
