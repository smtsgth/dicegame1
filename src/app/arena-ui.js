// 学習の窓の「重み対抗戦」：出る重みを選ぶ・戦わせて表にする・観戦する
import { settings } from '../game/settings.js';
import { presetSlot } from './ai-slot.js';
import { runArena } from './arena.js';
import { $, audio, saveSettings } from './core.js';
import { startGame } from './flow.js';
import { btnHtml, esc, fmtN } from './html.js';
import { G } from './state.js';
import { oppSpec } from './opponent.js';
import { trainer } from './train-state.js';
import { arenaEntries } from './weight-slots.js';

const MAX_ENTRIES = 4; // 出られる重みの数（席の数）
// 選んだ出場者：cur 学習中の重み・cpu ふつうのCPU・ほかは保存枠の id
const arenaSel = new Set(['cur', 'cpu']);
let arenaBusy = false; // 対戦を測っている最中か
// 重み対抗戦の窓：出る重み（2〜4つ）の選択ボタンを作る
export function renderArena() {
  const ents = arenaEntries();
  for (const id of [...arenaSel]) if (!ents.some((e) => e.id === id)) arenaSel.delete(id);
  $('arenapick').innerHTML = ents.map((e) => btnHtml(esc(e.name), { on: arenaSel.has(e.id), data: { arena: e.id } })).join('');
  $('arenawatch').disabled = trainer.running || !arenaSel.size;
  $('arenago').disabled = arenaBusy || trainer.running || arenaSel.size < 2 || arenaSel.size > MAX_ENTRIES;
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
// 対抗戦を始める：選んだ重みを同じ盤面で戦わせ、平均得点の表を出す（arena.js）
async function goArena() {
  const ents = picked();
  if (ents.length < 2 || ents.length > MAX_ENTRIES || arenaBusy) return;
  arenaBusy = true; renderArena();
  const n = +$('arenagames').value;
  const res = await runArena(ents, n, oppSpec(), trainer.par, (d, t) => { $('arenares').textContent = `対戦中… ${d} / ${t}`; });
  arenaBusy = false;
  $('arenares').innerHTML = resultHtml(res, n);
  renderArena();
}
// 重みを1つ、選ぶ・外す（選べるのは MAX_ENTRIES 個まで）
function toggleEntry(id) {
  if (arenaSel.has(id)) arenaSel.delete(id); else if (arenaSel.size < MAX_ENTRIES) arenaSel.add(id);
  audio.sfx('ui'); renderArena();
}
// 対抗戦の釦（選ぶ・試合数・始める・観戦）の動きをつなぐ
export function bindArena() {
  $('arenapick').addEventListener('click', (e) => { const b = e.target.closest('[data-arena]'); if (b) toggleEntry(b.dataset.arena); });
  $('arenagames').addEventListener('input', renderArena);
  $('arenago').addEventListener('click', goArena);
  $('arenawatch').addEventListener('click', watchArena);
}
