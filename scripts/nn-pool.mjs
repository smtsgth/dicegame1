// ニューラルCPUの対戦を、Node の Worker で並列に回す部品（nn-eval.mjs・nn-tune.mjs が使う）。
// 1試合＝NN の席 1 つと通常CPU 3 つ。乱数の種を決めて回すので、同じ種なら同じ盤面で始まり、設定どうしを同じ条件で比べられる。
// ブラウザは要らない（ゲームの盤面を進める部分は画面から切り離してあるので、Node でそのまま動く）。
import { readFileSync } from 'node:fs';
import { availableParallelism } from 'node:os';
import { fileURLToPath } from 'node:url';
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';

export const DEFAULT_NET = fileURLToPath(new URL('../assets/nn/default.json', import.meta.url)); // ゲームに入っている標準の重み

// 設定 cfg に書ける項目。depth・mix・level・nnLevel・ai は試合の条件、w は評価の係数の一部、ほかは読み方（nn-search.js の searchCfg）
export async function checkCfg(cfg) {
  // 打ち間違いに気付けるよう、知らない項目があれば止める
  const { searchCfg } = await import('../src/game/nn-search.js');
  const { DEFAULT_W } = await import('../src/game/nn-sim.js');
  const { AI_LEVELS } = await import('../src/ai.js');
  const keys = [...Object.keys(searchCfg), 'depth', 'mix', 'level', 'nnLevel', 'ai'];
  for (const k of Object.keys(cfg)) if (!keys.includes(k)) throw new Error(`設定に知らない項目があります: ${k}（使えるのは ${keys.join(' ')}）`);
  for (const k of Object.keys({ ...cfg.w, ...cfg.deepW })) if (!(k in DEFAULT_W)) throw new Error(`係数に知らない項目があります: ${k}（使えるのは ${Object.keys(DEFAULT_W).join(' ')}）`);
  const aiKeys = [...Object.keys(AI_LEVELS.normal), 'off', 'auto'];
  for (const k of Object.keys(cfg.ai || {})) if (!aiKeys.includes(k)) throw new Error(`CPUの設定に知らない項目があります: ${k}（使えるのは ${aiKeys.join(' ')}）`);
  if (cfg.ai && cfg.nnLevel) throw new Error('ai と nnLevel は同時に指定できません（ai は全員の席にかかります）');
  return cfg;
}

// 平均と、その標準誤差
export function meanSe(a) {
  // 平均と、その標準誤差（ばらつき ÷ √数）
  const n = a.length, mean = a.reduce((s, x) => s + x, 0) / n;
  const se = n > 1 ? Math.sqrt(a.reduce((s, x) => s + (x - mean) ** 2, 0) / (n - 1) / n) : 0;
  return { mean, se };
}
// 同じ種で回した2つの結果の、試合ごとの差（b − a）の平均と標準誤差。f で試合の値を取り出す（games の1件は [NNの得点, CPUの平均, 1位なら1]）
export const pairedDiff = (a, b, f = (g) => g[0]) => meanSe(a.games.map((g, i) => f(b.games[i]) - f(g)));

// 試合ごとの結果を1つにまとめる
function summarize(games, ms) {
  const n = games.length, nn = meanSe(games.map((g) => g[0]));
  return { n, nn: nn.mean, se: nn.se, cpu: meanSe(games.map((g) => g[1])).mean, wins: games.reduce((s, g) => s + g[2], 0), msGame: ms / n, games };
}

