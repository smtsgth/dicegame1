// 1 試合の始まりの用意（誰が出るか・状態の初期化）。画面に触れないので、Web Worker や Node でも動く
import { AI_LEVEL_NAMES, resolveAuto } from '../ai.js';
import { COUNT_STEP, MAX_PLAYERS } from '../game/constants.js';
import { rand } from '../game/rng.js';
import { settings } from '../game/settings.js';
import { creatures } from '../game/board.js';
import { SPECIES } from '../creatures.js';
import { G } from './state.js';

// CPU の表示名（人が遊ぶ時は「CPU1」「CPU2」…、観戦の時は種族名）
const CPU_NAMES = Array.from({ length: MAX_PLAYERS }, (_, i) => `CPU${i + 1}`);
// 試合に出る生き物の一覧 [{ name, isAI, species, color, ai, aiName }…] を作る。
// 人が遊ぶなら最初が「あなた」。CPU の枠（settings.aiSlots）の順に残りを埋め、種族・色が「おまかせ」ならなるべく被らない乱数で決める
export function makeSetups() {
  // 人の席・CPU の席を、設定から順に作る
  const list = [];
  const used = new Set();
  if (settings.control === 'human') {
    list.push({ name: 'あなた', isAI: false, species: settings.species, color: settings.color });
    used.add(settings.species * 10 + settings.color);
  }
  let k = 0;
  while (list.length < settings.players) {
    const slot = settings.aiSlots[k];
    let sp = slot.species ?? -1, col = slot.color ?? -1;
    if (sp < 0 || col < 0) {
      // おまかせの部分だけランダムに（なるべく他と被らないように）
      let tries = 0, s2, c2;
      do {
        s2 = sp >= 0 ? sp : Math.floor(rand() * SPECIES.length);
        c2 = col >= 0 ? col : Math.floor(rand() * 5);
      } while (used.has(s2 * 10 + c2) && ++tries < 120);
      sp = s2; col = c2;
    }
    used.add(sp * 10 + col);
    // 人が遊ぶときは CPU の名前、観戦では種類の名前
    list.push({ name: settings.control === 'human' ? CPU_NAMES[k] : `${SPECIES[sp].name}`, isAI: true, species: sp, color: col,
      ai: { ...resolveAuto(slot, settings), nn: !!slot.nn, nnw: slot.nn ? slot.nnw || '' : '' }, aiName: slot.nn ? 'ニューラル' : AI_LEVEL_NAMES[slot.preset] });
    k++;
  }
  return list;
}


// 盤面を置いたあとの、試合の状態の初期化（カウントダウンの始まり）
export function initSession() {
  G.human = creatures.find((c) => !c.isAI) || null;
  G.followIdx = 0;
  G.elapsed = 0; G.spawnTimer = 0; G.level = 1; G.fill = 0; G.shake = 0;
  G.state = 'ready'; G.readyT = settings.countdown * COUNT_STEP;
}
