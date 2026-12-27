// お題解きの上の窓：目標・条件・残りの回数・一言・釦の出し方
import { PZ_LEVELS } from '../data/puzzle-levels.js';
import { PUZZLES } from '../data/puzzles.js';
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
const RULES = listHtml(['<b>回数に入る</b>　転がす・押す・サイコロごと跳ぶ', '<b>回数に入らない</b>　歩く・跳ぶ・飛び降りる', '沈んだサイコロは、次にサイコロを動かすと消える']); // はじめに出す説明（箇条書き）
// 付いている条件と、いまの数
const condHtml = (P) => pzConds(P, G.pz).map((c) => `<li${c.now >= c.need ? ' class="ok"' : ''}>${c.text}（いま ${c.now}${c.unit}）</li>`).join('');
// お題の名前・目標・手数・手順の表示を更新する
export function pzUI() {
  // 上の窓の文字と釦を、今の様子に合わせる
  const P = G.pz.P, [, name, sub] = PZ_LEVELS.find((l) => l[0] === G.pz.lv);
  $('pzname').textContent = `${name} ${sub} No.${G.pz.i + 1}\u00a0/\u00a0${PUZZLES[G.pz.lv].length}${pzIsDone(G.pz.lv, G.pz.i) ? ' ✔' : ''}`;
  $('pzgoal').textContent = pzGoalText(P);
  $('pzcond').innerHTML = condHtml(P);
  $('pzmoves').innerHTML = G.pz.phase === 'demo' ? `👀 お手本（答え）を見せています` :
    `サイコロを動かせる回数　残り <b class="${P.m - G.pz.moves <= 0 ? 'zero' : ''}">${Math.max(0, P.m - G.pz.moves)}</b> / ${P.m} 回`;
  const msg = pzMessage();
  // 知らせることがあればそれを、無ければ回数の数え方の説明を出す
  if (msg || G.pz.phase === 'demo') $('pzmsg').textContent = msg; else $('pzmsg').innerHTML = RULES;
  $('pzmsg').className = G.pz.solved ? 'ok' : G.pz.failed ? 'ng' : '';
  $('pzundo').hidden = G.pz.phase !== 'try';
  // 戻せる手が無ければ「1手戻す」は押せない
  $('pzundo').disabled = !G.pz.history.length;
  label('pzretry').textContent = G.pz.phase === 'try' ? 'やり直す' : '自分でやる';
  // 次に押してほしい釦を光らせる
  $('pzretry').classList.toggle('glow', G.pz.phase === 'demo' && G.pz.demoDone || G.pz.failed);
  label('pzans').textContent = G.pz.phase === 'demo' ? 'もう一度見る' : '答えを見る';
  // 前後の問題（段階の端では隣の段階へ。最初・最後の問題では押せない／一覧へ）
  const nx = pzNeighbor(G.pz.lv, G.pz.i, 1), pv = pzNeighbor(G.pz.lv, G.pz.i, -1);
  label('pznext').textContent = !nx ? '一覧へ' : nx[0] !== G.pz.lv ? '次の段階へ ▶' : '次の問題 ▶';
  $('pznext').classList.toggle('glow', G.pz.solved);
  $('pzprev').disabled = !pv;
}
