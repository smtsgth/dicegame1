// 録音が読めない時に使う、合成の楽器と太鼓の作り方。鳴らすのは ../audio-synth.js（録音の楽器の大きさは sounds.js）

// ---- 倍音の並び（[0, 基音, 2倍音, 3倍音, …] の強さ） ----
// 1/n で弱くなる並び（のこぎり波に近い、弓や金管の音）。first：基音だけをこの倍率で強める（芯の丸さ）
const sawtooth = (count, first) => [0, ...Array.from({ length: count }, (_, i) => (i === 0 ? first : 1) / (i + 1))];
export const WAVES = {
  horn: sawtooth(16, 1.8),
  trumpet: sawtooth(16, 1.3),
  strings: sawtooth(12, 1.4),
  // ピアノ：ハンマーは弦の端から約 1/8 の所を叩くので、8番目の倍音がほとんど出ない。pianoHi は叩いた直後だけ鳴る高い層
  piano: [0, 1, 0.42, 0.3, 0.17, 0.11, 0.07, 0.035, 0.004, 0.02, 0.012],
  pianoHi: [0, 0, 0, 0, 0.5, 0.36, 0.24, 0.1, 0.01, 0.12, 0.09, 0.06, 0.04, 0.025],
  // オルガン：1オクターブ下を基準にして、16'・8'・4'・2 2/3'・2' のパイプをまとめる。organL は主旋律用の明るい方
  organS: [0, 0.45, 1, 0, 0.45, 0, 0.15],
  organL: [0, 0.25, 1, 0, 0.6, 0, 0.3, 0, 0.25],
  // 笛：基音が中心で倍音は少なめ。fife（リコーダー・ファイフ）は奇数倍音が多め
  flute: [0, 1, 0.28, 0.09, 0.035],
  fife: [0, 1, 0.12, 0.22, 0, 0.06],
};

// ---- ベース ----
//   smp 録音の楽器の名前／q フィルタの鋭さ／top・low はじいた瞬間と落ち着いた後の明るさ [音の高さの何倍か, 上限か下限（Hz）]／close 明るさが閉じる速さ（秒）
//   peak・sus はじいた瞬間の大きさと、そこから落ち着く割合／fall 落ち着く速さ（秒）／saw 弦の倍音の量／body 胴の太さ [波形, 量]／thump 指板に当たる音の大きさ（0 なら無し）
export const BASS_TONE = {
  electric: { smp: 'ebass', q: 0.9, top: [9, 2600], low: [2.6, 160], close: 0.12, peak: 0.95, sus: 0.45, fall: 0.25, saw: 0.55, body: ['sine', 0.6], thump: 0 },
  // ウッドベース（ジャズのウォーキング）：こもった「ボン」という胴鳴りで、減りが早い
  upright: { smp: 'ubass', q: 0.5, top: [5, 900], low: [1.8, 160], close: 0.06, peak: 1.15, sus: 0.22, fall: 0.12, saw: 0.35, body: ['triangle', 0.9], thump: 0.18 },
};

// ---- 金管 ----
//   wave 倍音の並び／att・rel 立ち上がりと余韻（秒）／ring 持ち上げる響きの高さ [周波数, 鋭さ, dB]／open 息が入った時の明るさ [音の高さの何倍か, 下限, 上限（Hz）]
export const BRASS = {
  // どの金管も同じ：shortest いちばん短い音／fit 短い音では立ち上がりと余韻を長さのこの割合までに縮める／peak・sus ふくらんだ時と落ち着いた後の大きさ／settle 落ち着く速さ／q こもらせる鋭さ
  //   bloom 明るさの開き方 [吹き始めの割合, 開ききるまで（立ち上がりの何倍か）, 落ち着いた後の割合, そこへ移り始め（立ち上がりの何倍か）, 移る速さ]
  //   scoop 吹き始めの音程の低さ [割合, 合うまでの秒]／spread 奏者どうしの音程のずれ・vary 毎回のばらつき（セント）
  //   breath 吹き始めの息：secs 長さ（下限・立ち上がりの何倍か）／vol 大きさ／f 高さ [上限, 音の何倍か]／q 鋭さ
  all: { shortest: 0.12, fit: 0.3, peak: 0.022, sus: 0.017, settle: 0.15, q: 0.6, bloom: [0.35, 1.4, 0.85, 1.5, 0.3], scoop: [0.985, 0.05], spread: 7, vary: 3,
    breath: { secs: [0.05, 1.2], vol: 0.012, f: [1400, 2.5], q: 1.4 } },
  horn: { wave: 'horn', att: 0.09, rel: 0.18, ring: [460, 1.2, 7], open: [3.2, 700, 1600] },
  // トランペット：響く高さが高く、高い成分まで通して輝かしく
  trumpet: { wave: 'trumpet', att: 0.04, rel: 0.1, ring: [1300, 1, 6], open: [7, 1800, 4500] },
};

