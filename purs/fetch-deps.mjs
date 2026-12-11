// 依存パッケージを GitHub から取ってくる（PureScript のパッケージ配布サーバーに届かない環境用。届くなら npx spago build でもよい）
//   node fetch-deps.mjs → .deps/<名前>/ に deps.json の版を置く
import fs from 'fs';
import { execFileSync } from 'child_process';
const here = new URL('.', import.meta.url).pathname;
const deps = JSON.parse(fs.readFileSync(here + 'deps.json', 'utf8'));
for (const [name, { repo, ref }] of Object.entries(deps)) {
  const dir = `${here}.deps/${name}`;
  if (fs.existsSync(dir)) continue;
  // タグは v を付けたものと付けないものがある
  const refs = ref.startsWith('v') ? [ref, ref.slice(1)] : [ref, 'v' + ref];
  let ok = false;
  for (const r of refs) {
    try { execFileSync('git', ['clone', '-q', '--depth', '1', '--branch', r, `https://github.com/${repo}`, dir], { stdio: 'pipe' }); ok = true; break; } catch (e) { fs.rmSync(dir, { recursive: true, force: true }); }
  }
  if (!ok) throw new Error(`${name}: ${repo} の ${ref} を取ってこられない`);
}
console.log(`${Object.keys(deps).length} packages ready`);
