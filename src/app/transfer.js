// 設定・成績・重みの復元保存（画面に依存しない部分）：端末の記録を1つのファイルの中身にする／ファイルの中身を、この端末の記録と合わせて書き込む。
// 画面は transfer-ui.js。合わせ方の決まりは tests/transfer.mjs で確かめている
import { MAX_COUNTED, MAX_CUSTOM, MAX_DELETED, MAX_GHOSTS, MAX_SAVES } from '../data/limits.js';
import { KEYS, PREFIX } from '../data/storage-keys.js';
import { DEVICE_SETTINGS, TRANSFER_FORMAT, TRANSFER_GROUPS, TRANSFER_VERSION } from '../data/transfer.js';
import { addStats, prune, shrink } from './records.js';
import { parseJSON, parseList } from './store-text.js';
import { cleanText } from '../game/sanitize.js';

// ファイルの中では、保存場所の名前から頭（PREFIX）を取った短い名前を使う
const short = (key) => key.slice(PREFIX.length);
const keysOf = (groups) => TRANSFER_GROUPS.filter(([g]) => groups.includes(g)).flatMap((x) => x[3]);

// 選んだ区分 groups の記録を store（localStorage）から集めて、ファイルに書く文字列にする
export function makeBundle(store, groups, made = Date.now()) {
  const data = {};
  for (const key of keysOf(groups)) { const v = store.getItem(key); if (v !== null) data[short(key)] = v; }
  return bundleText(data, made);
}
// data（頭を取った保存場所の名前 → 文字列）を、ファイルに書く形にする
export function bundleText(data, made = Date.now()) {
  return JSON.stringify({ format: TRANSFER_FORMAT, version: TRANSFER_VERSION, made, data });
}
// ファイルの文字列を読む：{ made, data, groups（中身がある区分） }。このゲームのファイルでなければ Error
export function readBundle(text) {
  const o = parseJSON(text, null);
  if (o?.format !== TRANSFER_FORMAT || !o.data) throw new Error('このゲームの保存ファイルではありません');
  if (o.version > TRANSFER_VERSION) throw new Error('新しい版で作られたファイルです。ページを読み込み直してください');
  const data = {};
  for (const [name, v] of Object.entries(o.data)) if (typeof v === 'string') data[name] = v;
  const groups = TRANSFER_GROUPS.filter((g) => g[3].some((k) => short(k) in data)).map((g) => g[0]);
  return { made: o.made, data, groups };
}

