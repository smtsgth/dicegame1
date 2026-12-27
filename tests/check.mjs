// テストの確かめる部品：check は1件ごとに OK / NG を出す。finish で数をまとめて出し、NG があれば失敗で終わる
let checks = 0, fails = 0;
// 1つ確かめる。cond が偽なら NG として数える
export function check(name, cond, info = '') {
  checks++; if (!cond) fails++;
  console.log(`${cond ? 'OK' : 'NG'}  ${name}${info ? `  (${info})` : ''}`);
}
// 結果をまとめて出し、NG があれば失敗で終わる
export function finish(test) {
  console.log(JSON.stringify({ test, checks, fails }));
  process.exit(fails ? 1 : 0);
}
