// 思考の手順が共有する「覚えておくこと」の箱（Monad.purs の AI の中身）。
// 考え始めに Ctx から作り、考え終わりに新しい Ctx として取り出す（渡された Ctx は書き換えない）
export const newBox = (ctx) => ({ seed: ctx.seed, mind: ctx.mind, stats: ctx.stats });
export const boxCtx = (b) => ({ seed: b.seed, mind: b.mind, stats: b.stats }); // 置き場 → 外へ返す形
export const getMindImpl = (b) => b.mind; // 覚えていることを読む
export const setMindImpl = (b, m) => { b.mind = m; return m; }; // 覚えていることを書く
export const getStatsImpl = (b) => b.stats; // 計測を読む
export const setStatsImpl = (b, s) => { b.stats = s; return s; }; // 計測を書く
// xorshift32（Random.nextRandom と同じ数を同じ順に出す）
export const randomImpl = (b) => {
  let s = b.seed;
  s ^= s << 13;
  s ^= s >>> 17;
  s ^= s << 5;
  b.seed = s | 0;
  return (s >>> 0) / 4294967296;
};
