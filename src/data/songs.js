// 曲のデータ：音階・ドラムのパターン・20 曲の定義・声部の名前と、曲ごとの声部のつり合い。曲を作る部分は ../songs.js、鳴らす部分は ../audio.js

// 音階（主音からの半音の数）
export const MODES = {
  major: [0, 2, 4, 5, 7, 9, 11],
  minor: [0, 2, 3, 5, 7, 8, 10],
  dorian: [0, 2, 3, 5, 7, 9, 10],
  mixolydian: [0, 2, 4, 5, 7, 9, 10],
  lydian: [0, 2, 4, 6, 7, 9, 11],
  harmonic: [0, 2, 3, 5, 7, 8, 11],
};

// ドラムパターン（1小節のステップ数ぶん。x=鳴らす）
export const DRUMS = {
  pop: { k: 'x.......x.x.....', s: '....x.......x...', h: 'x.x.x.x.x.x.x.x.' },
  march: { k: 'x...x...x...x...', s: '....x..x....x.xx', h: '..x...x...x...x.' },
  four: { k: 'x...x...x...x...', s: '....x.......x...', h: '..o...o...o...o.' },
  shuffle: { k: 'x.....x.x.......', s: '....x.......x...', h: 'x.xx.xx.xx.xx.x.' },
  bossa: { k: 'x..x..x.x..x..x.', s: '..x..x....x..x..', h: 'x.x.x.x.x.x.x.x.' },
  rush: { k: 'x.x.x.x.x.x.x.x.', s: '....x.......x...', h: 'xxxxxxxxxxxxxxxx' },
  half: { k: 'x.........x.....', s: '........x.......', h: 'x...x...x...x...' },
  festival: { k: 'x..x..x.x..x....', s: '....x.......x.x.', h: 'x.x.x.x.x.x.x.x.' },
  waltz: { k: 'x...........', s: '....x...x...', h: 'x.x.x.x.x.x.' },
  none: { k: '', s: '', h: '' },
};

const BASS_EVEN = [0, 2, 4, 6, 8, 10, 12]; // 下の root8 で根音を刻む所
// ベースの弾き方。小節の中のステップ（16分音符）→ [和音の何番目の音か（0 根音・1 3度・2 5度）, 長さ（ステップ。0 なら小節いっぱい）, 強さ, 上げる半音]
export const BASS = {
  pop: { 0: [0, 6], 6: [0, 2], 8: [2, 4], 12: [0, 3, 0.15, 12] },
  march: { 0: [0, 3], 4: [2, 3], 8: [0, 3], 12: [2, 3] },
  root8: { ...Object.fromEntries(BASS_EVEN.map((s) => [s, [0, 1.6, 0.17]])), 14: [2, 1.6, 0.17] },
  walk: { 0: [0, 3.5], 4: [1, 3.5], 8: [2, 3.5], 12: [0, 3.5, 0.2, 0, 1] }, // 5つ目は、音階の上で上げる段（次の小節へつなぐ経過音）
  long: { 0: [0, 0, 0.18] },
  waltz: { 0: [0, 4], 4: [2, 3, 0.1, 12], 8: [2, 3, 0.1, 12] },
};

