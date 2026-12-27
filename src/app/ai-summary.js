// CPU の数と、タイトル・設定の窓に出す CPU 設定の要約
import { $ } from './core.js';
import { opt } from './options.js';
import { effect, signal } from './signal.js';

const aiMin = signal(0); // 学習の窓から開いたとき、選んだ CPU の番号までは必ず出す
// 必ず出す番号を変える（0 で元どおり）
export const setMinCpu = (n) => aiMin.set(n);
// CPU の数（人が遊ぶなら人数−1）。学習の窓から開いた時は、選んだ CPU の番号までは必ず出す
export const cpuCount = () => Math.max(aiMin.get(), opt('control') === 'human' ? opt('players') - 1 : opt('players'));
// いま出る CPU 全員の強さ：同じ段階ならその名前（custom は「カスタム」）、ばらばらなら mixed
export function aiLevel() {
  const used = opt('aiSlots').slice(0, Math.max(1, cpuCount())).map((s) => s.preset);
  return used.every((p) => p === used[0]) ? used[0] : 'mixed';
}
// 設定の窓の「CPUの強さ」の欄を追従させる。「ばらばら」は、その時だけ選択肢に出す
effect(() => {
  const sel = $('ailevel'), v = aiLevel();
  sel.querySelector('option[value=mixed]').hidden = v !== 'mixed';
  sel.value = v;
});
