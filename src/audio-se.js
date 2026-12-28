// 効果音（AudioSys に混ぜる部品）：間引き、録音の音、合成の音
import { nearest } from './audio-samples.js';
import { CHAIN, CHAIN_REC, CHAIN_SYN, FACE_STEP, MATCH, MATCH_REC, MATCH_SYN, ONE, ONE_SYN, OVER, OVER_SYN, SE_GAP, SE_GAP_OTHER, SE_LV, SE_MAX, SE_PLAY, SE_PRIO, SE_QUIET, SE_REC, SE_SYNTH, SE_WINDOW, WIN, WIN_REC, WIN_SYN } from './data/sounds.js';
import { mtof } from './songs.js';

// 旋律のある効果音を鳴らす関数の名前（合成の音・録音の音）。引数は (時刻, 音量, 目か連鎖の数, 連鎖の数)
const SYN_TUNE = { match: '_match', one: '_one', chain: '_chain', over: '_over', win: '_win' };
const SMP_TUNE = { match: '_matchSmp', one: '_oneSmp', chain: '_chainSmp', over: '_overSmp', win: '_winSmp' }; // 録音した楽器の音で鳴らす効果音 → 鳴らす関数の名前
// そろった音の一番低い音（MIDI）：目 face と連鎖の数 chain が大きいほど高い
const matchBase = (face, chain) => MATCH.base + FACE_STEP[face] + Math.min(chain - 1, MATCH.chainMax) * MATCH.chainStep;

