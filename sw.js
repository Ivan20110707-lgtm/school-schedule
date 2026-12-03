const CACHE_NAME = 'school221-shell-v10-1';
const SHELL = ['./','./index.html','./styles.css?v=10.1','./app.js','./schedule-data.js','./schedule-data.json','./api-config.js','./api-client.js','./manifest.webmanifest','./assets/logo-221.png'];
self.addEventListener('install', event => { event.waitUntil(caches.open(CACHE_NAME).then(cache => cache.addAll(SHELL)).then(() => self.skipWaiting())); });
self.addEventListener('activate', event => { event.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(key => key !== CACHE_NAME).map(key => caches.delete(key)))).then(() => self.clients.claim())); });
self.addEventListener('fetch', event => {
  const request = event.request;
  if (request.method !== 'GET' || new URL(request.url).origin !== self.location.origin) return;
  event.respondWith(caches.match(request).then(cached => cached || fetch(request).then(response => { const copy = response.clone(); caches.open(CACHE_NAME).then(cache => cache.put(request, copy)); return response; }).catch(() => cached)));
});
self.addEventListener('push', event => {
  let payload = { title:'Расписание школы №221', body:'Появились новые изменения. Открой сайт и проверь расписание.', url:'./' };
  try { if (event.data) payload = { ...payload, ...event.data.json() }; } catch (_) { if (event.data) payload.body = event.data.text(); }
  event.waitUntil(self.registration.showNotification(payload.title, { body:payload.body, icon:'./assets/logo-221.png', badge:'./assets/logo-221.png', data:{ url:payload.url || './' }, tag:'school221-schedule-update', renotify:false }));
});
self.addEventListener('notificationclick', event => { event.notification.close(); const target = new URL(event.notification.data?.url || './', self.location.origin).href; event.waitUntil(clients.matchAll({ type:'window', includeUncontrolled:true }).then(list => { for (const client of list) { if (client.url.startsWith(self.location.origin) && 'focus' in client) { client.navigate(target); return client.focus(); } } return clients.openWindow(target); })); });
