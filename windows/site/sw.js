// CNC-BOOK — Service Worker.
// При изменении файлов увеличивай версию CACHE_NAME.
const CACHE_PREFIX = 'cnc-book-';
const CACHE_NAME = `${CACHE_PREFIX}v17`;
const ASSETS = [
  './',
  './index.html',
  './styles.css',
  './app.js',
  './data.js',
  './calc.js',
  './manifest.json',
  './icon.svg',
  './apple-touch-icon.png',
  './icon-192.png',
  './icon-512.png',
  './icon-512-maskable.png'
];

self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE_NAME);
    // Каждый ресурс кэшируется отдельно: один недоступный файл не отменяет установку SW.
    await Promise.allSettled(
      ASSETS.map((url) => cache.add(new Request(url, { cache: 'reload' })))
    );
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    // Не трогаем кэши других приложений на общем origin github.io.
    await Promise.all(
      keys.filter((key) => key.startsWith(CACHE_PREFIX) && key !== CACHE_NAME)
        .map((key) => caches.delete(key))
    );
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;

  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  if (req.mode === 'navigate') {
    event.respondWith(networkFirst(req, event));
  } else {
    event.respondWith(staleWhileRevalidate(req, event));
  }
});

// Навигация: сначала сеть, при отсутствии связи — сохранённая страница.
async function networkFirst(req, event) {
  const cache = await caches.open(CACHE_NAME);
  try {
    const fresh = await fetch(req);
    if (fresh && fresh.ok) {
      event.waitUntil(cache.put('./index.html', fresh.clone()));
    }
    return fresh;
  } catch (err) {
    const cached = (await cache.match('./index.html')) || (await cache.match('./'));
    if (cached) return cached;
    return new Response(
      '<!doctype html><html lang="ru"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Нет сети</title><body style="font-family:system-ui,sans-serif;padding:24px;background:#0b111a;color:#e6edf6"><h1>Нет подключения</h1><p>Сохранённой копии страницы пока нет. Открой сайт один раз с интернетом, чтобы подготовить справочник к работе офлайн.</p></body></html>',
      { status: 503, headers: { 'Content-Type': 'text/html; charset=utf-8' } }
    );
  }
}

// Статика: отдаём кэш сразу, а обновление сохраняем в фоне.
async function staleWhileRevalidate(req, event) {
  const cache = await caches.open(CACHE_NAME);
  const cached = await cache.match(req, { ignoreSearch: true });

  const network = fetch(req)
    .then((res) => {
      if (res && res.ok) return cache.put(req, res.clone()).then(() => res);
      return res;
    })
    .catch(() => null);

  event.waitUntil(network);

  if (cached) return cached;
  const fresh = await network;
  if (fresh) return fresh;
  return new Response('', { status: 504, statusText: 'Offline' });
}