// ---- マリンバ ----
// 板の響き [基音の何倍の高さか, 強さ, 残る長さの割合]：下の共鳴管で長めに響く基音と、すぐ消える約4倍・約9倍の響き
export const MARIMBA = {
  ring: { base: 0.28, at: 440, min: 0.12, max: 0.6 }, // 響く長さ（秒）：at Hz で base、低い音ほど長く、min〜max に収める
  peak: 0.06, att: 0.004, top: 12000, tail: 7, // 大きさ・立ち上がり（秒）・これより高い響きは省く（Hz）・減る速さの何倍まで鳴らすか
  mallet: { dur: 0.012, vol: 0.03, f: [2500, 3], q: 0.7 }, // マレットの「トッ」：長さ・大きさ・高さ [上限, 音の何倍か]・鋭さ
};
export const MARIMBA_BARS = [[1, 1, 1], [3.93, 0.3, 0.16], [9.2, 0.08, 0.05]];

// ---- 太鼓 ----
// 発振器（tone：周波数）とノイズ（noise: true）を重ねる。dur：長さ（秒）、o：AudioSys の tone()・noise() に渡す音の作り（vol には叩く強さを掛ける）
export const DRUM_SYNTH = {
  // バスドラム（皮の胴鳴りは _kick で作る）：胴の低い響き＋ビーターの当たり
  kick: [
    { tone: 72, dur: 0.25, o: { type: 'triangle', vol: 0.12, slide: 50 } },
    { noise: true, dur: 0.018, o: { vol: 0.12, type: 'lowpass', f: 2800, q: 0.7 } },
  ],
  // スネア：胴の2つの響き＋裏のスナッピー（響き線）のザーッ＋スティックの当たり
  snare: [
    { tone: 185, dur: 0.11, o: { type: 'triangle', vol: 0.16, slide: 168 } },
    { tone: 330, dur: 0.07, o: { type: 'sine', vol: 0.08, slide: 300 } },
    { noise: true, dur: 0.2, o: { vol: 0.16, type: 'highpass', f: 2000, q: 0.6 } },
    { noise: true, dur: 0.012, o: { vol: 0.1, type: 'bandpass', f: 1200, q: 1 } },
  ],
  // クロススティック（ボサノバのリム）：木と金属の「コッ」
  rim: [
    { tone: 1650, dur: 0.035, o: { type: 'triangle', vol: 0.08 } },
    { tone: 520, dur: 0.05, o: { type: 'sine', vol: 0.07 } },
    { noise: true, dur: 0.02, o: { vol: 0.06, type: 'bandpass', f: 3000, q: 2 } },
  ],
};
// シンバルの金属音に重ねる四角波の高さ（基準の何倍か）と、その基準の周波数。きれいな整数倍でないので、金属らしく濁る。level 重ねた後の大きさ、band 通す高さ [Hz, 鋭さ]
export const METAL = { ratios: [2, 3, 4.16, 5.43, 6.79, 8.21], base: 40, scale: 2.1, level: 0.25, band: [10000, 0.6] };
// バスドラムの皮の胴鳴り：pitch 音程の下がり方 [始め, [下がった先（Hz）, そこに着く秒], …]／vol 大きさ／att 立ち上がり／fall 消えるまで（秒）
export const KICK_SKIN = { pitch: [115, [52, 0.09], [44, 0.4]], vol: 0.6, att: 0.004, fall: 0.42 };
// シンバルの「シャー」：cut この高さより下を削る [Hz, 鋭さ]／ring よく響く高さ [Hz, 鋭さ, 持ち上げる dB]
export const SIZZLE = { cut: [6000, 0.5], ring: [10000, 1.2, 6] };
// ハイハットとクラッシュシンバル。sizzle 「シャー」[長さ, 大きさ, 立ち上がり（秒）]／metal 金属の鳴り [長さ, 大きさ, この高さより上だけ（Hz）]
export const HAT = {
  open: { sizzle: [0.45, 0.075, 0.004], metal: [0.35, 0.008, 8000] }, // 開いた「シャーン」
  closed: { dur: 0.045, vary: 0.015, o: { vol: 0.09, type: 'bandpass', f: 9500, q: 0.7 } }, // 閉じた「ツ」。vary：長さの毎回のばらつき
};
export const CRASH = {
  hit: [{ noise: true, dur: 0.08, o: { vol: 0.07, type: 'bandpass', f: 2500, q: 0.6 } }], // 当たった瞬間の「バシャ」
  sizzle: [1.8, 0.09, 0.003],
  wash: [{ noise: true, dur: 1.2, o: { vol: 0.03, type: 'bandpass', f: 4500, q: 0.8 } }], // 長く広がる「シャーン」
  metal: [1.4, 0.015, 5000],
};