// 曲データ（すべてこのゲームのためのオリジナル。パラメータから自動作曲する）
// 1曲＝和音の進み方（A・B。音階の何番目か）と、旋律・ベース・太鼓の型の名前。旋律は seed から自動で作る
//   bpm 速さ（1分間の拍数）／key もとになる音の高さ（MIDI の番号。60＝真ん中のド）／mode 音階の種類（major 明るい・minor 暗い など）
//   lead 主旋律の音色／bass・drums ベースと太鼓の型／swing 裏の音を遅らせてはねる量／beats 1小節の拍数（書かなければ 4）
//   arp 分散和音を付けるか／pad 和音を長く伸ばすか／penta 旋律を5音の音階だけで作るか／density 旋律の音の多さ（書かなければ既定）／seed 旋律の種（変えると別の旋律になる）
export const SONGS = [
  { title: 'はじまりの草原', bpm: 112, key: 60, mode: 'major', A: [0, 4, 5, 3], B: [3, 4, 2, 5], lead: 'square', bass: 'pop', drums: 'pop', arp: true, pad: true, seed: 11, density: 0.75 },
  { title: 'コロコロ行進曲', bpm: 120, key: 62, mode: 'major', A: [0, 3, 4, 0], B: [5, 3, 1, 4], lead: 'square', bass: 'march', drums: 'march', arp: false, pad: false, seed: 23, density: 0.8 },
  { title: 'モフのおさんぽ', bpm: 100, key: 65, mode: 'mixolydian', A: [0, 6, 3, 0], B: [3, 6, 0, 4], lead: 'triangle', bass: 'walk', drums: 'shuffle', swing: 0.18, arp: false, pad: true, seed: 37, density: 0.65 },
  { title: 'サイコロ・ステップ', bpm: 126, key: 57, mode: 'dorian', A: [0, 3, 0, 6], B: [2, 3, 4, 6], lead: 'sawtooth', bass: 'root8', drums: 'four', arp: true, pad: true, seed: 41, density: 0.7 },
  { title: 'ひだまりの午後', bpm: 92, key: 67, mode: 'lydian', A: [0, 1, 0, 4], B: [5, 1, 3, 4], lead: 'bell', bass: 'long', drums: 'bossa', arp: true, pad: true, seed: 53, density: 0.55 },
  { title: 'よるのダイス工場', bpm: 118, key: 57, mode: 'minor', A: [0, 5, 6, 4], B: [3, 0, 6, 4], lead: 'square', bass: 'root8', drums: 'four', arp: true, pad: true, seed: 67, density: 0.7 },
  { title: 'くもの上のワルツ', bpm: 138, key: 65, mode: 'major', A: [0, 3, 4, 0], B: [5, 1, 4, 0], lead: 'bell', bass: 'waltz', drums: 'waltz', beats: 3, arp: false, pad: true, seed: 71, density: 0.7 },
  { title: 'チェイン・ラッシュ', bpm: 150, key: 64, mode: 'minor', A: [0, 6, 5, 6], B: [3, 4, 0, 4], lead: 'sawtooth', bass: 'root8', drums: 'rush', arp: true, pad: false, seed: 83, density: 0.85 },
  { title: 'ころがる虹', bpm: 132, key: 64, mode: 'major', A: [0, 5, 3, 4], B: [1, 4, 0, 5], lead: 'square', bass: 'pop', drums: 'pop', arp: true, pad: true, seed: 97, density: 0.8 },
  { title: 'しずかな湖', bpm: 76, key: 62, mode: 'major', A: [0, 2, 3, 0], B: [5, 3, 1, 4], lead: 'sine', bass: 'long', drums: 'none', arp: true, pad: true, seed: 101, density: 0.45 },
  { title: 'からくり時計', bpm: 110, key: 60, mode: 'harmonic', A: [0, 3, 4, 0], B: [5, 1, 4, 4], lead: 'bell', bass: 'march', drums: 'march', arp: true, pad: false, seed: 113, density: 0.75 },
  { title: 'おまつりサイコロ', bpm: 128, key: 62, mode: 'major', A: [0, 0, 3, 4], B: [5, 3, 4, 0], lead: 'square', bass: 'root8', drums: 'festival', penta: true, arp: false, pad: false, seed: 127, density: 0.85 },
  { title: 'ほしふる平原', bpm: 96, key: 66, mode: 'lydian', A: [0, 1, 5, 4], B: [3, 1, 0, 4], lead: 'triangle', bass: 'long', drums: 'half', arp: true, pad: true, seed: 131, density: 0.55 },
  { title: 'いそげ！モフ', bpm: 160, key: 67, mode: 'major', A: [0, 4, 3, 4], B: [5, 4, 3, 4], lead: 'square', bass: 'root8', drums: 'rush', arp: false, pad: false, seed: 149, density: 0.9 },
  { title: 'ゆきのダイス', bpm: 88, key: 62, mode: 'minor', A: [0, 5, 2, 6], B: [3, 0, 3, 4], lead: 'bell', bass: 'long', drums: 'half', arp: true, pad: true, seed: 151, density: 0.5 },
  { title: 'ジャングル・ロール', bpm: 116, key: 59, mode: 'dorian', A: [0, 3, 0, 3], B: [6, 3, 4, 6], lead: 'triangle', bass: 'walk', drums: 'bossa', penta: true, arp: false, pad: true, seed: 163, density: 0.7 },
  { title: 'ネオン・キューブ', bpm: 124, key: 56, mode: 'minor', A: [0, 0, 5, 6], B: [3, 3, 4, 4], lead: 'sawtooth', bass: 'root8', drums: 'four', arp: true, pad: true, seed: 173, density: 0.7 },
  { title: 'さばくの蜃気楼', bpm: 104, key: 62, mode: 'harmonic', A: [0, 1, 0, 4], B: [5, 4, 1, 4], lead: 'sawtooth', bass: 'pop', drums: 'shuffle', swing: 0.12, arp: false, pad: true, seed: 181, density: 0.65 },
  { title: 'ちいさな冒険', bpm: 108, key: 65, mode: 'mixolydian', A: [0, 6, 0, 3], B: [4, 3, 6, 0], lead: 'square', bass: 'pop', drums: 'pop', arp: true, pad: false, seed: 191, density: 0.75 },
  { title: 'フィナーレ・ファンファーレ', bpm: 138, key: 60, mode: 'major', A: [0, 3, 4, 0], B: [3, 4, 5, 4], lead: 'sawtooth', bass: 'march', drums: 'march', arp: true, pad: true, seed: 199, density: 0.8 },
];