// Worker を workers 個立てて、evaluate(cfg, seeds) で試合を回す。net は使う重みのファイル
export async function createPool({ net = DEFAULT_NET, workers = availableParallelism() } = {}) {
  // free：手の空いた係、queue：待っている仕事
  const free = [], queue = [], all = [];
  let seq = 0, dead = null;
  const pump = () => { while (free.length && queue.length) { const w = free.pop(); w.job = queue.shift(); w.postMessage({ id: w.job.id, cfg: w.job.cfg, seeds: w.job.seeds }); } }; // 空いた係に、待っている仕事を渡す
  // Worker が落ちたら、待っている仕事をすべて失敗にする
  const fail = (e) => { dead = e; for (const w of all) if (w.job) { w.job.reject(e); w.job = null; } while (queue.length) queue.shift().reject(e); }; // 係が1つでも倒れたら、待っている仕事を全部失敗にする
  await Promise.all(Array.from({ length: workers }, () => new Promise((resolve, reject) => {
    const w = new Worker(new URL(import.meta.url), { workerData: { nnPool: true, net } });
    all.push(w);
    w.on('error', (e) => { reject(e); fail(e); });
    w.on('message', (m) => {
      if (m.ready) { free.push(w); resolve(); return; }
      const job = w.job; w.job = null; free.push(w); job.resolve(m); pump();
    });
  })));
  const run = (cfg, seeds) => new Promise((resolve, reject) => { if (dead) { reject(dead); return; } queue.push({ id: ++seq, cfg, seeds, resolve, reject }); pump(); }); // 試合をまとめて1つ頼む
  return {
    // seeds を chunk 個ずつに分けて並列に回し、試合ごとの結果を種の順にまとめて返す
    async evaluate(cfg, seeds, chunk = 20) {
      await checkCfg(cfg);
      const parts = [];
      for (let i = 0; i < seeds.length; i += chunk) parts.push(seeds.slice(i, i + chunk));
      const rs = await Promise.all(parts.map((p) => run(cfg, p)));
      return summarize(rs.flatMap((r) => r.games), rs.reduce((s, r) => s + r.ms, 0));
    },
    close: () => Promise.all(all.map((w) => w.terminate())),
  };
}

// ---- Worker の側：重みを読み込んで、頼まれた種の試合を回す ----
if (!isMainThread && workerData?.nnPool) {
  // ここからは係の側：ゲームを読み込み、頼まれた種の試合を回して点を返す
  const { setBrain } = await import('../src/game/nn.js');
  const { netFromB64 } = await import('../src/game/weights-io.js');
  const { playGame } = await import('../src/app/selfplay.js');
  const { searchCfg } = await import('../src/game/nn-search.js');
  const { AI_LEVELS, AUTO_DEFAULT, OFF_DEFAULT } = await import('../src/ai.js');
  setBrain(netFromB64(JSON.parse(readFileSync(workerData.net, 'utf8')).st));
  const base = { ...searchCfg };
  parentPort.on('message', ({ id, cfg, seeds }) => {
    const { depth = 2, mix = false, level = 'normal', nnLevel = '', ai = null, w = {}, ...search } = cfg;
    // ai：CPU の細かい設定（level のプリセットに上書き。全員の席にかける。NN の席も考える時間・速さ・空中技はこれになる。
    // 値を指定した項目は、プリセットで「無効」でも有効になる）
    const custom = ai && { ...AI_LEVELS[level], auto: [...AUTO_DEFAULT], off: OFF_DEFAULT.filter((k) => !(k in ai)), ...ai };
    // w は、浅い先読み用と深い先読み用の両方に重ねる（どの手数でも、指定した値で測れる）
    Object.assign(searchCfg, base, search, { w: { ...base.w, ...w }, deepW: { ...base.deepW, ...search.deepW, ...w } });
    const t = performance.now();
    const games = seeds.map((seed) => {
      const [nn, ...others] = playGame({ kind: 'eval', level, nnLevel, cfg: custom, seed, depth, mix }).scores;
      return [nn, others.reduce((s, x) => s + x, 0) / others.length, nn > Math.max(...others) ? 1 : 0]; // 同点は1位に数えない
    });
    parentPort.postMessage({ id, games, ms: performance.now() - t });
  });
  parentPort.postMessage({ ready: true });
}
