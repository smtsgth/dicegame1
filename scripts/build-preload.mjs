// 起動に使うプログラムの一覧を index.html に書き込む：node scripts/build-preload.mjs（src/ の読み込みを変えたら実行する）
//   ブラウザは、ファイルを読み終わるまで、その先でどのファイルを使うか分からない。何段も続くと待ち時間が積み重なるので、
//   使うファイルを全部 <link rel="modulepreload"> で先に知らせ、いっぺんに読ませる。古くなっていないかは tests/imports.mjs が確かめる
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..'), HTML = join(ROOT, 'index.html');
const BEGIN = '<!-- 起動に使うプログラム（scripts/build-preload.mjs が書く） -->\n', END = '<!-- 起動に使うプログラムここまで -->\n';

// ファイル f が読み込むファイル（絶対パス）
export const importsOf = (f) => [...readFileSync(f, 'utf8').matchAll(/^(?:import|export)\s(?:[^'"]*?from\s*)?['"](\.[^'"]+)['"]/gm)].map((m) => join(dirname(f), m[1]));
// 入口 src/main.js からたどれるファイル全部を、近い順に並べる（リポジトリからの相対パス）
function reachable() {
  const list = [join(ROOT, 'src/main.js')];
  for (const f of list) for (const d of f.includes('/vendor/') ? [] : importsOf(f)) if (!list.includes(d)) list.push(d); // list は、回しながら伸びていく
  return list.map((f) => relative(ROOT, f).replaceAll('\\', '/'));
}
// 一覧を今の読み込みに合わせた index.html の中身
export function withPreload(html = readFileSync(HTML, 'utf8')) {
  const from = html.indexOf(BEGIN), to = html.indexOf(END);
  if (from < 0 || to < 0) throw new Error('index.html に、一覧を書く場所の目印が無い');
  return html.slice(0, from + BEGIN.length) + reachable().map((f) => `<link rel="modulepreload" href="${f}">\n`).join('') + html.slice(to);
}
// じかに実行した時だけ書き込む
if (process.argv[1] === fileURLToPath(import.meta.url)) { writeFileSync(HTML, withPreload()); console.log('index.html の一覧を書き直した'); }