// ---- 合わせ方。どれも (この端末の文字列か null, ファイルの文字列) → 書き込む文字列 ----
// 成績：両方の件を合わせて新しい順に並べ、残す件を選び直す。どちらかで消した件 gone は入れない
function mergeReplays(mine, file, gone) {
  const byId = new Map([...parseList(file), ...parseList(mine)].filter((r) => !gone.has(r.id)).map((r) => [r.id, r]));
  return JSON.stringify(prune([...byId.values()].sort((a, b) => b.t - a.t)));
}
// 通算の成績：試合数の多い方を元に、もう一方の一覧だけにある試合を足す（同じファイルを何度読んでも増えない）
function mergeStats(mine, file, mineList, fileList, gone) {
  const a = parseJSON(mine, null), b = parseJSON(file, null);
  if (!a || !b) return JSON.stringify(a || b);
  const fileBigger = b.games > a.games;
  const [base, baseList, other] = fileBigger ? [b, parseList(fileList), parseList(mineList)] : [a, parseList(mineList), parseList(fileList)];
  // 元の通算に数えた試合（番号の控え ids と、一覧にある件）は足さない
  const known = new Set([...(base.ids || []), ...baseList.map((r) => r.id)]);
  const s = other.filter((r) => r.rows && !known.has(r.id) && !gone.has(r.id)).reduce(addStats, { ...base, ids: [...known] });
  s.ids = [...new Set(s.ids)].slice(-MAX_COUNTED);
  for (const k of ['best', 'bestChain']) s[k] = Math.max(a[k] || 0, b[k] || 0);
  return JSON.stringify(s);
}
// ゴースト：同じ盤面は得点の高い方。新しい順に MAX_GHOSTS 件
function mergeGhosts(mine, file) {
  const g = parseJSON(mine, {});
  for (const [seed, v] of Object.entries(parseJSON(file, {}))) if (!g[seed] || g[seed].score < v.score) g[seed] = v;
  return JSON.stringify(Object.fromEntries(Object.entries(g).sort((a, b) => b[1].t - a[1].t).slice(0, MAX_GHOSTS)));
}
// 自作のお題と解いた印。自作のお題は番号で解いた印を付けるので、ファイル側の番号は合わせた後の番号に付け替える
function mergePuzzles(out, mine, data) {
  // at：お題の中身 → この端末での番号。同じ中身のお題は増やさない
  const custom = parseList(mine(KEYS.customPuzzles)), at = new Map(custom.map((p, i) => [JSON.stringify(p), i]));
  const moved = parseList(data[short(KEYS.customPuzzles)]).map((p) => {
    const k = JSON.stringify(p);
    if (!at.has(k) && custom.length < MAX_CUSTOM) at.set(k, custom.push(p) - 1);
    return at.get(k);
  });
  const done = parseJSON(mine(KEYS.puzzles), {});
  // 解いた印は段階ごとに和集合を取る。自作（cu）だけは番号を付け替える（入らなかったお題の印は捨てる）
  for (const [lv, a] of Object.entries(parseJSON(data[short(KEYS.puzzles)], {}))) {
    const add = lv === 'cu' ? a.map((i) => moved[i]).filter((i) => i !== undefined) : a;
    done[lv] = [...new Set([...(done[lv] || []), ...add])];
  }
  out[KEYS.customPuzzles] = JSON.stringify(custom); out[KEYS.puzzles] = JSON.stringify(done);
}
// 保存した重み：同じ名前はファイルの方にする。枠の番号はこの端末のものを残す（CPU設定が番号で重みを選んでいるため）。
// 戻り値：{ value 書き込む文字列, ids ファイルの番号 → この端末の番号, dropped 入りきらなかった数 }
function mergeSaves(mine, file) {
  const saves = parseList(mine), ids = new Map();
  let dropped = 0;
  for (const o of parseList(file)) {
    const i = saves.findIndex((s) => s.name === o.name);
    if (i >= 0) { ids.set(o.id, saves[i].id); saves[i] = { ...o, id: saves[i].id }; }
    else if (saves.length < MAX_SAVES) {
      // 名前を変えた同じ重みがある時などは、番号が重ならないように付け直す
      let id = o.id;
      while (saves.some((s) => s.id === id)) id += 'x';
      if (id !== o.id) ids.set(o.id, id);
      saves.push({ ...o, id });
    }
    else dropped++;
  }
  return { value: JSON.stringify(saves), ids, dropped };
}
// CPU の席の設定が指す保存した重みの番号を、この端末の番号に直す
const renumber = (slot, ids) => (slot?.nnw && ids.has(slot.nnw) ? { ...slot, nnw: ids.get(slot.nnw) } : slot);
// 設定：ファイルの値にする。端末の力に合わせる項目（DEVICE_SETTINGS）は、この端末の値のまま
function mergeSettings(mine, file, ids) {
  const a = parseJSON(mine, {}), s = { ...a, ...parseJSON(file, {}) };
  for (const k of DEVICE_SETTINGS) if (k in a) s[k] = a[k]; else delete s[k];
  if (Array.isArray(s.aiSlots)) s.aiSlots = s.aiSlots.map((x) => renumber(x, ids));
  return JSON.stringify(s);
}
// CPU設定の保存枠：ファイルに中身がある枠はファイルの方、空の枠はこの端末のまま
function mergeAiSaves(mine, file, ids) {
  const a = parseList(mine), b = parseList(file);
  return JSON.stringify(Array.from({ length: Math.max(a.length, b.length) }, (_, i) => (b[i] ? { ...b[i], slot: renumber(b[i].slot, ids) } : a[i] || null)));
}

