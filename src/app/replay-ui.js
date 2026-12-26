// 試合の成績とリプレイの保存・画面・共有リンク・ゴースト（同じ盤面でもう一度）
import * as THREE from '../../vendor/three.module.min.js';
import { buildCreature } from '../creatures.js';
import { settings } from '../game/settings.js';
import { Net, nets } from '../game/nn.js';
import { $, audio, saveSettings, scene } from './core.js';
import { G } from './state.js';
import { act } from './actions.js';
import { humanTrick } from './render.js';
import { startGame } from './flow.js';
import { fromB64, rep, replayPrepare } from './replay.js';
import { addStats, placeOf, prune, ranked, scoreOf, shrink } from './records.js';
import { fmtTime } from './hud.js';

// 保存先と上限：KEY 試合の成績とリプレイ／SKEY 通算の成績／GKEY ゴースト（自己ベストの動き）
const KEY = 'korokoro-replays', SKEY = 'korokoro-record-stats', GKEY = 'korokoro-ghosts', MAX_GHOSTS = 12;
// HTML に入れる文字を無害にする
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
// 端末の保存場所（localStorage）から JSON を読む。無い・壊れていれば null
const read = (k) => { try { const a = JSON.parse(localStorage.getItem(k) || 'null'); return a || null; } catch (e) { return null; } };
// JSON を保存する。入りきらなければ false
const write = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch (e) { return false; } };