export class Sfx {
  _ok() { return this.ctx && !this.muted; } // 鳴らしてよいか（準備ができていて、消音でない）
  // 効果音の間引き：同じ音は間隔を空けて（名前ごとに SE_GAP 秒。濁らないように）、同時に鳴る数にも上限をつける
  // （音の部品を作りすぎると音の処理が追いつかず、BGM が途切れるため）。鳴らしてよければ true
  _seGate(name, v) {
    const now = performance.now() / 1000;
    const gap = SE_GAP[name] ?? SE_GAP_OTHER;
    const g = (this._seLast ||= {});
    const last = g[name];
    if (last && now - last.t < gap) {
      if (v <= last.v) return false; // 直前の方が大きければ捨てる
    }
    const q = (this._seQ ||= []);
    while (q.length && now - q[0] > SE_WINDOW) q.shift();
    if (q.length >= SE_MAX && !SE_PRIO[name]) return false;
    q.push(now);
    g[name] = { t: now, v };
    return true;
  }
  // 効果音を鳴らす入口。name で種類（match・chain・jump など）、v 音量（距離で小さくなる）。録音の音色が読めていればそれを、無ければ合成音を使う
  sfx(name, v = 1, arg1 = 0, arg2 = 0) {
    if (this.muted || !this._ok() || v <= SE_QUIET) return;
    if (!this._seGate(name, v)) return;
    const t = this.ctx.currentTime + 0.005, S = this.se;
    if (this._sfxSmp(name, t, v, arg1, arg2)) return;
    if (SYN_TUNE[name]) { this[SYN_TUNE[name]](t, v, arg1, arg2); return; }
    this.layers(S, SE_SYNTH[name] || [], t, v);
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
    const g = this.ctx.createGain(); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(x.gain * vol, t + SE_PLAY.soft);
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
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(SE_PLAY.level * best.gain * vol, t + SE_PLAY.soft); // どの楽器も2乗平均 0.1 くらいにそろう
    if (dur > 0) g.gain.setTargetAtTime(0, t + dur, SE_PLAY.fall);
    src.connect(g).connect(this.se); src.start(t);
    src.stop(t + (dur > 0 ? dur + SE_PLAY.tail : best.buf.duration / src.playbackRate.value) + 0.02);
  }
  // 効果音を、録音の音色で鳴らす（毎回ほんの少し高さを変えて、繰り返しが機械的に聞こえないようにする）。使えなければ false
  _sfxSmp(name, t, v, a1, a2) {
    if (!this.instSmp || !this.instSmp.ready || !this.instSmp.se.handhi) return false;
    const L = v * SE_LV[name], r = () => 1 + (Math.random() - 0.5) * SE_PLAY.vary; // 毎回少しだけ高さを変えて、同じ音の繰り返しに聞こえないように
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
    const base = matchBase(face, chain), { one: O, chain: C } = MATCH_REC;
    if (chain >= 2) { // 連鎖のとき：木琴・マリンバの音色で、短くはずむ分散和音（低めの音域）
      MATCH.arp.forEach((iv, i) => this._note('marimba', base - C.down + iv, t + i * C.step, L * C.vol, C.dur));
      this._hit('belltree', t + C.bell[0], L * C.bell[1]);
      return;
    }
    MATCH.arp.forEach((iv, i) => {
      const m = base + iv;
      this._note(m <= O.split ? 'vibes' : 'glock', m, t + i * O.step, L * (m <= O.split ? O.vibes : O.glock));
    });
    this._hit('belltree', t + O.bell[0], L * O.bell[1]);
  }
  _oneSmp(t, L) { for (let i = 0; i < ONE.count; i++) this._note('glock', ONE.from + i * ONE.step, t + i * ONE.gap, L); } // 1の目が消えた：鉄琴で駆け上がる
  // 連鎖（録音）：マリンバ（木琴）で短く「タラララン」。連鎖が増えるほど高く
  _chainSmp(t, L, chain) {
    const root = CHAIN.base + Math.min(chain, CHAIN.max); // 低めの音域
    CHAIN.arp.forEach((iv, i) => {
      const { vol, dur } = i === CHAIN.arp.length - 1 ? CHAIN_REC.last : CHAIN_REC.other;
      this._note('marimba', root + iv, t + i * CHAIN.gap, L * vol, dur);
    });
  }
  _overSmp(t, L) { OVER.notes.forEach((m, i) => this._note('vibes', m, t + i * OVER.gap, L)); } // 終わり：ビブラフォンで決まった節を鳴らす
  // 勝ち（録音）：やわらかい金管（BGM のホルン）とビブラフォンのファンファーレ、最後にウィンドチャイム
  _winSmp(t, L) {
    const { long, dur, low, vibes, chimes } = WIN_REC;
    WIN.forEach(([dt, m]) => {
      this._note('horn', m, t + dt, L, dur[dt < long ? 0 : 1]);
      this._note('vibes', m - low, t + dt, L * vibes);
    });
    this._hit('chimes', t + chimes[0], L * chimes[1]);
  }
  // 音色 [高さの倍率, 長さ, 音の作り] を、高さ f・時刻 t・強さ v で鳴らす
  _voice([times, dur, o], f, t, v = 1) { this.tone(this.se, f * times, t, dur, { ...o, vol: o.vol * v }); }
  // そろった時の音（合成）。目と連鎖で音の高さが上がる
  _match(t, v, face, chain) {
    const base = matchBase(face, chain), { arp } = MATCH, { step, tones, stars, air, chain: C } = MATCH_SYN;
    if (chain >= 2) { arp.forEach((iv, i) => this._marimba(this.se, mtof(base - MATCH_REC.chain.down + iv), t + i * C.step, C.vol * v)); return; } // 連鎖：木琴・マリンバ
    arp.forEach((iv, i) => { for (const tone of tones) this._voice(tone, mtof(base + iv), t + i * step, v); });
    // きらきら散る高い音と、「シャー」
    const ranged = ([min, extra]) => min + Math.random() * extra;
    for (let i = 0; i < stars.count; i++) this._voice([1, stars.dur, stars.o], ranged(stars.f), t + ranged(stars.at), v);
    this.noise(this.se, t, air.dur, { ...air.o, vol: air.o.vol * v });
  }
  // 1の目のおまけの音（高い音のきらめき）
  _one(t, v) { for (let i = 0; i < ONE.count; i++) this._voice(ONE_SYN, mtof(ONE.from + i * ONE.step), t + i * ONE.gap, v); }
  // 連鎖の音（合成）：録音が読めていない時の、木琴らしい、すぐ減る丸い音。連鎖が増えるほど高く
  _chain(t, v, chain) {
    const root = CHAIN.base + Math.min(chain, CHAIN.max);
    CHAIN.arp.forEach((iv, i) => { for (const tone of CHAIN_SYN) this._voice(tone, mtof(root + iv), t + i * CHAIN.gap, v); });
  }
  // ゲームオーバーの音（下がる音）
  _over(t) { OVER.notes.forEach((m, i) => this._voice(OVER_SYN, mtof(m), t + i * OVER.gap)); }
  // 勝った時の音（上がるファンファーレ）
  _win(t) {
    const { tones, air } = WIN_SYN;
    WIN.forEach(([dt, m]) => { for (const tone of tones) this._voice(tone, mtof(m), t + dt); });
    this.noise(this.se, t + air.at, air.dur, air.o);
  }
}
