// 重み対抗戦：選んだ重み（と、ふつうのCPU）を同じ盤面で戦わせて、平均得点と 1 位の回数を出す。席は試合ごとにずらして有利不利をならす。
import { playGame } from './selfplay.js';
import { trainer } from './train-state.js';

// entries：[{ name, p }]（p が null なら、level の CPU）。games 試合。戻り値：[{ name, avg, wins, n }]
// 対抗戦を回す：席を試合ごとにずらして（公平にするため）duel の試合を Worker で並列に回し、重みごとの平均得点・1位の回数を集める。Worker が作れなければ1試合ずつ
export async function runArena(entries, games, spec, par, onProgress) {
  // 席の決め方：試合ごとに1つずつずらし、始まりの場所の有利・不利をならす。空いた席（-1）はふつうの CPU
  const k = entries.length, seats = (g) => Array.from({ length: 4 }, (_, i) => (i < k ? (i + g) % k : -1));
  // 試合の種は、どの組み合わせでも同じになるよう固定する
  const jobs = Array.from({ length: games }, (_, g) => {
    const seat = seats(g);
    return { id: g, kind: 'duel', depth: trainer.depth, level: spec.level, cfg: spec.cfg, seed: 1000 + g * 7919, seat, ws: seat.map((e) => (e >= 0 ? entries[e].p : null)) };
  });
  const sum = new Array(k).fill(0), cnt = new Array(k).fill(0), wins = new Array(k).fill(0); // 点の合計・出た回数・1位の回数
  let done = 0;
  // 1試合ぶんの点を、その席の重みに足す
  const add = (job, scores) => {
    let best = 0; scores.forEach((s, i) => { if (s > scores[best]) best = i; });
    scores.forEach((s, i) => { const e = job.seat[i]; if (e >= 0) { sum[e] += s; cnt[e]++; } });
    if (job.seat[best] >= 0) wins[job.seat[best]]++;
    onProgress && onProgress(++done, games);
  };
  let ws = [];
  try {
    // 並列に回す係（Worker）。作れない端末では、下で1試合ずつ回す
    for (let i = 0; i < par; i++) ws.push(new Worker(new URL('./selfplay-worker.js', import.meta.url), { type: 'module' }));
  } catch (e) { for (const w of ws) w.terminate(); ws = []; }
  if (ws.length) {
    // 空いた係に次の試合を渡していき、全員の仕事が無くなったら終わり
    await new Promise((resolve) => {
      let next = 0, fin = 0;
      const feed = (w) => { if (next >= jobs.length) { if (++fin >= ws.length) resolve(); return; } const j = jobs[next++]; w.job = j; w.postMessage(j); };
      for (const w of ws) { w.onmessage = (e) => { add(w.job, e.data.scores); feed(w); }; w.onerror = () => { feed(w); }; feed(w); }
    });
    for (const w of ws) w.terminate();
  } else {
    // 1試合ごとに画面へ手を返して、固まって見えないようにする
    for (const j of jobs) { await new Promise((r) => setTimeout(r, 0)); add(j, playGame(j).scores); }
  }
  return entries.map((e, i) => ({ name: e.name, avg: cnt[i] ? sum[i] / cnt[i] : 0, wins: wins[i], n: cnt[i] }));
}
