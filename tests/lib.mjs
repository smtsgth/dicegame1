// ゲーム全体のテスト用の道具：ブラウザ（Playwright の Chromium）でゲームを開き、乱数を固定して進める
// サーバーは要らない（ブラウザの通信を横取りして、このリポジトリのファイルを返す）
import { createRequire } from 'node:module';
import { readFileSync, existsSync } from 'node:fs';
import { join, extname, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

// このリポジトリのフォルダ
export const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
// playwright はこのリポジトリに入れていなければ、NODE_PATH の場所から使う
const require = createRequire(join(ROOT, 'package.json'));
const { chromium } = require('playwright');

const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.svg': 'image/svg+xml' }; // ファイルの種類の知らせ方

// ブラウザを開く。page を返す。errors にページのエラー（と警告）がたまる
export async function openGame({ storage = null } = {}) {
  const browser = await chromium.launch(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {});
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  const errors = []; // ページの中で起きたエラー（最後に 0 件かを確かめる）
  page.on('pageerror', (e) => errors.push(String(e)));
  page.on('console', (m) => {
    const t = m.text();
    if ((m.type() === 'error' || m.type() === 'warning') && !t.includes('GL Driver') && !t.includes('GPU stall')) errors.push(`[${m.type()}] ${t}`);
  });
  // http://game.local/ への通信を横取りして、リポジトリのファイルを返す
  await page.route('http://game.local/**', (r) => {
    let f = decodeURIComponent(new URL(r.request().url()).pathname);
    if (f === '/') f = '/index.html';
    const fp = join(ROOT, f);
    // リポジトリの外は読ませない
    if (!fp.startsWith(ROOT) || !existsSync(fp)) return r.fulfill({ status: 404, body: 'not found' });
    r.fulfill({ status: 200, contentType: TYPES[extname(fp)] || 'application/octet-stream', body: readFileSync(fp) });
  });
  // 保存された設定（localStorage）を決めてから開く
  await page.addInitScript((s) => { if (!sessionStorage.getItem('__init')) { sessionStorage.setItem('__init', '1'); localStorage.clear(); if (s) localStorage.setItem('korokoro-settings', JSON.stringify(s)); } }, storage);
  await page.goto('http://game.local/');
  await page.waitForFunction(() => window.__game && window.__game.step);
  // 画面の更新ループにはゲームを進めさせない（テストが step で進める）
  await page.evaluate(() => { window.__game.hold(true); window.__defaults = JSON.parse(JSON.stringify(window.__game.settings)); });
  return { browser, page, errors, close: () => browser.close() };
}

// 乱数を固定してゲームを始め、frames フレーム（1/30 秒ずつ）進めて、盤面のまとめを返す
//   opts.settings：始める前に settings へ入れる値。opts.level：CPU の強さ（ailevel の選択）
export async function replay(page, { seed = 1, settings = {}, level = null, frames = 30 * 30, every = 0 } = {}) {
  return page.evaluate(async ({ seed, settings, level, frames, every }) => {
    const { boardSnap } = await import('/tests/snapshot.mjs');
    const g = window.__game;
    // 設定は開いた時の値に戻してから（前のテストの設定を持ち越さない）
    for (const k of Object.keys(g.settings)) if (!(k in window.__defaults)) delete g.settings[k];
    Object.assign(g.settings, JSON.parse(JSON.stringify(window.__defaults)));
    if (level) { const el = document.getElementById('ailevel'); el.value = level; el.dispatchEvent(new Event('change')); }
    Object.assign(g.settings, { countdown: 0, ...settings });
    g.seed(seed); // ゲームの乱数（見た目や音の乱数とは別）を固定する
    g.startGame(); g.setState('play');
    const snap = boardSnap({ dice: () => g.dice(), creatures: () => g.creatures, elapsed: () => g.elapsed, fill: () => g.fill });
    // every コマごとに、途中の盤面も残す
    const marks = [];
    for (let i = 1; i <= frames; i++) {
      g.step(1 / 30);
      if (every && i % every === 0) marks.push(snap());
    }
    const end = snap();
    return { end, marks, state: g.state, think: g.psStats.think, aiErrors: g.psStats.errors };
  }, { seed, settings, level, frames, every });
}
