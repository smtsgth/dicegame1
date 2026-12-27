// お題解きの上の窓：目標・条件・残りの回数・一言・釦の出し方
import { PZ_LEVELS } from '../data/puzzle-levels.js';
import { PUZZLES } from '../data/puzzles.js';
import { PUZZLE_RULES } from '../data/texts.js';
import { pzConds, pzGoalText } from '../game/puzzle-data.js';
import { G } from './state.js';
import { $ } from './core.js';
import { listHtml } from './html.js';
import { pzIsDone, pzNeighbor } from './puzzle-store.js';

const label = (id) => $(id).querySelector('span'); // 釦の文字の所（隣にキーの絵がある）
// 窓の下に出す一言：お手本・達成・失敗・ふだんの説明
function pzMessage() {
  const pz = G.pz;
  if (pz.phase === 'demo') return pz.demoDone ? 'これで達成！自分でもやってみよう' : '';
  if (pz.solved) return `クリア！（${pz.moves}手）${pz.autoNext > 0 ? '　まもなく次の問題へ…' : ''}`;
  if (pz.failed) return `${pz.moves < pz.P.m ? '条件を満たす前に全部消えた' : '回数を使い切った'}……${pz.retryT > 0 ? 'まもなくやり直し（「1手もどす」で続きから）' : '「1手もどす」か「やり直す」で'}`;
  return '';
}
const RULES = listHtml(PUZZLE_RULES); // はじめに出す説明
// 付いている条件と、いまの数
const condHtml = (P) => pzConds(P, G.pz).map((c) => `<li${c.now >= c.need ? ' class="ok"' : ''}>${c.text}（いま ${c.now}${c.unit}）</li>`).join('');
// 残りの回数の表示。お手本の間は、その知らせ
function movesHtml({ phase, moves, P }) {
  if (phase === 'demo') return '👀 お手本（答え）を見せています';
  const left = Math.max(0, P.m - moves);
  return `サイコロを動かせる回数　残り <b class="${left ? '' : 'zero'}">${left}</b> / ${P.m} 回`;
}
// 上の窓の文字を、今の様子に合わせる：お題の名前・目標・条件・残りの回数・一言
function showTexts(pz) {
  const [, name, sub] = PZ_LEVELS.find((l) => l[0] === pz.lv);
  $('pzname').textContent = `${name} ${sub} No.${pz.i + 1}\u00a0/\u00a0${PUZZLES[pz.lv].length}${pzIsDone(pz.lv, pz.i) ? ' ✔' : ''}`;
  $('pzgoal').textContent = pzGoalText(pz.P);
  $('pzcond').innerHTML = condHtml(pz.P);
  $('pzmoves').innerHTML = movesHtml(pz);
  // 知らせることがあればそれを、無ければ回数の数え方の説明を出す
  const msg = pzMessage();
  if (msg || pz.phase === 'demo') $('pzmsg').textContent = msg; else $('pzmsg').innerHTML = RULES;
  $('pzmsg').className = pz.solved ? 'ok' : pz.failed ? 'ng' : '';
}
// 釦の文字・押せるかどうか・光らせるもの（次に押してほしい釦）を、今の様子に合わせる
function showButtons(pz) {
  const demo = pz.phase === 'demo', trying = pz.phase === 'try';
  $('pzundo').hidden = !trying;
  $('pzundo').disabled = !pz.history.length; // 戻せる手が無ければ「1手戻す」は押せない
  label('pzretry').textContent = trying ? 'やり直す' : '自分でやる';
  $('pzretry').classList.toggle('glow', !!((demo && pz.demoDone) || pz.failed));
  label('pzans').textContent = demo ? 'もう一度見る' : '答えを見る';
  // 前後の問題（段階の端では隣の段階へ。最初・最後の問題では押せない／一覧へ）
  const next = pzNeighbor(pz.lv, pz.i, 1);
  label('pznext').textContent = !next ? '一覧へ' : next[0] !== pz.lv ? '次の段階へ ▶' : '次の問題 ▶';
  $('pznext').classList.toggle('glow', !!pz.solved);
  $('pzprev').disabled = !pzNeighbor(pz.lv, pz.i, -1);
}
// お題の窓を今の様子に合わせる（1手ごと・状態が変わるたびに呼ぶ）
export function pzUI() { showTexts(G.pz); showButtons(G.pz); }
