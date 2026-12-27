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
  horn: { wave: 'horn', att: 0.09, rel: 0.18, ring: [460, 1.2, 7], open: [3.2, 700, 1600] },
  // トランペット：響く高さが高く、高い成分まで通して輝かしく
  trumpet: { wave: 'trumpet', att: 0.04, rel: 0.1, ring: [1300, 1, 6], open: [7, 1800, 4500] },
};

// ---- マリンバ ----
// 板の響き [基音の何倍の高さか, 強さ, 残る長さの割合]：下の共鳴管で長めに響く基音と、すぐ消える約4倍・約9倍の響き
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
// シンバルの金属音に重ねる四角波の高さ（基準の何倍か）と、その基準の周波数。きれいな整数倍でないので、金属らしく濁る
export const METAL = { ratios: [2, 3, 4.16, 5.43, 6.79, 8.21], base: 40, scale: 2.1 };
