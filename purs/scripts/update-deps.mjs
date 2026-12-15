// spago.lock の版から deps.json（GitHub から直接取ってくるときの一覧）を作り直す
//   node scripts/update-deps.mjs   （spago install で依存を変えた後に）
// 置き場所（GitHub のリポジトリ）は PureScript のレジストリ（spago が取ってきた写し）の metadata から読む
import fs from 'fs';
import os from 'os';
const here = new URL('..', import.meta.url).pathname;
const lock = JSON.parse(fs.readFileSync(here + 'spago.lock', 'utf8'));
const reg = `${os.homedir()}/.cache/spago-nodejs/registry/metadata`;
const out = {};
for (const [name, p] of Object.entries(lock.packages).sort()) {
  const loc = JSON.parse(fs.readFileSync(`${reg}/${name}.json`, 'utf8')).location;
  const meta = JSON.parse(fs.readFileSync(`${reg}/${name}.json`, 'utf8'));
  const ref = meta.published?.[p.version]?.ref || `v${p.version}`;
  out[name] = { repo: `${loc.githubOwner}/${loc.githubRepo}`, ref };
}
fs.writeFileSync(here + 'deps.json', JSON.stringify(out, null, 1) + '\n');
console.log(`deps.json: ${Object.keys(out).length} packages`);
