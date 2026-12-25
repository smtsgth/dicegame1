// ニューラルネットCPUの切り替え釦と学習窓の UI
import { G } from './state.js';
import { $, audio, saveSettings } from './core.js';
import { AI_LEVELS, AI_LEVEL_NAMES, AUTO_DEFAULT, OFF_DEFAULT } from '../ai.js';
import { settings } from '../game/settings.js';
import { startGame } from './flow.js';
import { segify } from './seg.js';
import { runArena } from './arena.js';
import { searchCfg } from '../game/nn-search.js';
import { MAX_SAVES, levelName, oppSpec, exportWeights, importWeights, arenaEntries, bestInfo, loadBest, loaded, deleteWeights, listSaves, loadBrain, loadDefault, loadWeights, resetBrain, saveWeights, mimicKind, setGames, setOpp, setPar, startTraining, stopTraining, trainer } from './train.js';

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
// HTML に入れる文字を無害にする
const esc = (t) => String(t).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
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
    return { ...(cfg ? { ...cfg, preset: 'custom' } : { preset: level, ...AI_LEVELS[level], auto: [...AUTO_DEFAULT], off: [...OFF_DEFAULT] }), species: o.species ?? -1, color: o.color ?? -1, nn: e.id !== 'cpu', nnDepth: trainer.depth, nnw: e.id === 'cur' || e.id === 'cpu' ? '' : e.id };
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
// 学習の窓の表示を全部更新する：段階・試合数・更新数・強さの測定・グラフ・他CPUとの対戦状況
function renderTrain() {
  const live = trainer.phase !== 'imitate' && trainer.opp.mode === 'cpu' && trainer.recent.length > 0; // 対戦学習中は、毎回の更新で表示を新しくする
  renderSaves(); renderArena();
  const ev = trainer.evals.slice(-3), last = ev.length ? ev.reduce((a, b) => a + b.nn, 0) / ev.length : null, cpu = ev.length ? ev.reduce((a, b) => a + b.cpu, 0) / ev.length : null;
  $('trainstat').innerHTML = `<div>${trainer.status || (trainer.running ? '' : '待機中')}</div>` +
    `<div>段階：<b>${trainer.phase === 'imitate' ? ({ imitate: 'まね（ふつうのCPU）', dagger: 'まね（自分の局面を直してもらう）', distill: 'まね（先読みの動き）' })[mimicKind()] : trainer.opp.mode === 'cpu' ? `他のCPU「${levelName()}」と対戦` : '自己対戦'}</b>　試合数：<b>${fmtN(trainer.games)}</b>　更新：<b>${fmtN(trainer.updates)}</b></div>` +
    (bestInfo() ? `<div>ベスト：<b>${fmtN(bestInfo().score)}</b>点（更新 ${fmtN(bestInfo().updates)} 回目）</div>` : '') +
    (last == null || live ? '' : `<div>「${levelName()}」のCPUと対戦した平均得点：ニューラル <b>${fmtN(last)}</b> ／ 相手 <b>${fmtN(cpu)}</b></div>`);
  const rc = trainer.recent, rn = rc.length, avg = (k) => rc.reduce((a, b) => a + b[k], 0) / rn;
  if (live) $('trainstat').innerHTML += `<div>学習中の対戦（直近${rn}試合）：ニューラル <b>${fmtN(avg('nn'))}</b> ／ 相手 <b>${fmtN(avg('opp'))}</b>　勝率 <b>${Math.round(100 * rc.filter((x) => x.win).length / rn)}%</b></div>`;
  $('trainlegend').innerHTML = `<span style="color:#ff8a00">━</span> ${trainer.opp.mode === 'cpu' && trainer.phase !== 'imitate' ? '学習中の対戦の得点' : '自己対戦の平均得点'}　<span style="color:#2a7de1">━</span> ${live ? '直近60試合のニューラルの平均得点' : '他のCPUと対戦した時のニューラルの得点'}`;
  $('trainpar').value = trainer.par; $('trainparval').textContent = trainer.par; $('traingames').value = trainer.gpu; $('traingamesval').textContent = trainer.gpu;
  $('trainpar').disabled = $('traingames').disabled = trainer.running;
  $('trainmode').value = trainer.opp.mode; $('trainlevel').value = trainer.opp.level; $('trainslot').value = String(trainer.opp.slot); $('trainslotrow').hidden = trainer.opp.level !== 'custom';
  $('trainaibtn').disabled = trainer.running;
  for (const id of ['trainmode', 'trainlevel', 'trainslot']) { $(id).disabled = trainer.running; $(id).nextElementSibling.classList.toggle('locked', trainer.running); }
  const bi = bestInfo(); $('trainbest').disabled = trainer.running || !bi; $('trainbest').title = bi ? `直近3回の平均 ${fmtN(bi.score)}点（更新 ${fmtN(bi.updates)} 回目）` : '強さを 3 回測ると記録されます';
  $('trainstart').textContent = trainer.running ? '止める' : '学習を始める';
  for (const id of ['trainreset', 'traindefault', 'trainclose']) $(id).disabled = trainer.running;
  drawChart();
}