// 声部のキーと、画面に出す名前
export const PARTS = ['melody', 'piano', 'chords', 'bass', 'drums'];
// 画面に出す声部の名前
export const PART_NAMES = { melody: 'メロディ', piano: 'ピアノ', chords: '伴奏の和音', bass: 'ベース', drums: 'ドラム' };

// 曲ごとの声部のつり合い（実際に鳴らして測った音量から決めた倍率。1＝そのまま）
// 目安：メロディが一番前、ベースとドラムがその下、伴奏の和音（弦・オルガン・ホルン）とピアノは後ろで支える（曲の始め14秒を書き出して測定）
export const SONG_MIX = [
  {melody: 1.76, piano: 1.07, chords: 1.15, bass: 0.7, drums: 0.85}, // 0 はじまりの草原
  {melody: 1.83, piano: 1.3, chords: 1.73, bass: 0.69, drums: 0.7}, // 1 コロコロ行進曲
  {melody: 1.68, piano: 1.3, chords: 1.08, bass: 0.78, drums: 0.85}, // 2 モフのおさんぽ
  {melody: 2.58, piano: 1, chords: 1.24, bass: 0.77, drums: 0.68}, // 3 サイコロ・ステップ
  {melody: 2.37, piano: 1.19, chords: 1.11, bass: 0.94, drums: 0.65}, // 4 ひだまりの午後
  {melody: 1.66, piano: 1.06, chords: 1.13, bass: 0.76, drums: 0.69}, // 5 よるのダイス工場
  {melody: 1.7, piano: 1.3, chords: 1.24, bass: 0.89, drums: 1.02}, // 6 くもの上のワルツ
  {melody: 2.75, piano: 1.02, chords: 1.79, bass: 0.77, drums: 0.46}, // 7 チェイン・ラッシュ
  {melody: 1.66, piano: 1.07, chords: 1.12, bass: 0.68, drums: 0.77}, // 8 ころがる虹
  {melody: 1.75, piano: 1.19, chords: 1.08, bass: 0.91, drums: 1.3}, // 9 しずかな湖
  {melody: 1.72, piano: 1.07, chords: 1.73, bass: 0.69, drums: 0.7}, // 10 からくり時計
  {melody: 1.72, piano: 1.3, chords: 1.76, bass: 0.76, drums: 0.61}, // 11 おまつりサイコロ
  {melody: 1.63, piano: 1.17, chords: 1.1, bass: 0.87, drums: 1.08}, // 12 ほしふる平原
  {melody: 1.63, piano: 1.3, chords: 1.81, bass: 0.78, drums: 0.44}, // 13 いそげ！モフ
  {melody: 2.14, piano: 1.19, chords: 1.12, bass: 0.91, drums: 1.15}, // 14 ゆきのダイス
  {melody: 1.7, piano: 1.3, chords: 1.16, bass: 0.74, drums: 0.6}, // 15 ジャングル・ロール
  {melody: 2.57, piano: 1.02, chords: 1.24, bass: 0.76, drums: 0.69}, // 16 ネオン・キューブ
  {melody: 2.56, piano: 1.3, chords: 1.12, bass: 0.7, drums: 0.89}, // 17 さばくの蜃気楼
  {melody: 1.55, piano: 1.13, chords: 1.68, bass: 0.7, drums: 0.85}, // 18 ちいさな冒険
  {melody: 2.82, piano: 1, chords: 1.23, bass: 0.69, drums: 0.65}, // 19 フィナーレ・ファンファーレ
];

// 旋律の作り方：chordRate 拍の頭でなくても和音の音にする割合／nearest いちばん近い音を選ぶ割合（残りは2番目）／steps 歩かせる幅の候補／range 高さの範囲（音階の何番目か）
export const MELODY = { chordRate: 0.35, nearest: 0.6, steps: [-2, -1, -1, 1, 1, 2], range: [3, 14] };
// 旋律のリズム。鳴らす割合：beat 拍の頭・half 半拍・quarter それより細かい所（scale と曲ごとの density を掛ける）／endBeat 終わりの小節の2拍目を鳴らす割合／longest 音の長さの上限（16分音符の数）／cut 音を1つ短く切る割合
export const RHYTHM = { beat: 0.85, half: 0.5, quarter: 0.2, scale: 1.25, endBeat: 0.6, longest: 6, cut: 0.25 };
export const SONG_SECS = 180; // 1曲の短くてもの長さ（秒）