// ---- 圧縮（gzip）と、URL に載せられる文字列（base64url）----
// gzip の圧縮・展開の共通部分（バイト列 → バイト列）
async function pipe(bytes, S) {
  const r = new Response(new Blob([bytes]).stream().pipeThrough(new S('gzip')));
  return new Uint8Array(await r.arrayBuffer());
}
// 記録を JSON → gzip → URL に載せられる base64url の文字列にする（共有リンク用）
async function pack(obj) {
  const u = await pipe(new TextEncoder().encode(JSON.stringify(obj)), CompressionStream);
  let s = ''; for (let i = 0; i < u.length; i += 8192) s += String.fromCharCode.apply(null, u.subarray(i, i + 8192));
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
// 共有リンクの文字列を記録に戻す
async function unpack(str) {
  const t = atob(str.replace(/-/g, '+').replace(/_/g, '/')), u = new Uint8Array(t.length);
  for (let i = 0; i < t.length; i++) u[i] = t.charCodeAt(i);
  return JSON.parse(new TextDecoder().decode(await pipe(u, DecompressionStream)));
}

// ---- 終わった試合の保存 ----
let last = null; // 直前の試合：{ rec, data }
rep.onFinish = async (rec) => {
  last = { rec, data: null };
  $('overreplay').hidden = false; $('overrematch').hidden = rec.human < 0;
  const { track, rows, size, time, ...body } = rec;
  const data = await pack(body); last.data = data;
  const entry = { id: Date.now().toString(36), t: Date.now(), me: rec.human, size, time, rows, data };
  write(SKEY, addStats(read(SKEY), entry));
  let list = read(KEY) || [];
  list.unshift(entry); list = prune(list);
  while (!write(KEY, list) && shrink(list)); // 入りきらなければ、古いリプレイから外す
  // ゴースト：同じ盤面の中でいちばん得点が高かった自分の動き
  if (rec.human >= 0 && rec.track.length) {
    const g = read(GKEY) || {}, mine = rec.scores[rec.human];
    if (!g[rec.seed] || g[rec.seed].score < mine) {
      g[rec.seed] = { score: mine, t: Date.now(), track: rec.track };
      for (const k of Object.keys(g).sort((a, b) => g[b].t - g[a].t).slice(MAX_GHOSTS)) delete g[k];
      write(GKEY, g);
    }
  }
};

// ---- 再生 ----
let keep = null;
// 再生を終える：再生用に差し替えた設定と重みを元に戻す
function endReplay() {
  if (!rep.play) return;
  rep.play = null; $('overreplay').hidden = $('overrematch').hidden = true;
  if (keep) { for (const k of Object.keys(settings)) delete settings[k]; Object.assign(settings, keep); keep = null; }
  for (const k of [...nets.keys()]) if (k.startsWith('rp')) nets.delete(k);
  saveSettings();
}
rep.onEnd = endReplay;
// 記録 p を再生する：設定と重みを記録のものに差し替えて、同じ乱数の種で試合を始める（タイトルから、再生中でない時だけ）
export async function playReplay(p) {
  if (G.state !== 'title' || rep.play) return false;
  if (!p || p.v !== 1 || !p.dts) return false;
  keep = JSON.parse(JSON.stringify(settings));
  Object.assign(settings, p.settings);
  for (const [id, b] of Object.entries(p.w || {})) nets.set(id, new Net(fromB64(b)));
  replayPrepare(p);
  rep.play.act = act; rep.play.trick = humanTrick;
  $('replaypanel').classList.add('hidden');
  startGame();
  return true;
}

// ---- ゴースト ----
let gmesh = null, gtrack = null, gscore = null;
// ゴースト（自分の過去の動きを半透明で見せる）を消す
function ghostClear() { if (gmesh) { scene.remove(gmesh); gmesh = null; } gtrack = null; if (gscore) gscore.hidden = true; }
rep.onStart = (seed) => {
  ghostClear();
  if (!seed || !rep.ghost) { rep.ghost = null; return; }
  gtrack = rep.ghost.track; rep.ghost = null;
  gmesh = buildCreature(settings.species, settings.color);
  gmesh.traverse((o) => { if (o.material) { o.material = [].concat(o.material).map((m) => { const c = m.clone(); c.transparent = true; c.opacity = 0.38; c.depthWrite = false; return c; }); if (o.material.length === 1) o.material = o.material[0]; } });
  scene.add(gmesh);
  if (!gscore) { gscore = document.createElement('div'); gscore.id = 'ghostscore'; document.body.appendChild(gscore); }
  gscore.hidden = false;
};
// 毎フレーム：ゴーストを、記録した動き（時刻ごとの位置・向き・得点）を補間して動かす
export function ghostTick() {
  if (!gmesh || (G.state !== 'play' && G.state !== 'over')) return;
  const t = G.elapsed, a = gtrack; let i = 0;
  while (i < a.length - 1 && a[i + 1][0] <= t) i++;
  const p = a[i], q = a[Math.min(i + 1, a.length - 1)], k = q[0] > p[0] ? Math.min(1, Math.max(0, (t - p[0]) / (q[0] - p[0]))) : 0;
  gmesh.position.set(p[1] + (q[1] - p[1]) * k, p[2] + (q[2] - p[2]) * k, p[3] + (q[3] - p[3]) * k);
  gmesh.rotation.y = p[4] + (q[4] - p[4]) * k;
  gscore.textContent = `👻 ゴースト ${p[5].toLocaleString()}`;
}

// ---- 画面 ----
let tab = 'new'; // 一覧の並べ方：new 新しい順／mine 自分の得点順／watch CPUだけの試合の得点順
const when = (t) => new Date(t).toLocaleString('ja-JP', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' });
// 1件の見出し（得点と順位）と、その下の説明（日時・盤の広さ・長さ・1位）
function itemText(r) {
  if (!r.rows) return { head: r.title, sub: '' }; // 成績を付ける前の版で保存した件
  const top = Math.max(...r.rows.map((x) => x.score)), win = r.rows.find((x) => x.score === top);
  const head = r.me >= 0 ? `${scoreOf(r).toLocaleString()} 点　${placeOf(r)}位／${r.rows.length}人` : `観戦　1位 ${win.name} ${top.toLocaleString()} 点`;
  const extra = r.me >= 0 ? `　最大 ${r.rows[r.me].maxChain} チェイン${placeOf(r) > 1 ? `　1位 ${win.name} ${top.toLocaleString()}` : ''}` : `　${r.rows.length}人`;
  return { head, sub: `${when(r.t)}　${r.size}×${r.size}　${fmtTime(r.time)}${extra}` };
}
// 通算の成績と、試合の一覧を画面に作る
function renderList() {
  const all = read(KEY) || [], s = read(SKEY);
  $('recsum').textContent = s && s.games ? `自分の通算：${s.games} 試合　1位 ${s.wins} 回　最高 ${s.best.toLocaleString()} 点　平均 ${Math.round(s.total / s.games).toLocaleString()} 点　最大 ${s.bestChain} チェイン` : '';
  for (const b of $('rectabs').children) b.classList.toggle('on', b.dataset.tab === tab);
  const list = tab === 'new' ? all : ranked(all, tab === 'mine').slice(0, 20);
  $('replaylist').innerHTML = list.length ? list.map((r, i) => {
    const { head, sub } = itemText(r);
    const btns = r.data ? `<button type="button" class="sp" data-play="${r.id}">見る</button><button type="button" class="mini" data-link="${r.id}">リンク</button>` : '<span class="si">リプレイなし</span>';
    return `<div class="saveitem"><span class="sn">${tab === 'new' ? '' : `${i + 1}. `}${esc(head)}<small class="si">${esc(sub)}</small></span>${btns}<button type="button" class="mini" data-del="${r.id}">消す</button></div>`;
  }).join('') : '<p class="note">まだありません。試合が終わると自動で保存されます（途中でやめた試合は残りません）。</p>';
}
// id の記録を取り出す
const getEntry = (id) => (read(KEY) || []).find((r) => r.id === id);
// 共有リンクを作ってクリップボードに入れる（長すぎる記録・ニューラルが出る試合は断る）
async function copyLink(data) {
  const url = location.origin + location.pathname + '#r=' + data;
  if (url.length > 12000) { alert('この試合は記録が長いので、リンクにできません（ニューラルのCPUが出る試合など）。'); return; }
  try { await navigator.clipboard.writeText(url); alert('リンクをコピーしました。開くと、同じ試合が再生されます。'); } catch (e) { prompt('このリンクをコピーしてください', url); }
}
$('replaybtn').addEventListener('click', () => { audio.sfx('ui'); renderList(); $('replaypanel').classList.remove('hidden'); });
$('rectabs').addEventListener('click', (e) => { const b = e.target.closest('[data-tab]'); if (!b) return; audio.sfx('ui'); tab = b.dataset.tab; renderList(); });
$('replayclose').addEventListener('click', () => $('replaypanel').classList.add('hidden'));
$('replaylist').addEventListener('click', async (e) => {
  const b = e.target.closest('button'); if (!b) return;
  const id = b.dataset.play || b.dataset.link || b.dataset.del, r = getEntry(id); if (!r) return;
  if (b.dataset.play) { if (r.data) { audio.sfx('ui'); playReplay(await unpack(r.data)); } }
  else if (b.dataset.link) copyLink(r.data);
  else if (confirm('この成績とリプレイを消します（通算の成績は変わりません）。よろしいですか？')) { write(KEY, (read(KEY) || []).filter((x) => x.id !== id)); renderList(); }
});
$('overreplay').addEventListener('click', async () => {
  if (!last || !last.data) return;
  const p = await unpack(last.data); $('over').classList.add('hidden'); G.state = 'title'; playReplay(p);
});
$('overrematch').addEventListener('click', () => {
  if (!last) return;
  const g = (read(GKEY) || {})[last.rec.seed];
  rep.rematch = last.rec.seed; rep.ghost = g || null;
  startGame();
});
// 共有されたリンクで開いたとき
if (location.hash.startsWith('#r=')) {
  const data = location.hash.slice(3); history.replaceState(null, '', location.pathname + location.search);
  setTimeout(async () => { try { const p = await unpack(data); if (confirm('共有されたリプレイを見ますか？')) playReplay(p); } catch (e) { alert('リプレイを読み込めませんでした。'); } }, 1500);
}
