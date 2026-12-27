// ニューラル CPU の重みの置き場：いまの重み・名前を付けた保存枠（16 個）・ベスト・ファイルとの読み書き・対戦相手の選び方。
// 学習の状態 trainer もここ（学習の流れそのものは train.js）
import { AI_LEVELS, AI_LEVEL_NAMES } from '../ai.js';
import { settings } from '../game/settings.js';
import { KEYS } from '../data/storage-keys.js';
import { loadJSON, loadStr, saveJSON } from '../game/storage.js';
import { brain, nets, setBrain } from '../game/nn.js';
import { Net } from '../game/nn-net.js';
import { fromSafetensors, netFromB64, netToB64, toSafetensors } from '../game/weights-io.js';

// 保存する記録の重み：st（safetensors の base64）。前の版の net（JSON）も読める
const netOf = (o) => { try { return o && (o.st ? netFromB64(o.st) : Net.fromJSON(o.net)); } catch (e) { return null; } };

// 数の並びの平均
export const mean = (a) => a.reduce((x, y) => x + y, 0) / a.length;
// trainer：学習の状態と設定（画面もここを読む）。running 動作中か／games・updates 試合数・更新回数／phase 学ぶ段階／
// hist・evals・live・recent グラフ用の記録／depth 測る時の先読み／budget 先読みの時間上限／distillDepth 蒸留の先読み
export const trainer = {
  distillDepth: 4, // 蒸留で先読みする手数（2・4 手を比べて強さは同程度。教えるのが正確な 4 手にした）
  budget: Math.max(0, Number(loadStr(KEYS.nnBudget) ?? 0) | 0), // 先読みの時間上限（ミリ秒、0＝なし）
  depth: Math.max(0, Math.min(10, Number(loadStr(KEYS.nnDepth) ?? 2) | 0)), // 強さを測る・対抗戦での先読みの手数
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
  if (!brain.net) return;
  // 重みは文字列（safetensors を base64 にしたもの）で残す
  const { games, updates, phase, hist, evals } = trainer;
  saveJSON(KEYS.nn, { st: netToB64(brain.net), games, updates, phase, hist: hist.slice(-300), evals: evals.slice(-100) });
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
export const bestInfo = () => { const o = loadJSON(KEYS.nnBest); return o && (o.st || o.net) ? { score: o.score, updates: o.updates, games: o.games } : null; }; // いちばん強かったときの記録（重みは含めない）
// 強さの測定が 3 回たまったら、その平均が過去最高ならこの重みをベストとして保存する（学習が悪い方へ行った時に戻れる）
export function trackBest() {
  // 直近3回の平均で比べ、まぐれの1回では置き換えない
  const ev = trainer.evals.slice(-3); if (ev.length < 3) return;
  const score = mean(ev.map((e) => e.nn)), old = bestInfo();
  if (old && old.score >= score) return;
  if (brain.net) saveJSON(KEYS.nnBest, { score, updates: trainer.updates, games: trainer.games, st: netToB64(brain.net) });
}
// ベストの重みを、学習に使う「いまの重み」にする
export function loadBest() {
  try {
    const o = loadJSON(KEYS.nnBest);
    if (!o || !applySaved({ st: o.st, net: o.net, games: o.games, updates: o.updates, phase: 'self' })) return false;
  } catch (e) { return false; }
  save(); changed(); return true;
}

// 対抗戦に出せる重み：いまの重み・保存した重み・ふつうのCPU（p が null）
export function arenaEntries() {
  readSaves();
  return [
    { id: 'cur', name: 'いまの重み', p: brain.net ? brain.net.p.slice() : null },
    ...saves.map((o) => ({ id: o.id, name: o.name, p: nets.get(o.id).p.slice() })),
    { id: 'cpu', name: `${levelName()}のCPU`, p: null },
  ];
}

// ---- 名前を付けた重み（16 個まで）。CPU ごとに選べるように nets へも入れておく ----
export const MAX_SAVES = 16;
let saves = null; // 読み込んだ一覧（最初に使うときに読む）
// 保存枠を localStorage から読む（最初の1回だけ）。古い形の枠は取っておき、JSON の枠は safetensors に直す。nets にも登録
function readSaves() {
  if (saves) return saves;
  try {
    const a = loadJSON(KEYS.nnSaves, []);
    saves = Array.isArray(a) ? a.filter((o) => o && o.id && netOf(o)).slice(0, MAX_SAVES) : [];
    // 今の形と違う（古い版の）重みは使えないが、消さずに別の場所へ取っておく
    const old = Array.isArray(a) ? a.filter((o) => o && o.id && !netOf(o)) : [];
    if (old.length) { // 古い枠を取っておけた時だけ、一覧から外して書き直す（取っておけなければ、何も書き換えない）
      if (!saveJSON(KEYS.nnOld, [...loadJSON(KEYS.nnOld, []), ...old].slice(-20))) throw new Error('古い保存枠を残せません');
      saveJSON(KEYS.nnSaves, saves);
    }
  } catch (e) { saves = []; }
  fillNets();
  // 前の版（JSON）で保存した枠は、safetensors に書き換える
  if (saves.some((o) => !o.st)) {
    for (const o of saves) if (!o.st) { o.st = netToB64(nets.get(o.id)); delete o.net; }
    saveJSON(KEYS.nnSaves, saves);
  }
  return saves;
}
// CPU が使えるように、保存枠の重みを nets に並べる
function fillNets() { nets.clear(); for (const o of saves) nets.set(o.id, netOf(o)); }
// 保存枠を端末に書いて、CPU の使う重みと画面にも反映する。容量が足りず書けなければ false（何も変えない）
function writeSaves() {
  if (!saveJSON(KEYS.nnSaves, saves)) return false;
  fillNets();
  changed(); return true;
}
export const listSaves = () => readSaves().map(({ id, name, games, updates }) => ({ id, name, games, updates })); // 一覧（重みは含めない）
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
  // 書けなかったとき（容量不足など）は元に戻す
  const prev = saves.slice();
  if (i >= 0) saves[i] = o; else saves.push(o);
  if (!writeSaves()) { saves = prev; return 'fail'; }
  return 'ok';
}
// ---- ファイルとの読み書き（safetensors）----
const metaOf = (o, name) => ({ name, games: o.games, updates: o.updates, phase: o.phase });
// 枠 id（空ならいまの重み）を書き出す：{ name, bytes }
export function exportWeights(id = '') {
  if (!id) return brain.net ? { name: 'いまの重み', bytes: toSafetensors(brain.net, metaOf(trainer, 'いまの重み')) } : null;
  const o = readSaves().find((s) => s.id === id), net = netOf(o);
  return net ? { name: o.name, bytes: toSafetensors(net, metaOf(o, o.name)) } : null;
}
// ファイルの中身を、target（'cur'：いまの重み／枠の id：その枠に上書き／''：新しい枠）へ読み込む。壊れていれば Error
export function importWeights(bytes, fileName, target) {
  const { net, meta } = fromSafetensors(bytes);
  const o = {
    name: String(meta.name || fileName.replace(/\.[^.]*$/, '') || '無題').slice(0, 12),
    games: +meta.games || 0, updates: +meta.updates || 0, phase: meta.phase === 'self' ? 'self' : 'imitate', st: netToB64(net),
  };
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
export function deleteWeights(id) { readSaves(); saves = saves.filter((s) => s.id !== id); writeSaves(); } // 1つ消す

// 起動時などに使う重みを用意する：すでにあればそのまま／保存したもの／標準の重み／乱数 の順
export async function loadBrain() {
  readSaves();
  if (brain.net) return;
  try {
    const o = JSON.parse(loadStr(KEYS.nn) || 'null');
    if (o && applySaved(o)) { if (!o.st) save(); return; } // 前の版（JSON）なら書き換える
  } catch (e) { /* 壊れていれば、標準の重みを使う */ }
  await loadDefault(true);
}
// 最初から入っている標準の重み（assets/nn/default.json）を「いまの重み」にする。読めたら true。quiet：端末には保存しない（起動した時）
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
  // 学んだ回数とグラフの記録も、はじめの状態へ
  trainer.games = 0; trainer.updates = 0; trainer.phase = 'imitate'; trainer.hist = []; trainer.recent = []; trainer.live = []; trainer.evals = [];
  loaded.id = ''; save(); changed();
}
// 画面に「状態が変わった」と知らせる
export const changed = () => { if (trainer.onChange) trainer.onChange(); };

