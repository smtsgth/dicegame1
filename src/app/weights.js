// ニューラル CPU の重みの置き場：いまの重み・名前を付けた保存枠（16 個）・ベスト・ファイルとの読み書き・対戦相手の選び方。
// 学習の状態 trainer もここ（学習の流れそのものは train.js）
import { AI_LEVELS, AI_LEVEL_NAMES } from '../ai.js';
import { settings } from '../game/settings.js';
import { Net, brain, nets, setBrain } from '../game/nn.js';
import { fromSafetensors, netFromB64, netToB64, toSafetensors } from '../game/weights-io.js';

// 保存する記録の重み：st（safetensors の base64）。前の版の net（JSON）も読める
const netOf = (o) => { try { return o && (o.st ? netFromB64(o.st) : Net.fromJSON(o.net)); } catch (e) { return null; } };

const KEY = 'korokoro-nn';
const OLD_KEY = 'korokoro-nn-old'; // 古い形の重みの保存枠（今の CPU では使えないので取っておくだけ）
const mean = (a) => a.reduce((x, y) => x + y, 0) / a.length;
// trainer：学習の状態と設定（画面もここを読む）。running 動作中か／games・updates 試合数・更新回数／phase 学ぶ段階／
// hist・evals・live・recent グラフ用の記録／depth 測る時の先読み／budget 先読みの時間上限／distillDepth 蒸留の先読み
export const trainer = {
  distillDepth: 4, // 蒸留で先読みする手数（2・4 手を比べて強さは同程度。教えるのが正確な 4 手にした）
  budget: Math.max(0, Number(localStorage.getItem('korokoro-nn-budget') ?? 0) | 0), // 先読みの時間上限（ミリ秒、0＝なし）
  depth: Math.max(0, Math.min(10, Number(localStorage.getItem('korokoro-nn-depth') ?? 2) | 0)), // 強さを測る・対抗戦での先読みの手数
  running: false, games: 0, updates: 0, phase: 'imitate', // imitate：ふつうのCPUのまね／self：自己対戦
  live: [],   // 他のCPUと対戦中：更新ごとの直近60試合のニューラルの平均得点（グラフ用、保存しない）
  recent: [], // 他のCPUと対戦した直近の試合：{nn, opp, win}（保存しない）
  hist: [],   // 更新ごとの自己対戦の平均得点
  evals: [],  // { u, nn, cpu }：ふつうのCPUと対戦した時の、ニューラル CPU とCPUの平均得点
  status: '', onChange: null,
};
export const ctl = { learner: null };   // 学んでいる最中の学習器（重みを入れ替えたら作り直す）
export const loaded = { id: '' };   // 選んでいる保存済みの重み（空なら、保存していない重み）
// ---- 重みの保存・読み込み ----
// いまの重みと学習の記録を、端末（localStorage）に保存する
export function save() {
  try { localStorage.setItem(KEY, JSON.stringify({ st: netToB64(brain.net), games: trainer.games, updates: trainer.updates, phase: trainer.phase, hist: trainer.hist.slice(-300), evals: trainer.evals.slice(-100) })); } catch (e) { /* 入りきらない */ }
}
// 保存した記録 o を「いまの重み」にして、学習の状態も復元する（読めない形なら false）
function applySaved(o) {
  const net = netOf(o); if (!net) return false;
  setBrain(net); ctl.learner = null; loaded.id = '';
  trainer.games = o.games | 0; trainer.updates = o.updates | 0; trainer.phase = o.phase === 'self' ? 'self' : 'imitate'; trainer.hist = o.hist || []; trainer.evals = o.evals || [];
  return true;
}
// 使う重みを用意する：保存したもの → 標準の重み（assets/nn/default.json）→ 乱数（学習前）
// ---- いちばん強かった重み（強さの測定の、直近 3 回の平均がいちばん高い時の重みを覚えておく）----
const BEST_KEY = 'korokoro-nn-best';
export const bestInfo = () => { try { const o = JSON.parse(localStorage.getItem(BEST_KEY) || 'null'); return o && (o.st || o.net) ? { score: o.score, updates: o.updates, games: o.games } : null; } catch (e) { return null; } };
// 強さの測定が 3 回たまったら、その平均が過去最高ならこの重みをベストとして保存する（学習が悪い方へ行った時に戻れる）
export function trackBest() {
  const ev = trainer.evals.slice(-3); if (ev.length < 3) return;
  const score = mean(ev.map((e) => e.nn)), old = bestInfo();
  if (old && old.score >= score) return;
  try { localStorage.setItem(BEST_KEY, JSON.stringify({ score, updates: trainer.updates, games: trainer.games, st: netToB64(brain.net) })); } catch (e) { /* 入りきらない */ }
}
// ベストの重みを、学習に使う「いまの重み」にする
export function loadBest() {
  try { const o = JSON.parse(localStorage.getItem(BEST_KEY) || 'null'); if (!o || !applySaved({ st: o.st, net: o.net, games: o.games, updates: o.updates, phase: 'self' })) return false; } catch (e) { return false; }
  save(); changed(); return true;
}