// ---- ピアノ（録音が読めるまでの合成） ----
export const PIANO_SYNTH = {
  center: 262, // 真ん中のド（Hz）。左右の振り分けや弦のずれは、ここからの離れ方で決める
  peak: 0.037, // 音の大きさ
  pan: { oct: 0.22, max: 0.45 }, // 1オクターブごとに左右へ寄せる量と、その上限
  strings: { few: [-0.7, 0.7], many: [-0.8, 0.1, 0.9], manyFrom: 260, vary: 0.4, level: 1.2 }, // 1つの鍵盤の弦の音程のずれ（セント）。manyFrom Hz より上は3本
  hi: { vol: 0.35, det: [2, 14], // 高い倍音の層：大きさと、弦の硬さで高めにずれる幅の下限・上限（セント）
    stiff: [4, 5], att: 0.002, wait: 0.003, fall: [0.035, 0.06], last: [0.6, 0.2] }, // stiff ずれ [真ん中のド, 1オクターブごとに足す分]／att 立ち上がり・wait 消え始め（秒）／fall 消える速さ [元, 響く長さ×]／last 鳴らす長さ [響く長さ×, 足す秒]
  long: { at: 440, add: 0.5, max: 1.5 }, // 響く長さ（倍）：at÷周波数＋add を max まで（低い音ほど長い）
  // 明るさ：始めは周波数の times[0]＋times[1]×強さ 倍（top Hz まで）で、secs の速さで shut 倍（下限・上限。shutTop Hz まで）へ閉じる
  open: { q: 0.4, times: [5, 4], top: 9000, shut: [1.5, 2.2], shutTop: 2600, wait: 0.02, secs: 0.25 },
  // 音量：wait 秒後から quick の速さで first 倍へ落ち、then から slow の速さでゆっくり消える。damp 鍵盤を離した時 [終わりの何秒前から, 消える速さ]
  fall: { att: 0.003, wait: 0.004, first: 0.3, quick: 0.22, then: 0.6, slow: 1.1, damp: [0.1, 0.03] },
  // 小さな雑音：hammer 弦に当たる「コッ」／board 響板の「トン」／damper 弦を止める「スッ」（from 秒より長い音だけ）
  feel: {
    hammer: { secs: 0.025, vol: 0.016, times: [3, 2], top: 4500, q: 0.9 },
    board: { secs: 0.06, vol: 0.01, f: 320, q: 0.7 },
    damper: { from: 0.12, secs: 0.05, vol: 0.0025, times: 2, top: 2500, q: 1.2 },
  },
};
// ピアノの響板と胴：level 全体の大きさの戻し／lo・mid 得意な帯域 [Hz, 鋭さ, dB]／hs 丸める高い所 [Hz, dB]
//   ring 胴鳴り（ごく短い響き）：secs 長さ／fall 減る速さ（秒）／soft こもり具合（小さいほどこもる）／wet 混ぜる量
export const PIANO_BODY = { level: 1.3, lo: [230, 0.9, 2.5], mid: [2400, 1.1, 1.5], hs: [7000, -4], ring: { secs: 0.35, fall: 0.07, soft: 0.35, wet: 0.22 } };

