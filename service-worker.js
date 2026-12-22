const CACHE_NAME = 'time-1.2.16-v34';
const CACHE_PREFIX = 'time-';
const PUBLIC_ASSETS = [
  'css/home-dashboard.css','js/week-summary.js','js/pages/home-dial.js','js/pages/home-week.js',
  'js/pages/home-start.js',
  'js/pages/quick-hints.js',
  'js/pages/home-feedback.js',
  'js/pages/quick-order.js',
  'manifest.json', 'assets/icons/icon-192.png', 'assets/icons/icon-512.png',
  'assets/icons/sessions.svg', 'css/sessions.css', 'js/sessions.js',
  'css/wrapped.css', 'js/wrapped.js', 'js/pages/wrapped.js',
  'css/guide.css', 'js/pages/guide.js',
  'css/recovery.css', 'js/routines.js', 'js/pages/day-recovery.js',
  'css/reminders.css', 'js/reminder-engine.js', 'js/reminders.js',
  'css/home.css', 'css/shared.css', 'css/theme.css', 'js/pretheme.js', 'js/data-model.js',
  'js/user-storage.js', 'js/config.js', 'js/utils.js', 'js/theme.js',
  'js/settings-service.js', 'js/ui-enhancements.js', 'js/backup-service.js',
  'js/pages/home-day.js', 'js/pages/home.js', 'js/pages/calendar.js', 'js/pages/statistics.js',
  'js/pages/settings.js', 'js/pages/backup.js', 'js/pages/import.js'
];
const VERSIONED = [
  ...['css/home.css','js/pages/home.js','js/pages/home-day.js','js/pages/home-feedback.js',
    'js/pages/guide.js','js/pages/settings.js'].map(file=>file+'?v=1216'),
  ...['assets/icons/icon-192.png','assets/icons/icon-512.png','css/home.css','css/sessions.css',
    'js/pages/home-start.js','js/pages/home.js','js/pages/home-feedback.js','js/pages/guide.js',
    'js/reminder-engine.js','js/reminders.js'].map(file=>file+'?v=1215'),
  ...['css/home-dashboard.css','js/week-summary.js','js/pages/home-dial.js','js/pages/home-week.js',
    'js/pages/home.js','js/pages/home-start.js','js/pages/home-feedback.js','js/pages/home-day.js',
    'js/pages/settings.js'].map(file=>file+'?v=1214'),
  ...['css/home.css','css/shared.css','js/pages/home-start.js','js/pages/home-day.js','js/pages/home.js',
    'js/settings-service.js','js/sessions.js','js/pages/calendar.js','js/pages/statistics.js',
    'js/pages/wrapped.js'].map(file=>file+'?v=1213'),
  'js/pages/home-day.js?v=1212',
  ...['css/home.css','js/pages/quick-hints.js','js/pages/home-day.js','js/pages/home.js',
    'js/pages/settings.js'].map(file=>file+'?v=1211'),
  ...['css/home.css','js/pages/home-feedback.js','js/pages/home-day.js','js/pages/home.js',
    'js/pages/guide.js','js/pages/statistics.js'].map(file=>file+'?v=1210'),
  ...['css/home.css','js/pages/home-day.js','js/pages/home.js'].map(file=>file+'?v=129'),
  ...['css/home.css','js/pages/home-day.js','js/pages/home.js','js/pages/quick-order.js','js/pages/settings.js'].map(file=>file+'?v=128'),
  ...['css/recovery.css','js/pages/day-recovery.js'].map(file=>file+'?v=127'),
  ...['css/reminders.css','js/reminder-engine.js','js/reminders.js','js/pages/settings.js',
    'css/recovery.css','js/routines.js','js/pages/day-recovery.js','js/pages/home-day.js',
    'js/pages/calendar.js','js/pages/home.js'].map(file=>file+'?v=126'),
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
// Only an opaque, short-lived ticket travels between the worker and Tempus.
// The signed-in page checks ownership before displaying or executing an action.
self.addEventListener('notificationclick',event=>{
  const ticket=event.notification.data?.timeReminder;
  if(typeof ticket!=='string' || !/^[a-f0-9-]{36}$/.test(ticket)) return;
  event.notification.close();
  const action=['primary','delay','skip'].includes(event.action)?event.action:'open';
  event.waitUntil((async()=>{
    const windows=await self.clients.matchAll({type:'window',includeUncontrolled:true});
    for(const client of windows) {
      if(!client.url.startsWith(scopeURL.href)) continue;
      const channel=new MessageChannel();
      const found=await new Promise(resolve=>{
        const timer=setTimeout(()=>resolve(false),500);
        channel.port1.onmessage=e=>{clearTimeout(timer);resolve(e.data===true);};
        client.postMessage({type:'time-check',ticket},[channel.port2]);
      });
      if(!found) continue;
      if(action!=='skip' && action!=='delay') await client.focus().catch(()=>{});
      client.postMessage({type:'time-click',ticket,action});
      return;
    }
    if(action!=='skip') await self.clients.openWindow(new URL('index.html#avviso/'+ticket,scopeURL).href);
  })());
});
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
