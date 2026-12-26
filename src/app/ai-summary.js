// CPU の数と、タイトル・設定の窓に出す CPU 設定の要約
import { settings } from '../game/settings.js';
import { $ } from './core.js';

let aiMin = 0; // 学習の窓から開いたとき、選んだ CPU の番号までは必ず出す
export const setMinCpu = (n) => { aiMin = n; };
// CPU の数（人が遊ぶなら人数−1）。学習の窓から開いた時は、選んだ CPU の番号までは必ず出す
export const cpuCount = () => Math.max(aiMin, settings.control === 'human' ? settings.players - 1 : settings.players);
// CPU 設定の要約（タイトル画面の釦の文字）を更新する
export function syncAiSummary() {
  const n = cpuCount();
  const used = settings.aiSlots.slice(0, Math.max(1, n)).map((s) => s.preset);
  const same = used.every((p) => p === used[0]);
  const sel = $('ailevel');
  sel.querySelector('option[value=mixed]').hidden = same;
  sel.value = same ? (used[0] === 'custom' ? 'custom' : used[0]) : 'mixed';
}