// ---- 弦・オルガン・笛 ----
// 弦の合奏：peak 大きさ／rel 余韻の長さの下限と上限（秒）／bright 明るさ [音の高さの何倍か, 上限（Hz）]／pair 2人ぶんの音程のずれ（セント）
//   shortest いちばん短い音／fit 短い音での [立ち上がり, 余韻] の、長さに対する割合の上限／q こもらせる鋭さ／open 始めの明るさの割合と、開ききるまで（立ち上がりの何倍か）／vary 1人で弾く時の音程のばらつき（セント）
export const STRINGS = { shortest: 0.15, fit: [0.45, 0.3], q: 0.5, open: [0.4, 1.3], vary: 6, peak: 0.022, rel: [0.08, 0.3], bright: [3.5, 3200], pair: [-6, 6] };
// オルガン：soft 伴奏用・lead 主旋律用の [倍音の並び, こもらせる高さ（Hz）]／click 鍵盤の「カチッ」
export const ORGAN = {
  shortest: 0.08, att: 0.008, rel: 0.04, q: 0.3, // いちばん短い音・立ち上がり・余韻（秒）・こもらせる鋭さ
  peak: 0.028, soft: ['organS', 2500], lead: ['organL', 5000],
  click: [{ noise: true, dur: 0.008, o: { vol: 0.02, type: 'bandpass', f: 2500, q: 0.8 } }],
};
// 笛：wave 倍音の並び／smp 録音の楽器の名前／att 立ち上がり（秒）。reedy はリコーダーのような息っぽい音
export const FLUTE = { plain: { wave: 'flute', smp: 'flute', att: 0.05 }, reedy: { wave: 'fife', smp: 'piccolo', att: 0.03 }, peak: 0.03, sus: 0.025,
  shortest: 0.1, fit: 0.3, rel: 0.12, settle: 0.1, // いちばん短い音／立ち上がりと余韻の、長さに対する割合の上限／余韻の上限／落ち着く速さ（秒）
  scoop: [0.992, 0.04], // 吹き始めの音程の低さ [割合, 合うまでの秒]
  breath: { secs: [2, 0.25], vol: 0.012, f: [5000, 2.5], q: 1 }, // 息の音：長さ（立ち上がりの何倍か＋秒）・大きさ・高さ [上限, 音の何倍か]・鋭さ
};
// 遅れてかかるビブラート：dur この秒より長い音だけ／rate・vary 揺れの速さと毎回のばらつき／from・to 揺れ始めと、育ちきる秒／depth 揺れ幅（セント）
export const LATE_VIB = {
  brass: { dur: 0.45, rate: 4.6, vary: 0.6, from: 0.3, to: 0.7, depth: 5 },
  flute: { dur: 0.35, rate: 5, vary: 0.5, from: 0.2, to: 0.55, depth: 9 },
};

// ---- 主旋律の重ね方（lead の音色ごと） ----
// 楽器ごとに v 大きさ・at 遅らせる秒・att 弦の立ち上がり（秒）・det 音程のずれ（セント）。light はハモリの声部（弦1つだけで軽く）
export const LEAD = {
  light: { v: 1.1, att: 0.1 },
  bell: { low: { v: 0.5, at: 0.004 }, strings: { v: 0.45, att: 0.12, dur: 0.3 } }, // マリンバ＋1オクターブ下＋弦（dur 秒より短くしない）
  brass: { horn: 0.6, strings: { v: 1.1, att: 0.08 }, organ: 0.7 },
  flute: { level: { reedy: 1.35, plain: 1.5 }, first: { v: 1.1, det: 3 }, second: { v: 0.6, det: -4, at: 0.006 }, strings: { v: 0.6, att: 0.1 } }, // 笛2本＋弦
};
// ベース：shortest いちばん短い音／att 立ち上がり／rel 止める時の余韻（秒）／thump 指板に当たる「ボッ」[長さ, 高さ（Hz）, 鋭さ]
export const BASS_PLAY = { shortest: 0.08, att: 0.006, rel: 0.05, thump: [0.035, 600, 1.2] };
