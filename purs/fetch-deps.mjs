// 依存パッケージを GitHub から取ってくる（PureScript のパッケージ配布サーバーに届かない環境用。届くなら npx spago build でもよい）
//   node fetch-deps.mjs → .deps/<名前>/ に deps.json の版を置く
import fs from 'fs';
import { execFileSync } from 'child_process';
const here = new URL('.', import.meta.url).pathname;
const deps = JSON.parse(fs.readFileSync(here + 'deps.json', 'utf8'));
for (const [name, { repo, ref }] of Object.entries(deps)) {
  const dir = `${here}.deps/${name}`;
  if (fs.existsSync(dir)) continue;
  execFileSync('git', ['clone', '-q', '--depth', '1', '--branch', ref, `https://github.com/${repo}`, dir], { stdio: 'inherit' });
}
console.log(`${Object.keys(deps).length} packages ready`);
