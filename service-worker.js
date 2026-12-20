const CACHE_NAME = 'diagrama-unifilar-v4-offline';
const ASSETS = [
  './',
  'index.html',
  'styles.css',
  'app.js',
  'diagram.json',
  'words.json',
  'preview.jpg',
  'manifest.webmanifest',
  'icon-192.png',
  'icon-512.png',
  'apple-touch-icon.png',
  'diagrama-parte-1.webp',
  'diagrama-parte-2.webp',
  'diagrama-parte-3.webp',
  'diagrama-parte-4.webp',
  'diagrama-parte-5.webp',
  'diagrama-parte-6.webp',
  'diagrama-parte-7.webp',
  'diagrama-parte-8.webp',
  'DES-MAN-9SRA-36-0003-V0_Diagrama_Unifilar_Geral.pdf'
];

self.addEventListener('install', event => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      // Guarda arquivo a arquivo: se um item falhar (ex.: PDF grande numa
      // conexão ruim), o restante — desenho, busca e zoom — continua offline.
      .then(cache => Promise.allSettled(ASSETS.map(asset => cache.add(asset))))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', event => {
  event.waitUntil(
    caches.keys()
      .then(keys => Promise.all(
        keys
          .filter(key => key.startsWith('diagrama-unifilar-') && key !== CACHE_NAME)
          .map(key => caches.delete(key))
      ))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', event => {
  const { request } = event;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  event.respondWith(
    caches.match(request, { ignoreSearch: true }).then(cached => {
      const network = fetch(request)
        .then(response => {
          if (response && response.ok) {
            const copy = response.clone();
            caches.open(CACHE_NAME).then(cache => cache.put(request, copy));
          }
          return response;
        })
        .catch(() => cached || (request.mode === 'navigate'
          ? caches.match('index.html')
          : undefined));
      // Responde do cache quando existe (offline imediato) e atualiza em segundo plano.
      return cached || network;
    })
  );
});
