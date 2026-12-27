// 音の鳴らし方のデータ：効果音の間引き・大きさ・譜面と、録音の楽器の大きさ。鳴らす部分は ../audio.js と ../audio-synth.js。録音そのものは assets/ の mp3

// ---- 効果音の間引きと大きさ ----
// 同じ効果音を続けて鳴らす最短の間（秒）、0.25 秒の間に鳴らす数の上限、上限を超えても鳴らす大事な音
export const SE_GAP = { step: 0.07, roll: 0.06, rollend: 0.05, land: 0.06, jump: 0.08, hop: 0.08, climb: 0.08, spawn: 0.1, push: 0.08, bump: 0.08, match: 0.08, chain: 0.12, one: 0.12 };
export const SE_MAX = 5; // 0.25 秒の間に鳴らす数の上限
export const SE_PRIO = { over: 1, win: 1, ui: 1, chain: 1, one: 1 }; // 上限を超えても鳴らす音

// 録音の効果音の大きさ（合成の効果音と同じ条件で鳴らして、同じくらいの大きさになるよう測った値）
export const SE_LV = { step: 0.064, roll: 0.185, rollend: 0.114, climb: 0.079, jump: 0.086, hop: 0.103, land: 0.240, push: 0.041, spawn: 0.281, bump: 0.040, match: 0.106, one: 0.093, chain: 0.17, over: 0.209, win: 0.095, ui: 0.074 };

// ---- 効果音の譜面 ----
// 目の数（1〜6）ごとの、そろった音の高さ（半音。0 番は使わない）と、連鎖 1 つごとに上がる半音・その上限
export const FACE_STEP = [0, 0, 2, 4, 5, 7, 9];
export const MATCH = { base: 60, chainStep: 2, chainMax: 8, arp: [0, 4, 7, 12, 16, 19] }; // そろった音：元の高さ・連鎖ごとに上がる半音・その上限・分散和音
// 1 の目のおまけ：from から step 半音ずつ、count 個、gap 秒おき
export const ONE = { from: 84, step: 3, count: 6, gap: 0.035 };
// 連鎖：連鎖の数（max まで）だけ高くした分散和音を、gap 秒おき
export const CHAIN = { base: 60, max: 10, arp: [0, 4, 7, 12], gap: 0.04 };
// ゲームオーバー（下がる音）：MIDI の音を gap 秒おき
export const OVER = { notes: [67, 63, 60, 55, 48], gap: 0.16 };
// 勝った時のファンファーレ：[秒, MIDI の音]
export const WIN = [[0, 60], [0.12, 64], [0.24, 67], [0.36, 72], [0.6, 72], [0.72, 76], [0.84, 79], [0.96, 84]];

// 録音の音色で鳴らす短い効果音。at：遅らせる秒、vol：SE_LV に掛ける大きさ（省略は 1）
//   hit：assets/se/ の打楽器（rate：高さの倍率。毎回少しだけゆらす）／note：録音の楽器を midi の高さで
export const SE_REC = {
  step: [{ hit: 'handhi', rate: 1.15 }], // 手でそっと叩く「ポン」
  // サイコロを転がす：押し出す「ゴロッ」（低いスリットドラムと、かすかなシェイカー）と、次の面に倒れた「コトン」
  roll: [{ hit: 'loglo', rate: 0.9 }, { hit: 'shaker', at: 0.02, vol: 0.25, rate: 0.8 }],
  rollend: [{ hit: 'loghi', rate: 0.85 }],
  climb: [{ note: 'marimba', midi: 74 }, { note: 'marimba', midi: 79, at: 0.05, vol: 0.8 }],
  jump: [{ note: 'marimba', midi: 76 }, { note: 'marimba', midi: 83, at: 0.06, vol: 0.8 }],
  hop: [{ hit: 'bongo' }],
  land: [{ hit: 'frame' }],
  push: [{ hit: 'handlo', rate: 0.9 }],
  spawn: [{ hit: 'shaker' }],
  bump: [{ hit: 'framesoft' }],
  ui: [{ note: 'glock', midi: 93 }, { note: 'glock', midi: 100, at: 0.04, vol: 0.6 }],
};
// 録音がまだ読めていない時の、合成の短い効果音。dur：長さ（秒）、at：遅らせる秒、fixed：距離で小さくしない
//   tone：発振器の周波数（rand：毎回足す乱数の幅）／noise：ノイズ。o は AudioSys の tone()・noise() に渡す音の作り
// 1つの効果音は、発振器とノイズを重ねて作る。slide・sweep は終わりの周波数、filt は高い音を削る境目
export const SE_SYNTH = {
  step: [{ tone: 520, rand: 60, dur: 0.06, o: { type: 'sine', vol: 0.06, slide: 700 } }],
  roll: [{ noise: true, dur: 0.07, o: { vol: 0.12, type: 'bandpass', f: 700, q: 2 } }, { tone: 150, rand: 20, dur: 0.1, o: { type: 'sine', vol: 0.18, slide: 80 } }],
  rollend: [{ tone: 260, rand: 30, dur: 0.09, o: { type: 'sine', vol: 0.12, slide: 170 } }, { noise: true, dur: 0.04, o: { vol: 0.05, type: 'bandpass', f: 900, q: 1.5 } }],
  climb: [{ tone: 420, dur: 0.12, o: { type: 'sine', vol: 0.08, slide: 880 } }],
  jump: [{ tone: 300, dur: 0.2, o: { type: 'square', vol: 0.05, slide: 1100, filt: 2400 } }, { noise: true, dur: 0.2, o: { vol: 0.05, type: 'bandpass', f: 800, sweep: 4000, q: 1.5 } }],
  hop: [{ tone: 700, dur: 0.14, o: { type: 'sine', vol: 0.07, slide: 300 } }],
  land: [{ tone: 140, dur: 0.14, o: { type: 'sine', vol: 0.2, slide: 55 } }, { noise: true, dur: 0.1, o: { vol: 0.08, type: 'lowpass', f: 900 } }],
  push: [{ noise: true, dur: 0.18, o: { vol: 0.1, type: 'bandpass', f: 400, sweep: 250, q: 3 } }, { tone: 90, dur: 0.16, o: { type: 'sawtooth', vol: 0.04, filt: 400 } }],
  spawn: [{ tone: 180, dur: 0.25, o: { type: 'sine', vol: 0.05, slide: 360 } }],
  bump: [{ tone: 160, dur: 0.07, o: { type: 'square', vol: 0.03, filt: 600 } }],
  ui: [{ tone: 880, dur: 0.06, fixed: true, o: { type: 'triangle', vol: 0.08 } }, { tone: 1320, at: 0.04, dur: 0.08, fixed: true, o: { type: 'triangle', vol: 0.06 } }],
};

