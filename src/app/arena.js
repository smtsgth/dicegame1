// 重み対抗戦：選んだ重み（と、ふつうのCPU）を同じ盤面で戦わせて、平均得点と 1 位の回数を出す。席は試合ごとにずらして有利不利をならす。
import { playGame } from './selfplay.js';
import { trainer } from './train-state.js';

const SEATS = 4, SEED = { from: 1000, step: 7919 }; // 1試合の席の数と、試合の種の付け方（どの組み合わせでも同じ種になるよう固定）

// 試合の一覧を作る。席は試合ごとに1つずつずらし、始まりの場所の有利・不利をならす。空いた席（-1）はふつうの CPU
function makeJobs(entries, games, spec) {
  const k = entries.length;
  return Array.from({ length: games }, (_, g) => {
    const seat = Array.from({ length: SEATS }, (__, i) => (i < k ? (i + g) % k : -1));
    return { id: g, kind: 'duel', depth: trainer.depth, budget: trainer.budget, level: spec.level, cfg: spec.cfg, seed: SEED.from + g * SEED.step, seat, ws: seat.map((e) => (e >= 0 ? entries[e].p : null)) };
  });
}
// 並列に回す係（Worker）を par 人用意する。作れない端末では空
function hire(par) {
  const ws = [];
  try { for (let i = 0; i < par; i++) ws.push(new Worker(new URL('./selfplay-worker.js', import.meta.url), { type: 'module' })); }
  catch (e) { for (const w of ws) w.terminate(); return []; }
  return ws;
}
// 空いた係に次の試合を渡していき、全員の仕事が無くなったら終わる。add(job, scores)：1試合終わるごとに呼ぶ
function runParallel(ws, jobs, add) {
  return new Promise((resolve) => {
    let next = 0, fin = 0;
    const feed = (w) => { if (next >= jobs.length) { if (++fin >= ws.length) resolve(); return; } const j = jobs[next++]; w.job = j; w.postMessage(j); };
    for (const w of ws) { w.onmessage = (e) => { add(w.job, e.data.scores); feed(w); }; w.onerror = () => { feed(w); }; feed(w); }
  }).finally(() => { for (const w of ws) w.terminate(); });
}
// 対抗戦を回す。entries：[{ name, p }]（p が null なら、level の CPU）、games 試合数、spec 試合の決まり、par 並列の数。戻り値：[{ name, avg, wins, n }]
export async function runArena(entries, games, spec, par, onProgress) {
  const jobs = makeJobs(entries, games, spec), tally = entries.map(() => ({ sum: 0, n: 0, wins: 0 })); // 重みごとの、点の合計・出た回数・1位の回数
  let done = 0;
  // 1試合ぶんの点を、その席の重みに足す
  const add = ({ seat }, scores) => {
    let best = 0; scores.forEach((s, i) => { if (s > scores[best]) best = i; });
    scores.forEach((s, i) => { const t = tally[seat[i]]; if (t) { t.sum += s; t.n++; if (i === best) t.wins++; } });
    onProgress?.(++done, games);
  };
  const ws = hire(par);
  if (ws.length) await runParallel(ws, jobs, add);
  // 1試合ごとに画面へ手を返して、固まって見えないようにする
  else for (const j of jobs) { await new Promise((r) => setTimeout(r, 0)); add(j, playGame(j).scores); }
  return entries.map((e, i) => ({ name: e.name, avg: tally[i].n ? tally[i].sum / tally[i].n : 0, wins: tally[i].wins, n: tally[i].n }));
}
