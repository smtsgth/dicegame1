// ニューラルネットCPUの切り替え釦と学習窓の UI
import { G } from './state.js';
import { $, audio, saveSettings } from './core.js';
import { AI_LEVELS, AI_LEVEL_NAMES } from '../ai.js';
import { presetSlot } from './ai-slot.js';
import { settings } from '../game/settings.js';
import { startGame } from './flow.js';
import { segify } from './seg.js';
import { runArena } from './arena.js';
import { searchCfg } from '../game/nn-search.js';
import { MAX_SAVES, levelName, oppSpec, exportWeights, importWeights, arenaEntries, bestInfo, loadBest, loaded, deleteWeights, listSaves, loadBrain, loadDefault, loadWeights, resetBrain, saveWeights, mimicKind, setGames, setOpp, setPar, startTraining, stopTraining, trainer } from './train.js';
import { saveStr } from '../game/storage.js';
import { esc } from './html.js';

let ui;

// 数を桁区切りの文字に
const fmtN = (v) => Math.round(v).toLocaleString();
// 学習の成績のグラフ：自己対戦の平均得点（橙）と、通常CPUとの対戦の得点（他CPU対戦中は直近60試合の移動平均）を描く
function drawChart() {
  const cv = $('trainchart'), g = cv.getContext('2d'), W = cv.width, H = cv.height;
  g.clearRect(0, 0, W, H);
  g.fillStyle = '#f4f7fc'; g.fillRect(0, 0, W, H);
  const line = (vals, col) => {
    if (vals.length < 2) return;
    const mx = Math.max(...vals, 1), n = vals.length;
    g.strokeStyle = col; g.lineWidth = 2; g.beginPath();
    vals.forEach((v, i) => { const x = 8 + (W - 16) * i / (n - 1), y = H - 8 - (H - 16) * v / mx; i ? g.lineTo(x, y) : g.moveTo(x, y); });
    g.stroke();
  };
  const sm = (a, k = 8) => a.map((_, i) => { const s = a.slice(Math.max(0, i - k + 1), i + 1); return s.reduce((x, y) => x + y, 0) / s.length; });
  line(sm(trainer.hist), '#ff8a00');                       // 自己対戦の平均得点
  line(trainer.opp.mode === 'cpu' && trainer.live.length > 1 ? sm(trainer.live, 4) : trainer.evals.map((e) => e.nn), '#2a7de1');         // ふつうのCPUと対戦した時のニューラルネットCPUの得点
}
// CPU設定：ニューラルのCPUが使う重みを選ぶ釦（「学習中の重み」か、保存した重みのどれか）・先読みの手数・通常のCPUの考え方との併用
// 併用は、先読みで良い手が見つからない時の動き方なので、先読みが「なし」の時は出さない
export function nnWeightsHtml(slot) {
  if (!slot.nn) return '';
  const list = listSaves(), cur = list.some((s) => s.id === slot.nnw) ? slot.nnw : '', depth = slot.nnDepth ?? 2;
  const b = (id, label) => `<button type="button" class="sp${id === cur ? ' on' : ''}" data-nnw="${esc(id)}">${esc(label)}</button>`;
  return `<div class="nnw"><div class="aichead">使う重み</div><div class="nnwlist">${b('', '学習中の重み')}${list.map((s) => b(s.id, s.name)).join('')}</div>
    <div class="aichead">先読み（数手先まで動かして、サイコロが消える動きを探す。多いほど強いが、考えるのに時間がかかる）</div>
    <div class="nnwlist">${[0, 1, 2, 3, 4, 5, 6, 8, 10].map((d) => `<button type="button" class="sp${d === depth ? ' on' : ''}" data-nnd="${d}">${d ? d + '手' : 'なし'}</button>`).join('')}</div>${depth ? `
    <div class="aichead">通常のCPUの考え方を併用（先読みで良い手が見つからない時に、このCPUの強さ・性格の設定で考える。強くなるが、重みの違いは出にくくなる）</div>
    <div class="nnwlist">${['オフ', 'オン'].map((label, v) => `<button type="button" class="sp${!!v === !!slot.nnMix ? ' on' : ''}" data-nnm="${v}" aria-pressed="${!!v === !!slot.nnMix}">${label}</button>`).join('')}</div>` : ''}</div>`;
}
// ---- 重み対抗戦 ----
const arenaSel = new Set(['cur', 'cpu']);
let arenaBusy = false;
// 重み対抗戦の窓：出る重み（2〜4つ）の選択ボタンを作る
function renderArena() {
  const ents = arenaEntries();
  for (const id of [...arenaSel]) if (!ents.some((e) => e.id === id)) arenaSel.delete(id);
  $('arenapick').innerHTML = ents.map((e) => `<button type="button" class="${arenaSel.has(e.id) ? 'on' : ''}" data-arena="${esc(e.id)}">${esc(e.name)}</button>`).join('');
  $('arenawatch').disabled = trainer.running || !arenaSel.size;
  $('arenago').disabled = arenaBusy || trainer.running || arenaSel.size < 2 || arenaSel.size > 4;
  $('arenagamesval').textContent = $('arenagames').value;
}
// 選んだ重みを 4 席に順に座らせて、全員 CPU の試合を画面で観戦する（設定は試合を始めたら元に戻す）
function watchArena() {
  if (G.state !== 'title' || trainer.running) return;
  const ents = arenaEntries().filter((e) => arenaSel.has(e.id)); if (!ents.length) return;
  const keep = { control: settings.control, players: settings.players, aiSlots: settings.aiSlots };
  const { level, cfg } = oppSpec();
  settings.control = 'watch'; settings.players = 4;
  settings.aiSlots = Array.from({ length: 4 }, (_, i) => {
    const e = ents[i % ents.length], o = keep.aiSlots[i] || {};
    return { ...(cfg ? { ...cfg, preset: 'custom', species: o.species ?? -1, color: o.color ?? -1 } : presetSlot(level, o)), nn: e.id !== 'cpu', nnDepth: trainer.depth, nnw: e.id === 'cur' || e.id === 'cpu' ? '' : e.id };
  });
  $('trainpanel').classList.add('hidden'); G.panelOpen = false;
  startGame();
  Object.assign(settings, keep); saveSettings();
}
// 対抗戦を始める：選んだ重みを同じ盤面で戦わせ、平均得点の表を出す（arena.js）
async function goArena() {
  const ents = arenaEntries().filter((e) => arenaSel.has(e.id));
  if (ents.length < 2 || ents.length > 4 || arenaBusy) return;
  arenaBusy = true; renderArena();
  const n = +$('arenagames').value;
  const res = await runArena(ents, n, oppSpec(), trainer.par, (d, t) => { $('arenares').textContent = `対戦中… ${d} / ${t}`; });
  arenaBusy = false;
  const mx = Math.max(1, ...res.map((r) => r.avg));
  $('arenares').innerHTML = `<table class="arenatab"><tr><th>重み</th><th>平均得点</th><th>1位</th></tr>${[...res].sort((a, b) => b.avg - a.avg).map((r) => `<tr><td>${esc(r.name)}</td><td><i style="width:${Math.max(2, r.avg / mx * 100)}%"></i><b>${fmtN(r.avg)}</b></td><td>${r.wins}/${n}</td></tr>`).join('')}</table>`;
  renderArena();
}
let saveSel = '';   // 保存先の枠（空なら新しい枠）
// 保存した重みの一覧と、保存枠の数の表示を作る
function renderSaves() {
  const list = listSaves();
  if (saveSel && !list.some((s) => s.id === saveSel)) saveSel = '';
  $('saveslots').innerHTML = [['', '＋新しい枠'], ...list.map((s) => [s.id, s.name])].map(([id, n]) => `<button type="button" class="${id === saveSel ? 'on' : ''}" data-slot="${esc(id)}">${esc(n)}</button>`).join('');
  $('wexport').textContent = saveSel ? '選んだ枠を書き出す' : 'いまの重みを書き出す';
  $('wimport').textContent = saveSel ? 'ファイルをこの枠へ' : 'ファイルを新しい枠へ';
  $('wimportcur').disabled = trainer.running;
  $('saveweights').textContent = saveSel ? 'この枠に上書き保存' : 'いまの重みを保存';
  $('savecount').textContent = `${list.length} / ${MAX_SAVES}`;
  $('savelist').innerHTML = list.length ? list.map((s) => `<div class="saveitem"><button type="button" class="sp${s.id === loaded.id ? ' on' : ''}" data-load="${esc(s.id)}" ${trainer.running ? 'disabled' : ''}>${esc(s.name)}</button><span class="sn"></span><span class="si">${s.games.toLocaleString()}試合</span><button type="button" class="mini" data-export="${esc(s.id)}">書出</button><button type="button" class="mini" data-del="${esc(s.id)}">消す</button></div>`).join('') : '<p class="note">まだありません。</p>';
}
const MIMIC_NAMES = { imitate: 'まね（ふつうのCPU）', dagger: 'まね（自分の局面を直してもらう）', distill: 'まね（先読みの動き）' };
const average = (list, k) => list.reduce((a, b) => a + b[k], 0) / list.length;
// 学習の様子の文：状態・段階と回数・ベスト・強さの測定か、学習中の対戦の成績。live：他のCPUとの対戦で学習していて、記録がある
function statHtml(live) {
  const { phase, opp, recent, status, running } = trainer, evals = trainer.evals.slice(-3), best = bestInfo();
  const stage = phase === 'imitate' ? MIMIC_NAMES[mimicKind()] : opp.mode === 'cpu' ? `他のCPU「${levelName()}」と対戦` : '自己対戦';
  const rows = [status || (running ? '' : '待機中'), `段階：<b>${stage}</b>　試合数：<b>${fmtN(trainer.games)}</b>　更新：<b>${fmtN(trainer.updates)}</b>`];
  if (best) rows.push(`ベスト：<b>${fmtN(best.score)}</b>点（更新 ${fmtN(best.updates)} 回目）`);
  if (live) rows.push(`学習中の対戦（直近${recent.length}試合）：ニューラル <b>${fmtN(average(recent, 'nn'))}</b> ／ 相手 <b>${fmtN(average(recent, 'opp'))}</b>　勝率 <b>${Math.round(100 * recent.filter((x) => x.win).length / recent.length)}%</b>`);
  else if (evals.length) rows.push(`「${levelName()}」のCPUと対戦した平均得点：ニューラル <b>${fmtN(average(evals, 'nn'))}</b> ／ 相手 <b>${fmtN(average(evals, 'cpu'))}</b>`);
  return rows.map((r) => `<div>${r}</div>`).join('');
}
// 学習の設定のつまみ・選択を、いまの値に合わせる（学習中は変えられない）
function syncOptions() {
  const { running, opp } = trainer;
  for (const [id, v] of [['trainpar', trainer.par], ['traingames', trainer.gpu]]) { $(id).value = v; $(id + 'val').textContent = v; }
  for (const [id, v] of [['trainmode', opp.mode], ['trainlevel', opp.level], ['trainslot', String(opp.slot)]]) { $(id).value = v; $(id).nextElementSibling.classList.toggle('locked', running); }
  $('trainslotrow').hidden = opp.level !== 'custom';
  for (const id of ['trainpar', 'traingames', 'trainmode', 'trainlevel', 'trainslot', 'trainaibtn', 'trainreset', 'traindefault', 'trainclose']) $(id).disabled = running;
}
// 学習の窓の表示を全部更新する：段階・試合数・更新数・強さの測定・グラフ・他CPUとの対戦状況
function renderTrain() {
  const vsCpu = trainer.phase !== 'imitate' && trainer.opp.mode === 'cpu', live = vsCpu && trainer.recent.length > 0, best = bestInfo(); // 対戦学習中は、毎回の更新で表示を新しくする
  renderSaves(); renderArena();
  $('trainstat').innerHTML = statHtml(live);
  $('trainlegend').innerHTML = `<span style="color:#ff8a00">━</span> ${vsCpu ? '学習中の対戦の得点' : '自己対戦の平均得点'}　<span style="color:#2a7de1">━</span> ${live ? '直近60試合のニューラルの平均得点' : '他のCPUと対戦した時のニューラルの得点'}`;
  syncOptions();
  $('trainbest').disabled = trainer.running || !best; $('trainbest').title = best ? `直近3回の平均 ${fmtN(best.score)}点（更新 ${fmtN(best.updates)} 回目）` : '強さを 3 回測ると記録されます';
  $('trainstart').textContent = trainer.running ? '止める' : '学習を始める';
  drawChart();
}

