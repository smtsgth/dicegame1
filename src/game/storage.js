// 端末の保存場所（localStorage）の読み書き。使えない環境（Node・保存を禁じたブラウザ）や、壊れた中身でも例外を出さない
// 文字列を読む。無い・読めなければ null
export function loadStr(key) { try { return localStorage.getItem(key); } catch (e) { return null; } }
// 文字列を書く。書けなければ（入りきらないなど）false
export function saveStr(key, value) { try { localStorage.setItem(key, value); return true; } catch (e) { return false; } }
// JSON を読む。無い・壊れていれば fallback
export function loadJSON(key, fallback = null) { try { return JSON.parse(localStorage.getItem(key) || 'null') ?? fallback; } catch (e) { return fallback; } }
// JSON にして書く。書けなければ false
export function saveJSON(key, value) { try { localStorage.setItem(key, JSON.stringify(value)); return true; } catch (e) { return false; } }
