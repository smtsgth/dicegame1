// 端末の保存場所（localStorage）の読み書き。使えない環境（Node・保存を禁じたブラウザ）や、壊れた中身でも例外を出さない
import { KEYS, OLD_PREFIX, PREFIX } from '../data/storage-keys.js';
import { cleanStore } from './sanitize.js';

// 文字列を読む。無い・読めなければ null
export function loadStr(key) { try { return localStorage.getItem(key); } catch (e) { return null; } }
// 文字列を書く。書けなければ（入りきらないなど）false
export function saveStr(key, value) { try { localStorage.setItem(key, value); return true; } catch (e) { return false; } }
// JSON を読む。無い・壊れていれば fallback
export function loadJSON(key, fallback = null) { try { return JSON.parse(localStorage.getItem(key) || 'null') ?? fallback; } catch (e) { return fallback; } }
// JSON にして書く。書けなければ false
export function saveJSON(key, value) { try { localStorage.setItem(key, JSON.stringify(value)); return true; } catch (e) { return false; } }

// 前の版の名前で残っている記録を、今の名前へ移す。今の名前の記録がもうあれば、前のものには触らない
export function moveOldKeys(store) {
  for (const key of Object.values(KEYS)) {
    try {
      const old = OLD_PREFIX + key.slice(PREFIX.length), v = store.getItem(old);
      if (v === null || store.getItem(key) !== null) continue;
      // 大きな記録（重み・リプレイ）で容量が足りなくならないよう、消してから書く。書けなければ元に戻す
      store.removeItem(old);
      try { store.setItem(key, v); } catch (e) { store.setItem(old, v); }
    } catch (e) { /* 保存場所が使えない */ }
  }
}
// どの記録も、このファイルを通して読むので、読み込まれた時（最初に読む前）に1回だけ移す
try { moveOldKeys(globalThis.localStorage); } catch (e) { /* 保存を禁じたブラウザでは、localStorage に触るだけで例外になる */ }
// 形や範囲の違う値は、読む前にそろえる（決まりは sanitize.js）
try { cleanStore(globalThis.localStorage); } catch (e) { /* 上と同じ */ }