// ---- 録音の楽器 ----
// ピアノの録音（名前、MIDI の音の高さ、大きさの補正）。補正は録音ごとの大きさのばらつきをならし、
// 高い音ほど小さくなる本物の傾き（1オクターブで約 -4.5dB）を半分だけ残す値（鳴り始め 0.5 秒の左右それぞれの大きさから計算。
// この録音は2本のマイクで左右の位相がずれているので、左右を混ぜずに測る）
export const PIANO_SMP = [
  ['C4', 60, 1.144], ['Ds4', 63, 1.362], ['Fs4', 66, 1.152], ['A4', 69, 0.956], ['C5', 72, 0.914], ['Ds5', 75, 0.955], ['Fs5', 78, 0.691], ['A5', 81, 0.987],
  ['C6', 84, 1.150], ['Ds6', 87, 0.574], ['Fs6', 90, 0.960], ['A6', 93, 0.888], ['C7', 96, 0.924], ['Ds7', 99, 1.254], ['Fs7', 102, 1.062], ['A7', 105, 1.415],
].map(([n, m, g]) => [n, m, g * Math.pow(10, (2.27 / 20) * (m - 86) / 12)]);
export const PIANO_ONSET = 0.008; // 録音の頭の無音（約 0.01〜0.015 秒）を飛ばして、叩いた瞬間から鳴らす
export const PIANO_GAIN = 0.49; // 合成のピアノと同じくらいの大きさにする
// 録音の楽器の鳴らし方（合成の音と録音を同じ条件で鳴らして測った値）：
//   gain＝合成の音と同じくらいの大きさにする倍率、tilt と mid＝高さによる大きさの傾き（1オクターブあたりの dB。mid の高さで gain ちょうど）。
//   録音そのものの「高い音ほど小さい（大きい）」傾きを半分だけ残し、曲の中のつり合いが大きく崩れないようにしてある。
//   rel＝鳴らし終わりに消える速さ（秒。0＝自然に消えるまで鳴らす）
export const INST_PLAY = {
  ebass: { gain: 0.4816, tilt: -0.87, mid: 50, rel: 0.06 }, ubass: { gain: 0.4743, tilt: 1.77, mid: 48, rel: 0.08 },
  strings: { gain: 0.0149, tilt: 2.17, mid: 71, rel: 0.18 }, organ: { gain: 0.0156, tilt: -0.52, mid: 71, rel: 0.08 },
  horn: { gain: 0.0165, tilt: -3.28, mid: 67, rel: 0.12 }, flute: { gain: 0.0103, tilt: -3.67, mid: 88, rel: 0.08 },
  piccolo: { gain: 0.0184, tilt: -3.1, mid: 90, rel: 0.06 }, marimba: { gain: 0.0249, tilt: 1.09, mid: 78, rel: 0 },
};
// メロディの高い音を控えめにする：LEAD_HI_FROM（MIDI）より上を 1オクターブにつき LEAD_HI_DB dB、LEAD_HI_TO まで
export const LEAD_HI_FROM = 88, LEAD_HI_TO = 104, LEAD_HI_DB = -5;
// 録音のドラムの大きさ
export const DRUM_GAIN = { kick: 2.158, snare: 1.074, rim: 0.71, hat: 0.896, ohat: 2.214, crash: 1.846 };
// 録音の弦・オルガン・ホルンを伴奏の和音に使う時の、全体の大きさ
export const CHORDS_TRIM = 0.42;
