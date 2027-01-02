// 名前を付けて保存した重み（16 枠）と、ファイルとの読み書き。いまの重みは weights.js
import { MAX_SAVES, OLD_WEIGHTS_KEPT, WEIGHT_NAME } from '../data/limits.js';
import { KEYS } from '../data/storage-keys.js';
import { brain, nets } from '../game/nn.js';
import { loadJSON, loadStr, saveJSON } from '../game/storage.js';
import { fromSafetensors, netToB64, toSafetensors } from '../game/weights-io.js';
import { levelName } from './opponent.js';
import { changed, loaded, trainer } from './train-state.js';
import { applySaved, loadDefault, netOf, save } from './weights.js';

// ---- 名前を付けた重み（16 個まで）。CPU ごとに選べるように nets へも入れておく ----
let saves = null; // 読み込んだ一覧（最初に使うときに読む）
let frozen = false; // 古い枠を取っておけなかった時は、書き直さない（上書きで消えないように）
// 保存枠を localStorage から読む（最初の1回だけ）。古い形の枠は取っておき、JSON の枠は safetensors に直す。nets にも登録
function readSaves() {
  if (saves) return saves;
  try {
    const a = loadJSON(KEYS.nnSaves, []);
    saves = Array.isArray(a) ? a.filter((o) => o && o.id && netOf(o)).slice(0, MAX_SAVES) : [];
    // 今の形と違う（古い版の）重みは使えないが、消さずに別の場所へ取っておく
    const old = Array.isArray(a) ? a.filter((o) => o && o.id && !netOf(o)) : [];
    if (old.length) { // 古い枠を取っておけた時だけ、一覧から外して書き直す（取っておけなければ、何も書き換えない）
      if (!saveJSON(KEYS.nnOld, [...loadJSON(KEYS.nnOld, []), ...old].slice(-OLD_WEIGHTS_KEPT))) throw new Error('古い保存枠を残せません');
      saveJSON(KEYS.nnSaves, saves);
    }
  } catch (e) { saves = saves || []; frozen = true; }
  fillNets();
  // 前の版（JSON）で保存した枠は、safetensors に書き換える
  if (!frozen && saves.some((o) => !o.st)) {
    for (const o of saves) if (!o.st) { o.st = netToB64(nets.get(o.id)); delete o.net; }
    saveJSON(KEYS.nnSaves, saves);
  }
  return saves;
}
// CPU が使えるように、保存枠の重みを nets に並べる
function fillNets() { nets.clear(); for (const o of saves) nets.set(o.id, netOf(o)); }
// 保存枠を端末に書いて、CPU の使う重みと画面にも反映する。容量が足りず書けなければ false（何も変えない）
function writeSaves() {
  if (frozen || !saveJSON(KEYS.nnSaves, saves)) return false;
  fillNets();
  changed(); return true;
}
export const listSaves = () => readSaves().map(({ id, name, games, updates }) => ({ id, name, games, updates })); // 一覧（重みは含めない）
// いまの重みを名前を付けて保存（同じ名前があれば上書き）。入りきらないときは 'full'、保存できなければ 'fail'
export function saveWeights(name, slotId = '') {
  name = String(name || '').trim().slice(0, WEIGHT_NAME) || '無題';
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
    name: String(meta.name || fileName.replace(/\.[^.]*$/, '') || '無題').slice(0, WEIGHT_NAME),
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

// 対抗戦に出せる重み：いまの重み・保存した重み・ふつうのCPU（p が null）
export function arenaEntries() {
  readSaves();
  return [
    { id: 'cur', name: 'いまの重み', p: brain.net ? brain.net.p.slice() : null },
    ...saves.map((o) => ({ id: o.id, name: o.name, p: nets.get(o.id).p.slice() })),
    { id: 'cpu', name: `${levelName()}のCPU`, p: null },
  ];
}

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
