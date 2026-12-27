// シグナル：値が変わると、その値を読んだ処理だけが自動でもう一度動く小さな仕組み（設定画面の表示を設定の値に追従させる）
//   const n = signal(1);
//   effect(() => { $('num').textContent = n.get(); }); …… すぐに1回動き、n が変わるたびにまた動く
//   n.set(2);
// どの処理がどの値を使うかは、動いている間に get() した値から毎回調べ直すので、手で登録しなくてよい
let running = null;          // いま動いている effect（get() した値は、これを覚える）
let depth = 0;               // 入れ子になっている batch の数
const waiting = new Set();   // 値が変わったので、もう一度動かす effect（同じものは1回だけ）

// 待っている effect を順に動かす。1つが失敗しても残りは動かし、最初のエラーを最後に投げる
function flush() {
  if (depth || running) return; // まとめている途中・effect の中で変えた時は、それが終わってから
  const errors = [];
  for (const run of waiting) { // 動かしている間に増えた分も、この繰り返しで拾う
    waiting.delete(run);
    try { run(); } catch (e) { errors.push(e); }
  }
  if (errors.length) throw errors[0];
}

// 値を1つ持つ。get() 読む（effect の中なら、変わった時に動かす相手として覚える）／set(v) 変える
// 同じ値を入れても何も起きない。配列やオブジェクトは中身だけ変わっていることがあるので、いつも変わったとみなす
export function signal(value) {
  const readers = new Set(); // この値を読んだ effect
  return {
    get() {
      if (running) { readers.add(running); running.sources.add(readers); }
      return value;
    },
    set(v) {
      if (Object.is(v, value) && (typeof v !== 'object' || v === null)) return;
      value = v;
      for (const run of readers) waiting.add(run);
      flush();
    },
  };
}

// fn をすぐに1回動かし、中で読んだ値が変わるたびにもう一度動かす。戻り値：止める関数
export function effect(fn) {
  // 前に読んだ値とのつながりを切る（条件によって読む値が変わっても、古い値では動かない）
  const forget = () => { for (const readers of run.sources) readers.delete(run); run.sources.clear(); };
  // 本体：読んでいた値とのつながりを切り、fn を動かしながら付け直す（読む値が変わっても正しく追える）
  function run() {
    forget();
    const outer = running; running = run;
    try { fn(); } finally { running = outer; }
  }
  run.sources = new Set();
  run();
  flush(); // fn の中で変えた値があれば、それを読む effect を動かす
  return () => { forget(); waiting.delete(run); };
}

// fn の中でいくつ値を変えても、effect は最後に1回だけ動かす
export function batch(fn) {
  depth++;
  try { fn(); } finally { depth--; flush(); }
}
