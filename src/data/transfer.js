// 復元保存（ファイルに保存して、そこから復元する）で、何を対象にするか。合わせ方は ../app/transfer.js
import { KEYS } from './storage-keys.js';

export const TRANSFER_FORMAT = 'dicegame-transfer', TRANSFER_VERSION = 1; // ファイルの中の目印と、形の番号
// 選べる区分：[区分の名前, 画面に出す名前, 中身の説明, 保存場所の名前の一覧]
export const TRANSFER_GROUPS = [
  ['settings', '設定', '遊び方・音・CPU・学習の設定と、CPU設定の保存枠', [KEYS.settings, KEYS.aiSaves, KEYS.compass, KEYS.help, KEYS.nnOpp, KEYS.nnEval, KEYS.nnBudget, KEYS.nnDepth, KEYS.nnPar, KEYS.nnGames]],
  ['records', '成績', '成績・リプレイ・ゴースト・お題の解いた印と自作のお題', [KEYS.deleted, KEYS.replays, KEYS.recordStats, KEYS.ghosts, KEYS.puzzles, KEYS.customPuzzles]],
  ['weights', 'ニューラルネットの重み', 'いまの重み・いちばん強かった重み・保存した重み', [KEYS.nn, KEYS.nnBest, KEYS.nnSaves]],
];
export const DEVICE_SETTINGS = ['quality', 'shadows']; // 端末の力に合わせる設定。読み込んでも、その端末の値のままにする
