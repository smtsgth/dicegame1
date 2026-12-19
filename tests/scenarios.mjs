// 再現テストで試す設定（ブラウザ版 replay.mjs と、画面なし版 headless.mjs で共有）
export const SCENARIOS = [
  { name: 'よわい・4人・16マス', seed: 101, level: 'easy', sec: 40, settings: { players: 4, control: 'watch', size: 16, dens: 30, time: 0, endFill: 100 } },
  { name: 'ふつう・6人・20マス', seed: 202, level: 'normal', sec: 60, settings: { players: 6, control: 'watch', size: 20, dens: 40, time: 0, endFill: 100 } },
  { name: 'つよい・3人・12マス・高く積む・埋まって終わる', seed: 303, level: 'hard', sec: 60, settings: { players: 3, control: 'watch', size: 12, dens: 50, time: 0, endFill: 100, maxStack: 5, throwMax: 4, climb: 2, jump1H: 3 } },
  { name: 'おに・6人・24マス', seed: 404, level: 'oni', sec: 45, settings: { players: 6, control: 'watch', size: 24, dens: 35, time: 0, endFill: 100 } },
  { name: 'つよい・湧き上がり速い・連鎖倍率・1の目すべて', seed: 505, level: 'hard', sec: 45, settings: { players: 4, control: 'watch', size: 14, dens: 45, time: 0, endFill: 100, spawn: 500, riseTime: 0.5, sinkTime: 0.5, chainRate: 2, oneRange: 'all', pushMax: 3 } },
  { name: 'ふつう・自分あり（動かない）・時間切れ', seed: 606, level: 'normal', sec: 35, settings: { players: 4, control: 'human', size: 14, dens: 30, time: 30, endFill: 100 } },
  { name: 'よわい・2人・広い盤面・湧き上がり多め', seed: 707, level: 'easy', sec: 40, settings: { players: 2, control: 'watch', size: 30, dens: 75, time: 0, endFill: 80, spawn: 100 } },
];