// ---- 区分ごとの組み立て。out に「保存場所の名前 → 書き込む文字列」を足す ----
function planRecords(out, mine, data) {
  const get = (key) => data[short(key)];
  const gone = new Set([...parseList(mine(KEYS.deleted)), ...parseList(get(KEYS.deleted))]);
  if (gone.size) out[KEYS.deleted] = JSON.stringify([...gone].slice(-MAX_DELETED));
  if (get(KEYS.replays) !== undefined || gone.size) out[KEYS.replays] = mergeReplays(mine(KEYS.replays), get(KEYS.replays), gone);
  if (get(KEYS.recordStats) !== undefined) out[KEYS.recordStats] = mergeStats(mine(KEYS.recordStats), get(KEYS.recordStats), mine(KEYS.replays), get(KEYS.replays), gone);
  if (get(KEYS.ghosts) !== undefined) out[KEYS.ghosts] = mergeGhosts(mine(KEYS.ghosts), get(KEYS.ghosts));
  if (get(KEYS.puzzles) !== undefined || get(KEYS.customPuzzles) !== undefined) mergePuzzles(out, mine, data);
}
// 重み：いまの重みはファイルの値、いちばん強かった重みは得点の高い方、保存した重みは合わせたもの（saves）
function planWeights(out, mine, data, saves) {
  const nn = data[short(KEYS.nn)], best = data[short(KEYS.nnBest)];
  if (nn !== undefined) out[KEYS.nn] = nn;
  if (best !== undefined && !(parseJSON(mine(KEYS.nnBest), null)?.score >= parseJSON(best, null)?.score)) out[KEYS.nnBest] = best;
  if (saves) out[KEYS.nnSaves] = saves.value;
}
// 設定の区分：ゲームの設定と CPU設定の保存枠は合わせ、ほかはファイルの値にする。ids：重みの番号の対応
function planSettings(out, mine, data, ids) {
  for (const key of keysOf(['settings'])) {
    const v = data[short(key)];
    if (v === undefined) continue;
    if (key === KEYS.settings) out[key] = mergeSettings(mine(key), v, ids);
    else if (key === KEYS.aiSaves) out[key] = mergeAiSaves(mine(key), v, ids);
    else out[key] = v;
  }
}
// store に書く。成績は入りきるまで古いリプレイから減らす。どれかが書けなければ、全部を元に戻して false
function writeAll(store, out) {
  const before = Object.keys(out).map((k) => [k, store.getItem(k)]);
  const put = (key, value) => {
    for (;;) {
      try { store.setItem(key, value); return; } catch (e) {
        const a = key === KEYS.replays && parseList(value);
        if (!a || !shrink(a)) throw e;
        value = JSON.stringify(a);
      }
    }
  };
  try { for (const [key, value] of Object.entries(out)) put(key, value); return true; } catch (e) {
    for (const [key] of before) store.removeItem(key); // 先に消して場所を空けてから、元の値を戻す
    for (const [key, v] of before) if (v !== null) store.setItem(key, v);
    return false;
  }
}
// 読み込んだ中身 bundle のうち、選んだ区分 groups を store の記録と合わせて書き込む。戻り値：{ ok, dropped 入りきらなかった保存した重みの数 }
export function applyBundle(store, bundle, groups) {
  const out = {}, mine = (key) => store.getItem(key), data = {};
  // ファイルの中身は、合わせる前にそろえる（決まりは ../game/sanitize.js）
  for (const [name, v] of Object.entries(bundle.data)) { const clean = cleanText(PREFIX + name, v); if (clean !== null) data[name] = clean; }
  const file = data[short(KEYS.nnSaves)];
  const saves = file !== undefined ? mergeSaves(mine(KEYS.nnSaves), file) : null; // 設定だけを読む時も、番号の対応に使う
  if (groups.includes('records')) planRecords(out, mine, data);
  if (groups.includes('weights')) planWeights(out, mine, data, saves);
  if (groups.includes('settings')) planSettings(out, mine, data, saves ? saves.ids : new Map());
  return { ok: writeAll(store, out), dropped: groups.includes('weights') && saves ? saves.dropped : 0 };
}
