// 学習の窓の「重み対抗戦」：出る重みを選ぶ・戦わせて表にする・観戦する
import { settings } from '../game/settings.js';
import { presetSlot } from './ai-slot.js';
import { $, audio, saveSettings } from './core.js';
import { startGame } from './flow.js';
import { btnHtml, esc, fmtN } from './html.js';
import { G } from './state.js';
import { oppSpec } from './opponent.js';
import { trainer } from './train-state.js';
import { arenaEntries } from './weight-slots.js';
import { playGame } from './selfplay.js';
import { ARENA_SEATS, ARENA_SEED } from '../data/train.js';

// ---- 対戦の進め方：選んだ重み（と、ふつうのCPU）を同じ盤面で戦わせて、平均得点と 1 位の回数を出す。席は試合ごとにずらして有利不利をならす ----
// 試合の一覧を作る。席は試合ごとに1つずつずらし、始まりの場所の有利・不利をならす。空いた席（-1）はふつうの CPU
function makeJobs(entries, games, spec) {
  const k = entries.length;
  return Array.from({ length: games }, (_, g) => {
    const seat = Array.from({ length: ARENA_SEATS }, (__, i) => (i < k ? (i + g) % k : -1));
    return { id: g, kind: 'duel', depth: trainer.depth, budget: trainer.budget, level: spec.level, cfg: spec.cfg, seed: ARENA_SEED.from + g * ARENA_SEED.step, seat, ws: seat.map((e) => (e >= 0 ? entries[e].p : null)) };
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
async function runArena(entries, games, spec, par, onProgress) {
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

// 選んだ出場者：cur 学習中の重み・cpu ふつうのCPU・ほかは保存枠の id
const arenaSel = new Set(['cur', 'cpu']);
let arenaBusy = false; // 対戦を測っている最中か
// 重み対抗戦の窓：出る重み（2〜4つ）の選択ボタンを作る
export function renderArena() {
  const ents = arenaEntries();
  for (const id of [...arenaSel]) if (!ents.some((e) => e.id === id)) arenaSel.delete(id);
  $('arenapick').innerHTML = ents.map((e) => btnHtml(esc(e.name), { on: arenaSel.has(e.id), data: { arena: e.id } })).join('');
  $('arenawatch').disabled = trainer.running || !arenaSel.size;
  $('arenago').disabled = arenaBusy || trainer.running || arenaSel.size < 2 || arenaSel.size > ARENA_SEATS;
  $('arenagamesval').textContent = $('arenagames').value;
}
// 選んだ重み
const picked = () => arenaEntries().filter((e) => arenaSel.has(e.id));
// 選んだ重みを 4 席に順に座らせて、全員 CPU の試合を画面で観戦する（設定は試合を始めたら元に戻す）
function watchArena() {
  if (G.state !== 'title' || trainer.running) return;
  const ents = picked(); if (!ents.length) return;
  // 設定を一時的に書き換えて試合を始め、始まったら元に戻す
  const keep = { control: settings.control, players: settings.players, aiSlots: settings.aiSlots };
  const { level, cfg } = oppSpec();
  settings.control = 'watch'; settings.players = 4;
  settings.aiSlots = Array.from({ length: 4 }, (_, i) => {
    // 4匹に、選んだ重みを順に割り当てる（2つなら交互）
    const e = ents[i % ents.length], o = keep.aiSlots[i] || {};
    // 「ふつうのCPU」の席は、他のCPUの設定どおりに動く
    const base = cfg ? { ...cfg, preset: 'custom', species: o.species ?? -1, color: o.color ?? -1 } : presetSlot(level, o);
    return { ...base, nn: e.id !== 'cpu', nnDepth: trainer.depth, nnw: e.id === 'cur' || e.id === 'cpu' ? '' : e.id };
  });
  $('trainpanel').classList.add('hidden'); G.panelOpen = false;
  startGame();
  Object.assign(settings, keep); saveSettings();
}
// 結果の表：平均得点の高い順に、名前・得点（棒つき）・1位の回数
function resultHtml(res, n) {
  // 平均点の高い順に、棒の長さは一番高い点を基準にする
  const mx = Math.max(1, ...res.map((r) => r.avg));
  const rows = [...res].sort((a, b) => b.avg - a.avg).map((r) =>
    `<tr><td>${esc(r.name)}</td><td><i style="width:${Math.max(2, r.avg / mx * 100)}%"></i><b>${fmtN(r.avg)}</b></td><td>${r.wins}/${n}</td></tr>`);
  return `<table class="arenatab"><tr><th>重み</th><th>平均得点</th><th>1位</th></tr>${rows.join('')}</table>`;
}
// 対抗戦を始める：選んだ重みを同じ盤面で戦わせ、平均得点の表を出す
async function goArena() {
  const ents = picked();
  if (ents.length < 2 || ents.length > ARENA_SEATS || arenaBusy) return;
  arenaBusy = true; renderArena();
  const n = +$('arenagames').value;
  const res = await runArena(ents, n, oppSpec(), trainer.par, (d, t) => { $('arenares').textContent = `対戦中… ${d} / ${t}`; });
  arenaBusy = false;
  $('arenares').innerHTML = resultHtml(res, n);
  renderArena();
}
// 重みを1つ、選ぶ・外す（選べるのは ARENA_SEATS 個まで）
function toggleEntry(id) {
  if (arenaSel.has(id)) arenaSel.delete(id); else if (arenaSel.size < ARENA_SEATS) arenaSel.add(id);
  audio.sfx('ui'); renderArena();
}
// 対抗戦の釦（選ぶ・試合数・始める・観戦）の動きをつなぐ
export function bindArena() {
  $('arenapick').addEventListener('click', (e) => { const b = e.target.closest('[data-arena]'); if (b) toggleEntry(b.dataset.arena); });
  $('arenagames').addEventListener('input', renderArena);
  $('arenago').addEventListener('click', goArena);
  $('arenawatch').addEventListener('click', watchArena);
}
