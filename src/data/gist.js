// GitHub の Gist を使う送受信の定数。やり取りは ../app/gist.js
export const GIST_API = 'https://api.github.com';
export const GIST_DESC = 'koroxmohu-data'; // このゲームの Gist を見分ける説明文
export const GIST_MARK = 'koroxmohu.txt'; // 目印のファイル（Gist は中身が空にできないので、重みを全部消しても残る）
export const GIST_MARK_TEXT = 'ころxモフ の設定・成績・ニューラルネットの重み。ゲームの「Gist で送受信」が読み書きします。';
export const GIST_FILES = { settings: 'settings.json', records: 'records.json' };
// 重みは1つを1ファイルにする。保存した重みは 名前を base64url にしてファイル名に入れる
export const GIST_CUR = 'weight-cur.json', GIST_BEST = 'weight-best.json', GIST_SAVED = 'weight-saved-';
export const GIST_PAGES = 10; // Gist を探す時に見るページ数（1ページ 100 件）