// 重みの保存の結果 r を知らせる：うまくいけば音、だめなら理由。tip：いっぱいの時の勧め。うまくいったら true
function saved(r, tip) {
  if (r === 'full') alert(`保存できるのは ${MAX_SAVES} 個までです。いらないものを消すか、${tip}上書きしてください。`);
  else if (r === 'fail') alert('保存できませんでした（この端末の保存場所がいっぱいです）。');
  else { audio.sfx('ui'); return true; }
  return false;
}
// 保存枠・ファイルの書き出し/読み込み・対戦相手と並列数・対抗戦・学習の開始/停止、それぞれのボタンをつなぐ
function bindFiles() {
  const download = ({ name, bytes }) => {
    const a = document.createElement('a'), url = URL.createObjectURL(new Blob([bytes], { type: 'application/octet-stream' }));
    a.href = url; a.download = `${name.replace(/[\\/:*?"<>|]/g, '_')}.safetensors`; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 1000);
  };
  let fileTarget = '';
  $('wexport').addEventListener('click', () => { const f = exportWeights(saveSel); if (f) { audio.sfx('ui'); download(f); } else alert('書き出す重みがありません。'); });
  $('savelist').addEventListener('click', (e) => { const x = e.target.closest('[data-export]'), f = x && exportWeights(x.dataset.export); if (f) { audio.sfx('ui'); download(f); } });
  $('wimport').addEventListener('click', () => { fileTarget = saveSel; $('wfile').click(); });
  $('wimportcur').addEventListener('click', () => { fileTarget = 'cur'; $('wfile').click(); });
  $('wfile').addEventListener('change', async (e) => {
    const file = e.target.files[0]; e.target.value = ''; if (!file) return;
    try {
      saved(importWeights(new Uint8Array(await file.arrayBuffer()), file.name, fileTarget), '枠を選んで');
    } catch (err) { alert('読み込めませんでした：' + err.message); }
    renderTrain();
  });
}
// 保存・呼び出し・削除・書き出し・読み込みの釦の動きをつなぐ
function bindSaves() {
  $('saveslots').addEventListener('click', (e) => {
    const b = e.target.closest('[data-slot]'); if (!b) return;
    saveSel = b.dataset.slot; const s = listSaves().find((x) => x.id === saveSel);
    $('savename').value = s ? s.name : ''; audio.sfx('ui'); renderSaves();
  });
  $('saveweights').addEventListener('click', () => {
    const name = $('savename').value || (saveSel ? listSaves().find((s) => s.id === saveSel).name : '');
    if (saved(saveWeights(name, saveSel), '同じ名前で')) $('savename').value = '';
    renderTrain();
  });
  $('savelist').addEventListener('click', (e) => {
    const l = e.target.closest('[data-load]'), d = e.target.closest('[data-del]');
    if (l && !trainer.running) { audio.sfx('ui'); loadWeights(l.dataset.load); renderTrain(); }
    else if (d && confirm('この重みを消します。よろしいですか？')) { deleteWeights(d.dataset.del); renderTrain(); }
  });
}
// 学習のしかた・対戦相手・並列数・1回の更新の試合数・先読みの設定の選択肢を作り、動きをつなぐ
function bindOptions() {
  $('trainlevel').innerHTML = Object.keys(AI_LEVELS).map((k) => `<option value="${k}">${AI_LEVEL_NAMES[k]}</option>`).join('') + '<option value="custom">カスタム</option>';
  $('trainslot').innerHTML = [0, 1, 2, 3].map((i) => `<option value="${i}">CPU${i + 1}</option>`).join('');
  $('traindepth').value = trainer.depth; $('trainbudget').value = trainer.budget; searchCfg.budget = trainer.budget;
  for (const id of ['trainslot', 'trainmode', 'trainlevel', 'traindepth', 'trainbudget']) segify($(id));
  $('trainmode').addEventListener('change', (e) => setOpp({ mode: e.target.value }));
  $('trainlevel').addEventListener('change', (e) => setOpp({ level: e.target.value }));
  $('trainslot').addEventListener('change', (e) => setOpp({ slot: +e.target.value }));
  $('trainpar').addEventListener('input', (e) => setPar(+e.target.value));
  $('traingames').addEventListener('input', (e) => setGames(+e.target.value));
  $('trainbudget').addEventListener('change', (e) => { trainer.budget = Number(e.target.value); searchCfg.budget = trainer.budget; saveStr('korokoro-nn-budget', trainer.budget); });
  $('traindepth').addEventListener('change', (e) => { trainer.depth = Number(e.target.value); saveStr('korokoro-nn-depth', trainer.depth); });
}
// CPU 設定の窓の、ニューラルの切り替え・使う重み・先読みの手数・併用の釦の動きをつなぐ
function bindSlot() {
  $('ainn').addEventListener('click', (e) => {
    const b = e.target.closest('[data-nn], [data-nnw], [data-nnd], [data-nnm]'); if (!b) return;
    const slot = ui.slot(), { nn, nnw, nnd, nnm } = b.dataset;
    if (nn !== undefined) slot.nn = !slot.nn;
    else if (nnd !== undefined) slot.nnDepth = Number(nnd);
    else if (nnm !== undefined) slot.nnMix = nnm === '1';
    else slot.nnw = nnw;
    audio.sfx('ui'); if (nn !== undefined) loadBrain(); ui.render();
  });
}
// 対抗戦の釦（選ぶ・試合数・始める・観戦）の動きをつなぐ
function bindArena() {
  $('arenapick').addEventListener('click', (e) => { const b = e.target.closest('[data-arena]'); if (!b) return; const id = b.dataset.arena; if (arenaSel.has(id)) arenaSel.delete(id); else if (arenaSel.size < 4) arenaSel.add(id); audio.sfx('ui'); renderArena(); });
  $('arenagames').addEventListener('input', renderArena);
  $('arenago').addEventListener('click', goArena);
  $('arenawatch').addEventListener('click', watchArena);
}
// 窓を開く・閉じる、学習の開始/停止、重みを戻す釦の動きをつなぐ
function bindTraining() {
  $('trainbtn').addEventListener('click', () => {
    audio.init(); audio.sfx('ui'); renderTrain(); $('trainpanel').classList.remove('hidden');
    G.panelOpen = true; // 窓が開いている間は後ろの描画を止める
    loadBrain().then(renderTrain);
  });
  $('trainclose').addEventListener('click', () => { $('trainpanel').classList.add('hidden'); G.panelOpen = false; });
  $('trainstart').addEventListener('click', async () => {
    if (trainer.running) { stopTraining(); renderTrain(); return; }
    if (G.state !== 'title') return;
    audio.sfx('ui'); await startTraining(); renderTrain();
  });
  $('trainreset').addEventListener('click', () => { if (confirm('学習した内容を消して、最初からやり直します。よろしいですか？')) { resetBrain(); renderTrain(); } });
  $('trainbest').addEventListener('click', () => { if (loadBest()) renderTrain(); });
  $('traindefault').addEventListener('click', async () => { await loadDefault(); renderTrain(); });
}
// 学習の窓を初期化する。deps で、AI 設定を開く・タイトルへ戻るなど、ほかの画面とのつなぎを受け取る
export function initTrainUi(deps) {
  ui = deps;
  bindSlot(); bindOptions(); bindFiles(); bindSaves(); bindArena(); bindTraining();
  trainer.onChange = renderTrain;
}
