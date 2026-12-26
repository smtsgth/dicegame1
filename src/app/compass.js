// 足元のサイコロの目（上と 4 方向）を表示する羅針盤
import { DIRS, PIP_COLORS } from '../game/constants.js';
import { faceToward } from '../game/orient.js';
import { at, creatures } from '../game/board.js';
import { G } from './state.js';
import { $ } from './core.js';
import { screenToWorldDir } from './input-state.js';

let lastCompass = '';
const cmpMemo = [NaN, NaN, NaN, NaN, NaN, NaN]; // コンパスを前に計算したときの、サイコロの向き・上の目・カメラの向き
const PIP_LAYOUT = { 1: [4], 2: [2, 6], 3: [2, 4, 6], 4: [0, 2, 6, 8], 5: [0, 2, 4, 6, 8], 6: [0, 2, 3, 5, 6, 8] };
// サイコロの目の絵（9マスの点）を作る
function setPips(el, v) {
  el.innerHTML = Array.from({ length: 9 }, (_, i) => `<i${PIP_LAYOUT[v]?.includes(i) ? ` style="background:${PIP_COLORS[v]}"` : ''}></i>`).join('');
  el.classList.toggle('one', v === 1);
}
// 目の表示を、いまの足元のサイコロに合わせる
export function updateCompass() {
  const ids = ['cf-up', 'cf-right', 'cf-down', 'cf-left'];
  const comp = $('compass');
  const fc = G.human || creatures[G.followIdx];
  const here = fc && at(fc.x, fc.z);
  if (here && here.state === 'normal') {
    // 転がっている最中は前の表示をそのまま残す（暗転させない）
    // 目は「サイコロの向き・上の目・カメラの向き（4方向のどれか）」だけで決まるので、どれも前と同じなら何もしない
    const q = here.q, s0 = screenToWorldDir(0);
    if (!here.anim && (lastCompass === 'off' || q.x !== cmpMemo[0] || q.y !== cmpMemo[1] || q.z !== cmpMemo[2] || q.w !== cmpMemo[3] || here.top !== cmpMemo[4] || s0 !== cmpMemo[5])) {
      cmpMemo[0] = q.x; cmpMemo[1] = q.y; cmpMemo[2] = q.z; cmpMemo[3] = q.w; cmpMemo[4] = here.top; cmpMemo[5] = s0;
      comp.classList.remove('off');
      const vals = [here.top];
      for (let i = 0; i < 4; i++) { const [dx, dz] = DIRS[screenToWorldDir(i)]; vals.push(faceToward(here.q, -dx, -dz)); }
      const key = vals.join('');
      if (key !== lastCompass) {
        lastCompass = key;
        setPips($('cf-top'), vals[0]);
        ids.forEach((id, i) => setPips($(id), vals[i + 1]));
      }
    }
  } else if (lastCompass !== 'off') {
    lastCompass = 'off';
    comp.classList.add('off');
  }
}
