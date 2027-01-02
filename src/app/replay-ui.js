// 試合が終わった時の保存、リプレイの再生、成績の画面と共有リンク
import { settings } from '../game/settings.js';
import { nets } from '../game/nn.js';
import { Net } from '../game/nn-net.js';
import { $, audio, saveSettings } from './core.js';
import { G } from './state.js';
import { act } from './actions.js';
import { humanTrick } from './creature-pose.js';
import { startGame } from './flow.js';
import { fromB64, rep, replayPrepare } from './replay.js';
import { loadValue } from '../game/nn-value.js';
import { cleanSettings } from '../game/sanitize.js';
import { placeOf, ranked, scoreOf } from './records.js';
import { addRecord, getRecord, ghostFor, keepGhost, listRecords, pack, readStats, removeRecord, unpack } from './replay-store.js';
import { fmtTime } from './hud.js';
import { btnHtml, esc, fmtN, miniBtn } from './html.js';
import { RANK_ROWS, REPLAY_LINK_MAX } from '../data/limits.js';

// ---- 終わった試合の保存 ----
let last = null; // 直前の試合：{ rec, data }
rep.onFinish = async (rec) => {
  last = { rec, data: null };
  $('overreplay').hidden = false; $('overrematch').hidden = rec.human < 0;
  // 成績だけの分（得点の跡など）は外し、再生にいる分だけを縮める
  const { track, rows, size, time, ...body } = rec;
  const data = await pack(body); last.data = data;
  addRecord({ id: Date.now().toString(36), t: Date.now(), me: rec.human, size, time, rows, data });
  if (rec.human >= 0 && track.length) keepGhost(rec.seed, rec.scores[rec.human], track);
};

// ---- 再生 ----
let keep = null;
// 音量と画質は試合の中身ではないので、記録した時の値ではなく、今の設定のままにする（再生中に変えた分も、終わった後に残す）
const screenOpts = () => { const { bgmVol, seVol, partVol, quality, shadows } = settings; return { bgmVol, seVol, partVol, quality, shadows }; };
// 再生を終える：再生用に差し替えた設定と重みを元に戻す
function endReplay() {
  if (!rep.play) return;
  rep.play = null; G.replayKeep = null; $('overreplay').hidden = $('overrematch').hidden = true;
  if (keep) { Object.assign(keep, screenOpts()); for (const k of Object.keys(settings)) delete settings[k]; Object.assign(settings, keep); keep = null; }
  for (const k of [...nets.keys()]) if (k.startsWith('rp')) nets.delete(k);
  saveSettings();
}
rep.onEnd = endReplay;
// 記録 p の中身を調べて、再生に使う形にする。リンクは他人が作れるので、形の違うものはここで断る（null）
function readRecord(p) {
  if (!p || p.v !== 1 || !Array.isArray(p.dts) || !Array.isArray(p.acts) || !p.dts.every(Number.isFinite)) return null;
  // 重みは、記録が付ける番号（rp0…）のものだけ。今の重みや保存した重みは置き換えない
  const weights = Object.entries(p.w || {}).filter(([id]) => /^rp\d{1,2}$/.test(id)).map(([id, b]) => [id, new Net(fromB64(b))]);
  const set = cleanSettings(p.settings);
  if (set.aiSlots) set.aiSlots = set.aiSlots.map((s) => ({ ...s, nnv: s.nnv ?? 0 })); // 価値の見積もりがなかった頃の記録は、使わずに再生する
  return { set, weights };
}
// 記録 p を再生する：設定と重みを記録のものに差し替えて、同じ乱数の種で試合を始める（タイトルから、再生中でない時だけ）
async function playReplay(p) {
  await loadValue();
  if (G.state !== 'title' || rep.play) return false;
  let read = null;
  try { read = readRecord(p); } catch (e) { /* 重みが読めない */ }
  if (!read) { alert('リプレイを読み込めませんでした。'); return false; }
  keep = JSON.parse(JSON.stringify(settings));
  G.replayKeep = keep; // 再生の間に保存する時は、元の設定の方を書く（core.js の saveSettings）
  Object.assign(settings, read.set, screenOpts());
  for (const [id, net] of read.weights) nets.set(id, net);
  replayPrepare(p);
  rep.play.act = act; rep.play.trick = humanTrick;
  $('replaypanel').classList.add('hidden');
  try { startGame(); } catch (e) { endReplay(); alert('リプレイを再生できませんでした。'); return false; } // 元の設定に戻す
  return true;
}