// 対抗戦に出せる重み：いまの重み・保存した重み・ふつうのCPU（p が null）
export function arenaEntries() {
  readSaves();
  return [{ id: 'cur', name: 'いまの重み', p: brain.net ? brain.net.p.slice() : null }, ...saves.map((o) => ({ id: o.id, name: o.name, p: nets.get(o.id).p.slice() })), { id: 'cpu', name: `${levelName()}のCPU`, p: null }];
}

// ---- 名前を付けた重み（16 個まで）。CPU ごとに選べるように nets へも入れておく ----
export const MAX_SAVES = 16;
const SAVES_KEY = 'korokoro-nn-saves';
let saves = null;
// 保存枠を localStorage から読む（最初の1回だけ）。古い形の枠は取っておき、JSON の枠は safetensors に直す。nets にも登録
function readSaves() {
  if (saves) return saves;
  try {
    const a = JSON.parse(localStorage.getItem(SAVES_KEY) || '[]');
    saves = Array.isArray(a) ? a.filter((o) => o && o.id && netOf(o)).slice(0, MAX_SAVES) : [];
    // 今の形と違う（古い版の）重みは使えないが、消さずに別の場所へ取っておく
    const old = Array.isArray(a) ? a.filter((o) => o && o.id && !netOf(o)) : [];
    if (old.length) { const prev = JSON.parse(localStorage.getItem(OLD_KEY) || '[]'); localStorage.setItem(OLD_KEY, JSON.stringify([...prev, ...old].slice(-20))); localStorage.setItem(SAVES_KEY, JSON.stringify(saves)); }
  } catch (e) { saves = []; }
  nets.clear(); for (const o of saves) nets.set(o.id, netOf(o));
  // 前の版（JSON）で保存した枠は、safetensors に書き換える
  if (saves.some((o) => !o.st)) {
    for (const o of saves) if (!o.st) { o.st = netToB64(nets.get(o.id)); delete o.net; }
    try { localStorage.setItem(SAVES_KEY, JSON.stringify(saves)); } catch (e) { /* なし */ }
  }
  return saves;
}
function writeSaves() {
  try { localStorage.setItem(SAVES_KEY, JSON.stringify(saves)); } catch (e) { return false; }
  nets.clear(); for (const o of saves) nets.set(o.id, netOf(o));
  changed(); return true;
}
export const listSaves = () => readSaves().map(({ id, name, games, updates }) => ({ id, name, games, updates }));
// いまの重みを名前を付けて保存（同じ名前があれば上書き）。入りきらないときは 'full'、保存できなければ 'fail'
export function saveWeights(name, slotId = '') {
  name = String(name || '').trim().slice(0, 12) || '無題';
  return putSave({ name, games: trainer.games, updates: trainer.updates, phase: trainer.phase, st: netToB64(brain.net) }, slotId);
}
// 枠（slotId）か、同じ名前の枠か、新しい枠へ入れる。入りきらないときは 'full'、保存できなければ 'fail'
function putSave(o, slotId = '') {
  readSaves();
  const i = slotId ? saves.findIndex((s) => s.id === slotId) : saves.findIndex((s) => s.name === o.name); // 枠を選んでいればその枠へ、なければ同じ名前の枠へ
  if (i >= 0) o.id = saves[i].id; else { if (saves.length >= MAX_SAVES) return 'full'; o.id = 'w' + Date.now().toString(36) + Math.floor(Math.random() * 1e3); }
  const prev = saves.slice();
  if (i >= 0) saves[i] = o; else saves.push(o);
  if (!writeSaves()) { saves = prev; return 'fail'; }
  return 'ok';
}
// ---- ファイルとの読み書き（safetensors）----
const metaOf = (o, name) => ({ name, games: o.games, updates: o.updates, phase: o.phase });
// 枠 id（空ならいまの重み）を書き出す：{ name, bytes }
export function exportWeights(id = '') {
  if (!id) return brain.net ? { name: 'いまの重み', bytes: toSafetensors(brain.net, metaOf({ games: trainer.games, updates: trainer.updates, phase: trainer.phase }, 'いまの重み')) } : null;
  const o = readSaves().find((s) => s.id === id), net = netOf(o);
  return net ? { name: o.name, bytes: toSafetensors(net, metaOf(o, o.name)) } : null;
}
// ファイルの中身を、target（'cur'：いまの重み／枠の id：その枠に上書き／''：新しい枠）へ読み込む。壊れていれば Error
export function importWeights(bytes, fileName, target) {
  const { net, meta } = fromSafetensors(bytes);
  const o = { name: String(meta.name || fileName.replace(/\.[^.]*$/, '') || '無題').slice(0, 12), games: +meta.games || 0, updates: +meta.updates || 0, phase: meta.phase === 'self' ? 'self' : 'imitate', st: netToB64(net) };
  if (target === 'cur') { applySaved(o); save(); changed(); return 'ok'; }
  if (target) { const s = readSaves().find((x) => x.id === target); if (s) o.name = s.name; }
  return putSave(o, target);
}
// 保存した重みを、学習に使う「いまの重み」にする
export function loadWeights(id) {
  const o = readSaves().find((s) => s.id === id); if (!o) return false;
  if (!applySaved({ st: o.st, net: o.net, games: o.games, updates: o.updates, phase: o.phase })) return false;
  loaded.id = id; save(); changed(); return true;
}
export function deleteWeights(id) { readSaves(); saves = saves.filter((s) => s.id !== id); writeSaves(); }

