// BGM（AudioSys に混ぜる部品）：曲の始め・終わりと、少し先までの音の予約
import { BGM_PLAY } from './data/mixer.js';
import { BASS, DRUMS, MODES, SONGS } from './data/songs.js';
import { genSong, loopsFor, mtof } from './songs.js';

const { chords: CHORD, arp: ARP, melody: MELO } = BGM_PLAY; // 伴奏の和音・分散和音・旋律の弾き方
const ranged = ([min, extra]) => min + Math.random() * extra; // [下限, 足す幅] から、乱数で値を1つ決める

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
    this.nextT = this.ctx.currentTime + BGM_PLAY.lead;
    this.timer = setInterval(() => this._tick(), BGM_PLAY.tick);
    if (this.onSongChange) this.onSongChange(this.song, this.def.title);
  }
  // 曲を止める（予約済みの音は素早く絞って、切り替えがすぐ聞こえるように）
  stop() {
    if (this.timer) clearInterval(this.timer); this.timer = null;
    // 先まで予約してある音は、曲ごとの音量を素早く絞って消す（曲の切り替えがすぐ聞こえるように）
    if (!this.ctx || !this.songGain) return;
    const t = this.ctx.currentTime, g = this.songGain.gain;
    g.setValueAtTime(g.value, t); g.linearRampToValueAtTime(0, t + BGM_PLAY.fade);
    this._routeSong();
  }
  // 曲ごとの音量のつまみを新しく作り、各声部をつなぎ直す（古いつまみは絞ったまま捨てる）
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
    if (old) setTimeout(() => { try { old.disconnect(); } catch (e) { /* なし */ } }, BGM_PLAY.drop);
  }

  // 曲の先読みの予約：少し先の拍まで、小節ごとに音を予約していく（一定間隔のタイマーで呼ばれる）
  _tick() {
    const ctx = this.ctx;
    const stepDur = 60 / this.def.bpm / 4;
    const loopLen = this.gen.spb * 4 * this.gen.order.length;
    // 画面の処理で時計が遅れても音が途切れないよう、0.3秒先まで予約しておく。
    // それでも間に合わなかった音は、まとめて鳴らさず飛ばして拍を合わせ直す
    if (this.nextT < ctx.currentTime - BGM_PLAY.late) {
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

  // 曲の始まりから g ステップ目が、どの場面のどこか。
  //   sec 弾く区切り（和音と旋律）／local 区切りの中の位置／quiet ドラム抜きの静かな場面か／harmony 旋律に3度下のハモりを付けるか／lift 上げる高さ（半音）
  //   first・last 2周目からの頭のステップか・周の最後の1拍か
  // 周ごとに変化をつける：奇数周のサビ前（B）は別の旋律（C）、4周に1回は A2 をドラム抜きに、3周以上ある曲の最後の周は全音上げて盛り上げる
  _scene(g) {
    const { spb, order, A, B, C } = this.gen, secLen = spb * 4, loopLen = secLen * order.length;
    const loopNo = Math.floor(g / loopLen), at = g % loopLen, name = order[Math.floor(at / secLen)], odd = loopNo % 2 === 1;
    return {
      sec: name !== 'B' ? A : odd ? C : B, local: g % secLen, quiet: name === 'A2' && loopNo % 4 === 2, harmony: name === 'A2' || odd,
      lift: this.loops >= 3 && loopNo === this.loops - 1 ? 2 : 0, first: at === 0 && g > 0, last: at >= loopLen - 4,
    };
  }
  // 曲の1ステップ（16分音符）ぶんの音を予約する：メロディ・ピアノ・コード・ベース・ドラムの各声部。g 何ステップ目か、t0 鳴らす時刻、sd 1ステップの秒
  _playStep(g, t0, sd) {
    const { def, gen: { spb } } = this, { sec, local, quiet, harmony, lift, first, last } = this._scene(g);
    this.trans = lift;
    const s = local % spb; // 小節の中の何ステップ目か
    const t = def.swing && s % 2 === 1 ? t0 + def.swing * sd * 2 : t0; // はねる曲は、裏の音を遅らせる
    const chord = sec.chords[Math.floor(local / spb)], triad = [chord, chord + 2, chord + 4];
    this._drumStep(t, s, { quiet, fill: last && def.drums !== 'none', crash: first });
    this._bassStep(t, s, sd, triad);
    if (s === 0) this._chordStep(t, sd * spb, triad);
    if (def.arp && s % 2 === 0) this._arpStep(t, s, sd, triad);
    const n = sec.mel.get(local);
    if (n) this._melodyStep(t, sd * n.len * BGM_PLAY.melody.keep, n.deg, harmony);
  }
  // ドラム。quiet：ドラム抜き／fill：周の終わりのおかず／crash：周の頭のシンバル
  _drumStep(t, s, { quiet, fill, crash }) {
    const B = this.parts.drums, { drums } = this.def, dp = quiet ? DRUMS.none : DRUMS[drums];
    // 人が叩くように：拍の頭を少し強く、毎回わずかに強さを揺らす
    const D = BGM_PLAY.drums, hum = () => ranged(D.hum);
    const acc = s % 4 === 0 ? D.beat : D.off;
    if (dp.k[s] === 'x') this._kick(B, t, hum() * (s === 0 ? 1 : D.kick));
    if (fill) this._snare(B, t, hum() * (D.fill[0] + D.fill[1] * ((s % 4) / 3))); // おかず：だんだん強く連打
    else if (dp.s[s] === 'x') this[drums === 'bossa' ? '_rim' : '_snare'](B, t, hum()); // ボサノバは、ふちを叩く
    if (dp.h[s] === 'x' || dp.h[s] === 'o') this._hat(B, t, dp.h[s] === 'o', hum() * acc);
    if (crash) this._crash(B, t, 1);
  }
  // ベース：曲ごとの弾き方（BASS の表）。毎回わずかに強さを揺らす
  _bassStep(t, s, sd, triad) {
    const { bass } = this.def, note = BASS[bass]?.[s]; if (!note) return;
    const [i, len, v = 0.2, up = 0, deg = 0] = note, m = this._deg(triad[i] + deg) - BGM_PLAY.bass.down + up;
    this._bass(this.parts.bass, mtof(m), t, sd * (len || this.gen.spb - 0.5), v * ranged(BGM_PLAY.bass.hum), bass === 'walk');
  }
  // 伴奏の和音（小節の頭）：弦楽器を土台に、やわらかいオルガンとホルンを重ねる（和音のない曲も弦だけで支える）
  _chordStep(t, len, triad) {
    const B = this.parts.chords, { pad } = this.def;
    triad.forEach((d, i) => {
      const f = mtof(this._deg(d) - CHORD.down);
      this._strings(B, f, t, len, pad ? CHORD.pad : CHORD.plain, CHORD.att);
      if (pad) {
        this._organ(B, f, t, len, CHORD.organ, 'soft');
        if (i !== 1) this._horn(B, f, t, len, CHORD.horn, 1); // ホルンは根音と5度だけ（重くならないように）
      }
    });
  }
  // ピアノの分散和音（次の音が鳴るまで少し響きを残す）
  _arpStep(t, s, sd, triad) {
    const seq = [triad[0], triad[1], triad[2], triad[0] + 7, triad[2], triad[1]];
    const f = mtof(this._deg(seq[(s / 2) % seq.length]) + ARP.up);
    this._piano(this.parts.piano, f, t, Math.max(ARP.min, sd * 4), ranged(ARP.hum) + (s % 8 === 0 ? ARP.accent : 0));
  }
  // メロディ。harmony：3度下のハモりを付ける
  _melodyStep(t, dur, deg, harmony) {
    this._lead(mtof(this._deg(deg) + MELO.up), t, dur, 1);
    if (harmony) this._lead(mtof(this._deg(deg - 2) + MELO.up), t, dur, MELO.harmony, true);
  }
}
