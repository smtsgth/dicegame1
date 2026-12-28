// 題名画面を早く出すため、急がない準備（草木・題名の飾りなど）を、最初の1コマを描いた後に回す
const queue = []; // まだしていない準備（入れた順）
let started = false; // 最初の1コマを描いたか
let waiting = false; // 次の準備の順番待ちをしているか

// 1つしたら画面に返し、次のコマでまた1つ（まとめてすると画面が長く止まる）
function next() {
  waiting = false;
  const job = queue.shift();
  if (!job) return;
  ask();
  job();
}
// 次のコマの描き終わりを待つ（コマの始めに知らせが来るので、その直後に置く）
function ask() {
  if (waiting || !started || !queue.length) return;
  waiting = true;
  requestAnimationFrame(() => setTimeout(next));
}
// 準備 job を、最初の1コマの後に回す。もう描き始めていれば、次のコマから順にする
export function later(job) { queue.push(job); ask(); }
// 最初の1コマを描いた後に main.js が1度呼ぶ
export function firstFrameDone() { started = true; ask(); }
