// BGM（AudioSys に混ぜる部品）：曲の始め・終わりと、少し先までの音の予約
import { DRUMS, MODES, SONGS } from './data/songs.js';
import { genSong, loopsFor, mtof } from './songs.js';

export class Bgm {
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