// ---- 画面 ----
let tab = 'new'; // 一覧の並べ方：new 新しい順／mine 自分の得点順／watch CPUだけの試合の得点順
// 日時 t →「12/27 14:05」のような短い書き方
const when = (t) => new Date(t).toLocaleString('ja-JP', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' });
// 1件の見出し（得点と順位）と、その下の説明（日時・盤の広さ・長さ・1位）
function itemText(r) {
  if (!r.rows) return { head: r.title, sub: '' }; // 成績を付ける前の版で保存した件
  const top = Math.max(...r.rows.map((x) => x.score)), win = r.rows.find((x) => x.score === top);
  // 自分が出た試合は点と順位、観戦なら1位を見出しにする
  const head = r.me >= 0 ? `${scoreOf(r).toLocaleString()} 点　${placeOf(r)}位／${r.rows.length}人` : `観戦　1位 ${win.name} ${top.toLocaleString()} 点`;
  const extra = r.me >= 0 ? `　最大 ${r.rows[r.me].maxChain} チェイン${placeOf(r) > 1 ? `　1位 ${win.name} ${top.toLocaleString()}` : ''}` : `　${r.rows.length}人`;
  return { head, sub: `${when(r.t)}　${r.size}×${r.size}　${fmtTime(r.time)}${extra}` };
}
// 通算の成績の文
const statsText = (s) => [
  `自分の通算：${s.games} 試合`, `1位 ${s.wins} 回`, `最高 ${s.best.toLocaleString()} 点`,
  `平均 ${fmtN(s.total / s.games)} 点`, `最大 ${s.bestChain} チェイン`,
].join('　');
// 一覧の1件（i 番目）
function itemHtml(r, i) {
  const { head, sub } = itemText(r), no = tab === 'new' ? '' : `${i + 1}. `;
  // 古い成績には再生のデータが残っていない
  const btns = r.data ? btnHtml('見る', { cls: 'sp', data: { play: r.id } }) + miniBtn('リンク', { link: r.id }) : '<span class="si">リプレイなし</span>';
  return `<div class="saveitem"><span class="sn">${no}${esc(head)}<small class="si">${esc(sub)}</small></span>${btns}${miniBtn('消す', { del: r.id })}</div>`;
}
// 通算の成績と、試合の一覧を画面に作る
function renderList() {
  const all = listRecords(), s = readStats();
  $('recsum').textContent = s && s.games ? statsText(s) : '';
  for (const b of $('rectabs').children) b.classList.toggle('on', b.dataset.tab === tab);
  // 「新しい順」以外は、点の高い順に 20 件
  const list = tab === 'new' ? all : ranked(all, tab === 'mine').slice(0, RANK_ROWS);
  $('replaylist').innerHTML = list.map(itemHtml).join('') ||
    '<p class="note">まだありません。試合が終わると自動で保存されます（途中でやめた試合は残りません）。</p>';
}
// 共有リンクを作ってクリップボードに入れる（長すぎる記録・ニューラルが出る試合は断る）
async function copyLink(data) {
  // URL の # より後ろはサーバーへ送られない。記録がそのままリンクに入る
  const url = location.origin + location.pathname + '#r=' + data;
  if (url.length > REPLAY_LINK_MAX) { alert('この試合は記録が長いので、リンクにできません（ニューラルのCPUが出る試合など）。'); return; }
  try { await navigator.clipboard.writeText(url); alert('リンクをコピーしました。開くと、同じ試合が再生されます。'); } catch (e) { prompt('このリンクをコピーしてください', url); }
}
$('replaybtn').addEventListener('click', () => { audio.sfx('ui'); renderList(); $('replaypanel').classList.remove('hidden'); });
$('rectabs').addEventListener('click', (e) => { const b = e.target.closest('[data-tab]'); if (!b) return; audio.sfx('ui'); tab = b.dataset.tab; renderList(); });
$('replayclose').addEventListener('click', () => $('replaypanel').classList.add('hidden'));
$('replaylist').addEventListener('click', async (e) => {
  const b = e.target.closest('button'); if (!b) return;
  // 押した釦：見る・リンク・消す
  const id = b.dataset.play || b.dataset.link || b.dataset.del, r = getRecord(id); if (!r) return;
  if (b.dataset.play) { if (r.data) { audio.sfx('ui'); playReplay(await unpack(r.data)); } }
  else if (b.dataset.link) copyLink(r.data);
  else if (confirm('この成績とリプレイを消します（通算の成績は変わりません）。よろしいですか？')) { removeRecord(id); renderList(); }
});
$('overreplay').addEventListener('click', async () => {
  if (!last || !last.data) return;
  const p = await unpack(last.data); $('over').classList.add('hidden'); G.state = 'title'; playReplay(p);
});
$('overrematch').addEventListener('click', () => {
  if (!last) return;
  // 同じ種で始めると、サイコロの並びも出方も同じになる。前の自分の動きは影で見せる
  rep.rematch = last.rec.seed; rep.ghost = ghostFor(last.rec.seed);
  startGame();
});
// 共有されたリンクで開いたとき
if (location.hash.startsWith('#r=')) {
  // リンクで開かれたとき。読み込みを繰り返しても始まらないよう、URL から外す
  const data = location.hash.slice(3); history.replaceState(null, '', location.pathname + location.search);
  // こちらが作るリンクより長いものは開かない（小さく縮めた巨大な中身で、メモリを使い切らないように）
  if (data.length > REPLAY_LINK_MAX) alert('リプレイを読み込めませんでした。'); else
  setTimeout(async () => {
    try {
      const p = await unpack(data);
      if (confirm('共有されたリプレイを見ますか？')) playReplay(p);
    } catch (e) { alert('リプレイを読み込めませんでした。'); }
  }, 1500);
}