// ---- 対戦相手（他の CPU）の選び方：強さの段階と、自己対戦か他の CPU との対戦か。端末に覚えておく ----
trainer.opp = { mode: 'self', level: 'normal', slot: 0 };   // level：強さの段階か 'custom'（CPU設定の細かい設定で作った slot 番目のCPU）
// 前に選んだ相手。知らない値は初期値に直してから使う
const savedOpp = loadJSON(KEYS.nnOpp);
const isLevel = (l) => l === 'custom' || !!AI_LEVELS[l]; // 選べる強さか
if (savedOpp) {
  trainer.opp = {
    mode: savedOpp.mode === 'cpu' ? 'cpu' : 'self', level: isLevel(savedOpp.level) ? savedOpp.level : 'normal',
    slot: Math.max(0, Math.min(7, savedOpp.slot | 0)),
  };
}
const oppLevel = () => (isLevel(trainer.opp.level) ? trainer.opp.level : 'normal'); // 他のCPUの段階（知らない名前なら「ふつう」）
export const levelName = (l = oppLevel()) => (l === 'custom' ? `カスタム（CPU${trainer.opp.slot + 1}）` : AI_LEVEL_NAMES[l]); // 段階の名前
// 試合の Worker へ渡す相手の指定：{ level, cfg }。カスタムのときは、CPU設定の細かい設定（slot 番目）をそのまま写して渡す
export function oppSpec() {
  const level = oppLevel();
  if (level !== 'custom') return { level, cfg: null };
  const s = settings.aiSlots[trainer.opp.slot] || settings.aiSlots[0];
  const { nn, nnw, nnMix, species, color, ...cfg } = JSON.parse(JSON.stringify(s)); // 併用も外す（重みを学ぶ・比べるための試合なので）
  void nn; void nnw; void nnMix; void species; void color;
  return { level, cfg };
}
// 相手の選び方を変えて（o：変える項目だけ）、端末に残す
export function setOpp(o) {
  trainer.opp = { ...trainer.opp, ...o };
  saveJSON(KEYS.nnOpp, trainer.opp);
  changed();
}
