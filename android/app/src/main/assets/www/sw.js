/*
 * RankUp Offline-First Service Worker (Web / PWA)
 * Pre-caches core shell assets and runtime-caches screens for reliable offline study.
 */
var CACHE_NAME = 'rankup-v5.0.0';
var CORE_ASSETS = [
  './',
  './index.html',
  './manifest.json',
  './css/rankup.css',
  './js/compat-polyfills.js',
  './js/app-bridge.js',
  './js/shell.js',
  './assets/rankup-logo-dark.png',
  './assets/rankup-logo-light.png',
  './assets/user-avatar.jpg',
  './assets/icon-192.png',
  './assets/icon-512.png',
  './screens/home_web_dark.html',
  './screens/home_mobile_dark.html',
  './screens/practice_web_dark.html',
  './screens/practice_mobile_dark.html'
];

self.addEventListener('install', function (event) {
  event.waitUntil(
    caches.open(CACHE_NAME).then(function (cache) {
      return cache.addAll(CORE_ASSETS);
    }).then(function () {
      return self.skipWaiting();
    })
  );
});

self.addEventListener('activate', function (event) {
  event.waitUntil(
    caches.keys().then(function (keys) {
      return Promise.all(
        keys.map(function (k) {
          if (k !== CACHE_NAME) return caches.delete(k);
        })
      );
    }).then(function () {
      return self.clients.claim();
    })
  );
});

self.addEventListener('fetch', function (event) {
  if (event.request.method !== 'GET') return;
  var reqUrl = event.request.url;
  if (reqUrl.indexOf(self.location.origin) !== 0) return;

  event.respondWith(
    caches.match(event.request).then(function (cached) {
      if (cached) {
        // Stale-while-revalidate for screens & assets
        fetch(event.request).then(function (res) {
          if (res && res.status === 200) {
            caches.open(CACHE_NAME).then(function (cache) {
              cache.put(event.request, res.clone());
            });
          }
        }).catch(function () {});
        return cached;
      }
      return fetch(event.request).then(function (res) {
        if (!res || res.status !== 200) return res;
        var clone = res.clone();
        caches.open(CACHE_NAME).then(function (cache) {
          cache.put(event.request, clone);
        });
        return res;
      }).catch(function () {
        if (event.request.mode === 'navigate') {
          return caches.match('./index.html');
        }
      });
    })
  );
});
