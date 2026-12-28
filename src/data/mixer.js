// 音の通り道の設定値：圧縮器・音割れ防止・響き・遅れ・フィルタ。組み立てるのは ../audio.js
// 圧縮器：threshold（dB）を超えた分を 1/ratio に抑える。attack・release は抑え始める・戻るまでの秒、knee は効き始めのなだらかさ
export const MIXER = {
  latency: 0.05, // 音の処理のゆとり（秒）。重い瞬間でも途切れにくい。効果音の遅れは気にならない程度
  bgmComp: { threshold: -16, ratio: 4, attack: 0.005, release: 0.2 },
  seComp: { threshold: -14, ratio: 4, attack: 0.003, release: 0.15 },
  limiter: { threshold: -2, knee: 0, ratio: 20, attack: 0.002, release: 0.15 }, // 合わせた音が上限近くになった時だけ抑える
  clip: { points: 1025, drive: 1.2 }, // 最後の、やわらかいクリップ（drive：曲がりの強さ）
  bgmIn: 1.2, seIn: 0.7, // 圧縮器に入れる前の大きさ
  seCeil: { points: 2049, max: 0.32, knee: 0.2 }, // 効果音の天井：knee まではそのまま、それより大きい音は max を超えないように丸める
  reverb: { secs: 2.4, decay: 2.6, out: 0.5, se: 0.35, bgm: 0.25 }, // 響きの長さ・減り方・戻す大きさと、効果音・BGM から送る量
  seSoft: { f: 5000, q: 0.5 }, // 効果音の高い所をなだらかに削る
  delay: { feedback: 0.3, wet: 0.22 }, // 主旋律の山びこ：くり返しの残り方・混ぜる量
  rotary: { rate: 6, depth: 0.1 }, // オルガンの回転スピーカーの揺れ（毎秒の回数・深さ）
  strings: { rate: 5.3, depth: 7 }, // 弦のビブラート（毎秒の回数・音程の幅。セント）
  bgmMax: 0.55, // BGM の音量 100% の時の大きさ（効果音とのつり合い）
};

// ---- BGM を弾く人の癖（鳴らすのは ../audio-bgm.js） ----
// [下限, 乱数で足す幅] は毎回の強さのゆらぎ。1 がふつうの強さ
export const BGM_PLAY = {
  tick: 25, lead: 0.12, late: 0.05, // 予約を見直す間隔（ミリ秒）／始めるまでの秒／これより遅れたら、過ぎた音を飛ばす秒
  fade: 0.05, drop: 1500, // 止める時に音を絞る秒と、絞った後に部品を外すまでのミリ秒
  drums: { hum: [0.88, 0.24], beat: 1, off: 0.8, kick: 0.9, fill: [0.7, 0.3] }, // 拍の頭・それ以外の強さ、頭でないバスドラム、おかずの始めと増える分
  bass: { down: 24, hum: [0.92, 0.16] }, // down：何半音下げるか
  chords: { down: 12, pad: 0.8, plain: 0.6, att: 0.3, organ: 0.45, horn: 0.22 }, // 弦の強さ（のばす伴奏・ふつう）と立ち上がり、重ねるオルガンとホルン
  arp: { up: 12, min: 0.5, hum: [0.85, 0.15], accent: 0.1 }, // ピアノの分散和音：短くても min 秒、2拍ごとの頭を accent だけ強く
  melody: { up: 12, keep: 0.95, harmony: 0.45 }, // keep：音符の長さのうち鳴らす割合、harmony：3度下のハモりの強さ
};
export const TONE = { att: 0.005, tail: 0.05 }; // 発振器1つの音：立ち上がり（秒）と、消えた後に止めるまでの間（秒）
