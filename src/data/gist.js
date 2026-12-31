// GitHub の Gist を使う同期の定数。やり取りは ../app/gist-api.js・gist-sync.js・gist-weights.js
import { KEYS } from './storage-keys.js';

export const GIST_API = 'https://api.github.com';
export const GIST_DESC = 'koroxmohu-data'; // このゲームの Gist を見分ける説明文
export const GIST_MARK = 'koroxmohu.txt'; // 目印のファイル（Gist は中身が空にできないので、重みを全部消しても残る）
export const GIST_MARK_TEXT = 'ころxモフ の設定・成績・ニューラルネットの重み。ゲームの「Gist で送受信」が読み書きします。';
export const GIST_FILES = { settings: 'settings.json', records: 'records.json' };
// 重みは1つを1ファイルにする。保存した重みは 名前を base64url にしてファイル名に入れる
export const GIST_CUR = 'weight-cur.json', GIST_BEST = 'weight-best.json', GIST_SAVED = 'weight-saved-';
// 設定のうち、自動では同期しない保存場所（端末の力に合わせる値）。画質と影も ../data/transfer.js の DEVICE_SETTINGS として残る
export const AUTO_SKIP = [KEYS.nnPar, KEYS.nnGames];
export const AUTO_TICK = 3000; // 自動の同期で、様子を見る間隔（ミリ秒）
export const AUTO_CHECK = 15000; // この端末の変化を調べる間隔
export const AUTO_PULL = 300000; // 変化が無くても Gist を読みに行く間隔
export const GIST_PAGES = 10; // Gist を探す時に見るページ数（1ページ 100 件）
