// 試合の記録の保存・リプレイの画面・共有リンク・ゴースト（同じ盤面でもう一度）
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

const KEY = 'korokoro-replays', GKEY = 'korokoro-ghosts', MAX_REPLAYS = 8, MAX_GHOSTS = 12;
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const read = (k) => { try { const a = JSON.parse(localStorage.getItem(k) || 'null'); return a || null; } catch (e) { return null; } };
const write = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch (e) { return false; } };

// ---- 圧縮（gzip）と、URL に載せられる文字列（base64url）----
async function pipe(bytes, S) {
  const r = new Response(new Blob([bytes]).stream().pipeThrough(new S('gzip')));
  return new Uint8Array(await r.arrayBuffer());
}
async function pack(obj) {
  const u = await pipe(new TextEncoder().encode(JSON.stringify(obj)), CompressionStream);
  let s = ''; for (let i = 0; i < u.length; i += 8192) s += String.fromCharCode.apply(null, u.subarray(i, i + 8192));
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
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
  const { track, ...body } = rec;
  const data = await pack(body); last.data = data;
  const list = read(KEY) || [];
  const top = Math.max(...rec.scores), win = rec.names[rec.scores.indexOf(top)];
  list.unshift({ id: Date.now().toString(36), t: Date.now(), title: `${new Date().toLocaleString('ja-JP', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' })}　${rec.scores.length}人　1位 ${win} ${top.toLocaleString()}`, data });
  while (list.length > MAX_REPLAYS || (list.length > 1 && !write(KEY, list))) list.pop();
  write(KEY, list);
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
function endReplay() {
  if (!rep.play) return;
  rep.play = null; $('overreplay').hidden = $('overrematch').hidden = true;
  if (keep) { for (const k of Object.keys(settings)) delete settings[k]; Object.assign(settings, keep); keep = null; }
  for (const k of [...nets.keys()]) if (k.startsWith('rp')) nets.delete(k);
  saveSettings();
}
rep.onEnd = endReplay;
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
function renderList() {
  const list = read(KEY) || [];
  $('replaylist').innerHTML = list.length ? list.map((r) => `<div class="saveitem"><span class="sn">${esc(r.title)}</span><button type="button" class="sp" data-play="${r.id}">見る</button><button type="button" class="mini" data-link="${r.id}">リンク</button><button type="button" class="mini" data-del="${r.id}">消す</button></div>`).join('') : '<p class="note">まだありません。試合が終わると自動で保存されます（新しい順に 8 つまで）。</p>';
}
const getEntry = (id) => (read(KEY) || []).find((r) => r.id === id);
async function copyLink(data) {
  const url = location.origin + location.pathname + '#r=' + data;
  if (url.length > 12000) { alert('この試合は記録が長いので、リンクにできません（ニューラルのCPUが出る試合など）。'); return; }
  try { await navigator.clipboard.writeText(url); alert('リンクをコピーしました。開くと、同じ試合が再生されます。'); } catch (e) { prompt('このリンクをコピーしてください', url); }
}
$('replaybtn').addEventListener('click', () => { audio.sfx('ui'); renderList(); $('replaypanel').classList.remove('hidden'); });
$('replayclose').addEventListener('click', () => $('replaypanel').classList.add('hidden'));
$('replaylist').addEventListener('click', async (e) => {
  const b = e.target.closest('button'); if (!b) return;
  const id = b.dataset.play || b.dataset.link || b.dataset.del, r = getEntry(id); if (!r) return;
  if (b.dataset.play) { audio.sfx('ui'); playReplay(await unpack(r.data)); }
  else if (b.dataset.link) copyLink(r.data);
  else if (confirm('このリプレイを消します。よろしいですか？')) { write(KEY, (read(KEY) || []).filter((x) => x.id !== id)); renderList(); }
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
