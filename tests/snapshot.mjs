// 盤面を、比べるための形（数と文字だけの組）にする道具。Node（headless.mjs）とブラウザの中（lib.mjs の replay）の両方で使う
// src：{ dice, creatures, elapsed, fill } を、その時々の値を返す関数で渡す
export function boardSnap(src) {
  // サイコロの番号は前の画面（タイトルのデモなど）の続きから振られるので、このゲームの最初の番号を 0 とする
  const base = Math.min(...[...src.dice()].map((d) => d.id), Infinity);
  const id = (d) => (d ? d.id - base : -1), r = (v) => Math.round(v * 1e4) / 1e4; // 小数は4けたに丸める
  // 今の盤面を返す関数
  return () => {
    const dice = [...src.dice()].map((d) => [id(d), d.x, d.z, d.lv, d.state, d.top, r(d.h), d.chain || 0]).sort((a, b) => a[0] - b[0]);
    const creatures = src.creatures().map((c) => [c.x, c.z, c.score, c.maxChain, c.cleared, id(c.held)]);
    return { t: r(src.elapsed()), fill: r(src.fill()), dice, creatures };
  };
}
