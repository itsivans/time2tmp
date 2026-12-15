const CACHE_NAME = 'time-1.2.5-v23';
const CACHE_PREFIX = 'time-';
const PUBLIC_ASSETS = [
  'manifest.json', 'assets/icons/icon-192.png', 'assets/icons/icon-512.png',
  'assets/icons/sessions.svg', 'css/sessions.css', 'js/sessions.js',
  'css/wrapped.css', 'js/wrapped.js', 'js/pages/wrapped.js',
  'css/guide.css', 'js/pages/guide.js',
  'css/home.css', 'css/shared.css', 'css/theme.css', 'js/pretheme.js', 'js/data-model.js',
  'js/user-storage.js', 'js/config.js', 'js/utils.js', 'js/theme.js',
  'js/settings-service.js', 'js/ui-enhancements.js', 'js/backup-service.js',
  'js/pages/home-day.js', 'js/pages/home.js', 'js/pages/calendar.js', 'js/pages/statistics.js',
  'js/pages/settings.js', 'js/pages/backup.js', 'js/pages/import.js'
];
const VERSIONED = [
  ...['css/guide.css','js/pages/guide.js','js/data-model.js','js/settings-service.js','js/pages/home-day.js','js/pages/calendar.js',
    'js/pages/home.js','js/wrapped.js','js/pages/wrapped.js','js/pages/statistics.js'].map(file=>file+'?v=125'),
  ...['js/config.js', 'js/settings-service.js', 'js/ui-enhancements.js'].map(file => file + '?v=12'),
  ...['js/data-model.js','js/utils.js','js/pages/calendar.js'].map(file => file + '?v=121'),
  'js/utils.js?v=122',
  ...['css/home.css','css/wrapped.css','js/pages/home.js','js/sessions.js',
    'js/wrapped.js','js/pages/wrapped.js','js/pages/statistics.js'].map(file=>file+'?v=124'),
  ...['css/home.css','css/shared.css','css/sessions.css','js/data-model.js','js/sessions.js',
    'js/settings-service.js','js/pages/home-day.js','js/pages/home.js','js/pages/settings.js'].map(file => file + '?v=123')
];
const PAGES = ['index.html', 'pages/calendar.html', 'pages/statistics.html', 'pages/settings.html', 'pages/backup.html', 'pages/import.html', 'pages/migrate.html'];
const scopeURL = new URL('./', self.location.href);
const allowed = new Set([...PUBLIC_ASSETS, ...VERSIONED, ...PAGES].map(path => new URL(path, scopeURL).href));
allowed.add(scopeURL.href);
self.addEventListener('install', event => {
  event.waitUntil(caches.open(CACHE_NAME).then(cache => cache.addAll([...PUBLIC_ASSETS, ...VERSIONED])));
  self.skipWaiting();
});
self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter(key => key.startsWith(CACHE_PREFIX) && key !== CACHE_NAME).map(key => caches.delete(key)));
    await self.clients.claim();
  })());
});
self.addEventListener('fetch', event => {
  const request = event.request;
  const url = new URL(request.url);
  // Never cache Firebase responses, tokens, arbitrary URLs or another app's data.
  if (request.method !== 'GET' || url.origin !== scopeURL.origin || !allowed.has(url.href)) return;
  event.respondWith((async () => {
    const cache = await caches.open(CACHE_NAME);
    try {
      const response = await fetch(request);
      if (response.ok && response.type === 'basic') await cache.put(request, response.clone());
      return response;
    } catch (error) {
      return (await cache.match(request)) || Response.error();
    }
  })());
});
