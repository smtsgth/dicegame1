// src/ の読み込みが輪になっていないか（A が B を、B が A を読む形。読み込む順番で動きが変わる原因になる）と、読む先のファイルがあるかを確かめる。Node だけで動く
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

// ROOT このリポジトリ・SRC 調べるフォルダ・name 画面に出す短い名前
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..'), SRC = join(ROOT, 'src'), name = (f) => relative(ROOT, f);
const files = readdirSync(SRC, { recursive: true }).filter((f) => f.endsWith('.js')).map((f) => join(SRC, f)); // src の全ファイル
let fails = 0; // 見つけた誤りの数
const fail = (msg) => { fails++; console.log('NG  ' + msg); }; // 1つ失敗として数える
const deps = new Map(files.map((f) => [f, [...readFileSync(f, 'utf8').matchAll(/^(?:import|export)\s(?:[^'"]*?from\s*)?['"](\.[^'"]+)['"]/gm)].map((m) => join(dirname(f), m[1]))])); // ファイル → 読み込んでいるファイル
for (const [f, list] of deps) for (const d of list) if (!existsSync(d)) fail(`${name(f)} が読む ${name(d)} が無い`);
// 深さ優先でたどり、いま通っている道（path）に戻ってきたら輪
const done = new Set();
// ファイル f から先をたどる。path：ここまで通ってきた道
function visit(f, path) {
  // たどった道に自分がいれば、読み込みが輪になっている
  const i = path.indexOf(f);
  if (i >= 0) { fail('輪：' + [...path.slice(i), f].map(name).join(' → ')); return; }
  if (done.has(f)) return;
  for (const d of deps.get(f) || []) visit(d, [...path, f]);
  done.add(f);
}
for (const f of files) visit(f, []);
console.log(JSON.stringify({ test: 'imports', files: files.length, fails }));
process.exit(fails ? 1 : 0);
