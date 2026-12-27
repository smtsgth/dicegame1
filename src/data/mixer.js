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
