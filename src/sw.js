/*
 * RankUp Online-First Service Worker (Web / PWA)
 * - Network-first for HTML screens, navigation, and all API/Supabase requests.
 * - Cache-first ONLY for versioned static assets (CSS, fonts, logos, icons).
 */
var CACHE_NAME = 'rankup-static-v5.1.0';
var STATIC_ASSETS = [
  './manifest.json',
  './css/rankup.css',
  './js/compat-polyfills.js',
  './assets/rankup-logo-dark.png',
  './assets/rankup-logo-light.png',
  './assets/user-avatar.jpg',
  './assets/icon-192.png',
  './assets/icon-512.png'
];

function isStaticAsset(urlObj) {
  var p = urlObj.pathname || '';
  return (
    p.indexOf('/css/') !== -1 ||
    p.indexOf('/assets/') !== -1 ||
    p.indexOf('/fonts/') !== -1 ||
    /\.woff2?$|\.ttf$|\.png$|\.jpe?g$|\.svg$|\.webp$|\.ico$/i.test(p)
  );
}

self.addEventListener('install', function (event) {
  event.waitUntil(
    caches.open(CACHE_NAME).then(function (cache) {
      return cache.addAll(STATIC_ASSETS);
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
  var req = event.request;
  if (req.method !== 'GET') return;

  var urlObj;
  try {
    urlObj = new URL(req.url);
  } catch (e) {
    return;
  }

  // Never cache Supabase, external APIs, or cross-origin responses
  if (urlObj.origin !== self.location.origin) return;
  if (urlObj.pathname.indexOf('/rest/') !== -1 || urlObj.pathname.indexOf('/auth/') !== -1) return;

  // Cache-first strictly for static styles, fonts, icons & images
  if (isStaticAsset(urlObj)) {
    event.respondWith(
      caches.match(req).then(function (cached) {
        if (cached) return cached;
        return fetch(req).then(function (res) {
          if (res && res.status === 200) {
            var clone = res.clone();
            caches.open(CACHE_NAME).then(function (cache) {
              cache.put(req, clone);
            });
          }
          return res;
        });
      })
    );
    return;
  }

  // Network-first for HTML screens, JS controllers, manifest, and navigations
  event.respondWith(
    fetch(req).catch(function () {
      if (req.mode === 'navigate' || (req.headers.get('accept') || '').indexOf('text/html') !== -1) {
        return new Response(
          '<!DOCTYPE html><html lang="en"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1">' +
            '<title>Offline — RankUp</title></head>' +
            '<body style="margin:0;background:#0F172A;color:#F1F5F9;font-family:sans-serif;display:flex;align-items:center;justify-content:center;min-height:100vh;padding:24px;text-align:center;">' +
            '<div style="max-width:420px;background:#1E293B;border:1px solid #334155;border-radius:16px;padding:24px;">' +
            '<h2 style="margin:0 0 8px 0;">Internet connection required</h2>' +
            '<p style="margin:0 0 16px 0;color:#CBD5E1;font-size:14px;">RankUp connects live to sync your questions, exams, streaks, and account entitlement. Please reconnect and try again.</p>' +
            '<button onclick="location.reload()" style="padding:10px 18px;border:0;border-radius:10px;background:#0D9488;color:#FFFFFF;font-weight:600;cursor:pointer;">Retry Connection</button>' +
            '</div></body></html>',
          { status: 503, headers: { 'Content-Type': 'text/html; charset=utf-8' } }
        );
      }
      return caches.match(req);
    })
  );
});