// 保存枠・ファイルの書き出し/読み込み・対戦相手と並列数・対抗戦・学習の開始/停止、それぞれのボタンをつなぐ
function bindFiles() {
  const download = ({ name, bytes }) => {
    const a = document.createElement('a'), url = URL.createObjectURL(new Blob([bytes], { type: 'application/octet-stream' }));
    a.href = url; a.download = `${name.replace(/[\\/:*?"<>|]/g, '_')}.safetensors`; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 1000);
  };
  let fileTarget = '';
  $('wexport').addEventListener('click', () => { const f = exportWeights(saveSel); if (f) { audio.sfx('ui'); download(f); } else alert('書き出す重みがありません。'); });
  $('savelist').addEventListener('click', (e) => { const x = e.target.closest('[data-export]'); if (x) { const f = exportWeights(x.dataset.export); if (f) { audio.sfx('ui'); download(f); } } });
  $('wimport').addEventListener('click', () => { fileTarget = saveSel; $('wfile').click(); });
  $('wimportcur').addEventListener('click', () => { fileTarget = 'cur'; $('wfile').click(); });
  $('wfile').addEventListener('change', async (e) => {
    const file = e.target.files[0]; e.target.value = ''; if (!file) return;
    try {
      const r = importWeights(new Uint8Array(await file.arrayBuffer()), file.name, fileTarget);
      if (r === 'full') alert(`保存できるのは ${MAX_SAVES} 個までです。いらないものを消すか、枠を選んで上書きしてください。`);
      else if (r === 'fail') alert('保存できませんでした（この端末の保存場所がいっぱいです）。');
      else audio.sfx('ui');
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
    const r = saveWeights($('savename').value || (saveSel ? listSaves().find((s) => s.id === saveSel).name : ''), saveSel);
    if (r === 'full') alert(`保存できるのは ${MAX_SAVES} 個までです。いらないものを消すか、同じ名前で上書きしてください。`);
    else if (r === 'fail') alert('保存できませんでした（この端末の保存場所がいっぱいです）。');
    else { $('savename').value = ''; audio.sfx('ui'); }
    renderTrain();
  });
  $('savelist').addEventListener('click', (e) => {
    const l = e.target.closest('[data-load]'), d = e.target.closest('[data-del]');
    if (l && !trainer.running) { audio.sfx('ui'); loadWeights(l.dataset.load); renderTrain(); }
    else if (d && confirm('この重みを消します。よろしいですか？')) { deleteWeights(d.dataset.del); renderTrain(); }
  });
}
// 学習のしかた・対戦相手・並列数・1回の更新の試合数・先読みの設定の動きをつなぐ
function bindOptions() {
  $('trainmode').addEventListener('change', (e) => setOpp({ mode: e.target.value }));
  $('trainlevel').addEventListener('change', (e) => setOpp({ level: e.target.value }));
  $('trainslot').addEventListener('change', (e) => setOpp({ slot: +e.target.value }));
  $('trainpar').addEventListener('input', (e) => setPar(+e.target.value));
  $('traingames').addEventListener('input', (e) => setGames(+e.target.value));
}
// 対抗戦の釦（選ぶ・試合数・始める・観戦）の動きをつなぐ
function bindArena() {
  $('arenapick').addEventListener('click', (e) => { const b = e.target.closest('[data-arena]'); if (!b) return; const id = b.dataset.arena; if (arenaSel.has(id)) arenaSel.delete(id); else if (arenaSel.size < 4) arenaSel.add(id); audio.sfx('ui'); renderArena(); });
  $('arenagames').addEventListener('input', renderArena);
  $('arenago').addEventListener('click', goArena);
  $('arenawatch').addEventListener('click', watchArena);
}
// 学習の窓を初期化する。deps で、AI 設定を開く・タイトルへ戻るなど、ほかの画面とのつなぎを受け取る
export function initTrainUi(deps) {
  ui = deps;
  $('ainn').addEventListener('click', (e) => {
    if (e.target.closest('[data-nn]')) {
      const slot = ui.slot(); slot.nn = !slot.nn;
      audio.sfx('ui'); loadBrain(); ui.render(); return;
    }
  });
  $('trainbtn').addEventListener('click', () => { audio.init(); audio.sfx('ui'); renderTrain(); $('trainpanel').classList.remove('hidden'); G.panelOpen = true; // 窓が開いている間は後ろの描画を止める
    loadBrain().then(renderTrain); });
  $('trainlevel').innerHTML = Object.keys(AI_LEVELS).map((k) => `<option value="${k}">${AI_LEVEL_NAMES[k]}</option>`).join('') + '<option value="custom">カスタム</option>';
  $('trainslot').innerHTML = [0, 1, 2, 3].map((i) => `<option value="${i}">CPU${i + 1}</option>`).join('');
  segify($('trainslot'));
  segify($('trainmode')); segify($('trainlevel'));
  $('traindepth').value = trainer.depth; segify($('traindepth'));
  $('trainbudget').value = trainer.budget; segify($('trainbudget')); searchCfg.budget = trainer.budget;
  $('trainbudget').addEventListener('change', (e) => { trainer.budget = Number(e.target.value); searchCfg.budget = trainer.budget; try { localStorage.setItem('korokoro-nn-budget', trainer.budget); } catch (er) { /* なし */ } });
  $('traindepth').addEventListener('change', (e) => { trainer.depth = Number(e.target.value); try { localStorage.setItem('korokoro-nn-depth', trainer.depth); } catch (er) { /* なし */ } });
  $('ainn').addEventListener('click', (e) => {
    const b = e.target.closest('[data-nnw], [data-nnd], [data-nnm]'); if (!b) return;
    const slot = ui.slot(), { nnw, nnd, nnm } = b.dataset;
    if (nnd !== undefined) slot.nnDepth = Number(nnd); else if (nnm !== undefined) slot.nnMix = nnm === '1'; else slot.nnw = nnw;
    audio.sfx('ui'); ui.render();
  });
  trainer.onChange = renderTrain;
  bindFiles(); bindSaves(); bindOptions(); bindArena();
  $('trainstart').addEventListener('click', async () => {
    if (trainer.running) { stopTraining(); renderTrain(); return; }
    if (G.state !== 'title') return;
    audio.sfx('ui'); await startTraining(); renderTrain();
  });
  $('trainreset').addEventListener('click', () => { if (confirm('学習した内容を消して、最初からやり直します。よろしいですか？')) { resetBrain(); renderTrain(); } });
  $('trainbest').addEventListener('click', () => { if (loadBest()) renderTrain(); });
  $('traindefault').addEventListener('click', async () => { await loadDefault(); renderTrain(); });
  $('trainclose').addEventListener('click', () => { $('trainpanel').classList.add('hidden'); G.panelOpen = false; });
}