// 起動時などに使う重みを用意する：すでにあればそのまま／保存したもの／標準の重み／乱数 の順
export async function loadBrain() {
  readSaves();
  if (brain.net) return;
  try { const s = localStorage.getItem(KEY); if (s) { const o = JSON.parse(s); if (applySaved(o)) { if (!o.st) save(); return; } } } catch (e) { /* なし */ }   // 前の版（JSON）なら書き換える
  await loadDefault(true);
}
export async function loadDefault(quiet = false) {
  try {
    const r = await fetch(new URL('../../assets/nn/default.json', import.meta.url));
    if (r.ok && applySaved(await r.json())) { if (!quiet) save(); return true; }
  } catch (e) { /* なし */ }
  if (!brain.net) setBrain(Net.random());
  return false;
}
// 重みを乱数に戻し、学習の記録も消す（最初から学び直す）
export function resetBrain() {
  setBrain(Net.random()); ctl.learner = null;
  trainer.games = 0; trainer.updates = 0; trainer.phase = 'imitate'; trainer.hist = []; trainer.recent = []; trainer.live = []; trainer.evals = [];
  loaded.id = ''; save(); changed();
}
// 画面に「状態が変わった」と知らせる
export const changed = () => { if (trainer.onChange) trainer.onChange(); };

// ---- 対戦相手（他の CPU）の選び方：強さの段階と、自己対戦か他の CPU との対戦か。端末に覚えておく ----
const OPP_KEY = 'korokoro-nn-opp';
trainer.opp = { mode: 'self', level: 'normal', slot: 0 };   // level：強さの段階か 'custom'（CPU設定の細かい設定で作った slot 番目のCPU）
try { const o = JSON.parse(localStorage.getItem(OPP_KEY) || 'null'); if (o) trainer.opp = { mode: o.mode === 'cpu' ? 'cpu' : 'self', level: AI_LEVELS[o.level] || o.level === 'custom' ? o.level : 'normal', slot: Math.max(0, Math.min(7, o.slot | 0)) }; } catch (e) { /* なし */ }
export const oppLevel = () => (AI_LEVELS[trainer.opp.level] || trainer.opp.level === 'custom' ? trainer.opp.level : 'normal');
export const levelName = (l = oppLevel()) => (l === 'custom' ? `カスタム（CPU${trainer.opp.slot + 1}）` : AI_LEVEL_NAMES[l]);
// 試合の Worker へ渡す相手の指定：{ level, cfg }。カスタムのときは、CPU設定の細かい設定（slot 番目）をそのまま写して渡す
export function oppSpec() {
  const level = oppLevel();
  if (level !== 'custom') return { level, cfg: null };
  const s = settings.aiSlots[trainer.opp.slot] || settings.aiSlots[0];
  const { nn, nnw, nnMix, species, color, ...cfg } = JSON.parse(JSON.stringify(s)); // 併用も外す（重みを学ぶ・比べるための試合なので）
  void nn; void nnw; void nnMix; void species; void color;
  return { level, cfg };
}
export function setOpp(o) {
  trainer.opp = { ...trainer.opp, ...o };
  try { localStorage.setItem(OPP_KEY, JSON.stringify(trainer.opp)); } catch (e) { /* なし */ }
  changed();
}
