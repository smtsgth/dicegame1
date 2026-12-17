// 公開ページ（GitHub Pages）用：ブラウザに残った古いファイルを使わず、毎回サーバーに新しいかを確かめてから読む
// （変わっていなければ 304 で中身は送られないので軽い）。更新した直後に、新しいページと古いプログラムが混ざって動くのを防ぐ
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));
self.addEventListener('fetch', (e) => {
  const r = e.request;
  if (r.method !== 'GET' || r.mode === 'navigate' || new URL(r.url).origin !== self.location.origin) return;
  e.respondWith(fetch(r, { cache: 'no-cache' }).catch(() => fetch(r)));
});
