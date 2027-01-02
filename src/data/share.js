// 端末の記録をほかへ渡す時の定数：復元保存（ファイル）と、GitHub の Gist を使う同期
import { KEYS } from './storage-keys.js';

// ---- 復元保存。合わせ方は ../app/transfer.js ----
export const TRANSFER_FORMAT = 'dicegame-transfer', TRANSFER_VERSION = 1; // ファイルの中の目印と、形の番号
// 選べる区分：[区分の名前, 画面に出す名前, 中身の説明, 保存場所の名前の一覧]
export const TRANSFER_GROUPS = [
  ['settings', '設定', '遊び方・音・CPU・学習の設定と、CPU設定の保存枠', [KEYS.settings, KEYS.aiSaves, KEYS.compass, KEYS.help, KEYS.nnOpp, KEYS.nnEval, KEYS.nnBudget, KEYS.nnDepth, KEYS.nnPar, KEYS.nnGames]],
  ['records', '成績', '成績・リプレイ・ゴースト・お題の解いた印と自作のお題', [KEYS.deleted, KEYS.replays, KEYS.recordStats, KEYS.ghosts, KEYS.puzzles, KEYS.customPuzzles]],
  ['weights', 'ニューラルネットの重み', 'いまの重み・いちばん強かった重み・保存した重み', [KEYS.nn, KEYS.nnBest, KEYS.nnSaves]],
];
export const DEVICE_SETTINGS = ['quality', 'shadows']; // 端末の力に合わせる設定。読み込んでも、その端末の値のままにする

// ---- Gist の同期。やり取りは ../app/gist-api.js・gist-sync.js・gist-weights.js ----
export const GIST_API = 'https://api.github.com';
export const GIST_DESC = 'koroxmohu-data'; // このゲームの Gist を見分ける説明文
export const GIST_MARK = 'koroxmohu.txt'; // 目印のファイル（Gist は中身が空にできないので、重みを全部消しても残る）
export const GIST_MARK_TEXT = 'ころxモフ の設定・成績・ニューラルネットの重み。ゲームの「Gist で送受信」が読み書きします。';
export const GIST_FILES = { settings: 'settings.json', records: 'records.json' };
// 重みは1つを1ファイルにする。保存した重みは 名前を base64url にしてファイル名に入れる
export const GIST_CUR = 'weight-cur.json', GIST_BEST = 'weight-best.json', GIST_SAVED = 'weight-saved-';
// 設定のうち、自動では同期しない保存場所（端末の力に合わせる値）。画質と影も 上の DEVICE_SETTINGS として残る
export const AUTO_SKIP = [KEYS.nnPar, KEYS.nnGames];
export const AUTO_TICK = 3000; // 自動の同期で、様子を見る間隔（ミリ秒）
export const AUTO_CHECK = 15000; // この端末の変化を調べる間隔
export const AUTO_PULL = 300000; // 変化が無くても Gist を読みに行く間隔
export const GIST_PAGES = 10; // Gist を探す時に見るページ数（1ページ 100 件）
