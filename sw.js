/* سوق المواشي — service worker
   بيخزّن هيكل التطبيق (الصفحة + التصميم + السكربتات + الأيقونات) عشان يفتح من غير نت،
   وبيجيب الإعلانات من السيرفر على طول (مفيش تخزين لبيانات السوق). */
const CACHE = 'sooq-shell-v5';
const SHELL = [
  './',
  './index.html',
  './styles.css?v=4',
  './app.js?v=5',
  './config.js?v=4',
  './manifest.webmanifest',
  './icon-192.png',
  './icon-512.png',
  './icon-maskable-512.png',
  './privacy.html'
];
const PHOTOS = [
  './cow1.jpg', './cow2.jpg', './buffalo1.jpg', './buffalo2.jpg', './calf1.jpg',
  './goat1.jpg', './sheep1.jpg', './sheep2.jpg', './donkey1.jpg', './horse1.jpg'
];
const CDN = ['https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/dist/umd/supabase.js'];

self.addEventListener('install', function (e) {
  e.waitUntil((async function () {
    const c = await caches.open(CACHE);
    await Promise.all(SHELL.map(function (u) {
      return c.add(new Request(u, { cache: 'reload' })).catch(function () {});
    }));
    await Promise.all(PHOTOS.map(function (u) {
      return c.add(new Request(u)).catch(function () {});
    }));
    await Promise.all(CDN.map(function (u) {
      return c.add(new Request(u, { mode: 'no-cors' })).catch(function () {});
    }));
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', function (e) {
  e.waitUntil((async function () {
    const keys = await caches.keys();
    await Promise.all(keys.map(function (k) { return k === CACHE ? null : caches.delete(k); }));
    await self.clients.claim();
  })());
});

function isBypassed(url) {
  // لوحة التحكم وسياسة الخصوصية مش جزء من التطبيق: سيبها للشبكة على طول
  return /\/admin\.(html|js|css)$/.test(url.pathname) || /\/privacy\.html$/.test(url.pathname);
}

async function shellFallback() {
  const c = await caches.open(CACHE);
  return (await c.match('./index.html')) || (await c.match('./')) || new Response(
    '<!doctype html><html lang="ar" dir="rtl"><meta charset="utf-8"><body style="font-family:sans-serif;padding:32px;text-align:center"><h2>مفيش نت</h2><p>افتح التطبيق تاني لما النت يرجع.</p></body></html>',
    { headers: { 'Content-Type': 'text/html; charset=utf-8' } }
  );
}

async function navigation(request) {
  const c = await caches.open(CACHE);
  try {
    const res = await fetch(request);
    if (res && res.ok) c.put('./index.html', res.clone()).catch(function () {});
    return res;
  } catch (err) {
    return (await shellFallback());
  }
}

async function cacheFirst(request) {
  const c = await caches.open(CACHE);
  const hit = await c.match(request, { ignoreSearch: false });
  if (hit) {
    fetch(request).then(function (res) {
      if (res && (res.ok || res.type === 'opaque')) c.put(request, res.clone()).catch(function () {});
    }).catch(function () {});
    return hit;
  }
  const res = await fetch(request);
  if (res && (res.ok || res.type === 'opaque')) c.put(request, res.clone()).catch(function () {});
  return res;
}

self.addEventListener('fetch', function (e) {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (isBypassed(url)) return;
  // قاعدة البيانات والصور المرفوعة: على الشبكة على طول، مفيش تخزين
  if (/\.supabase\.co$/.test(url.hostname)) return;
  if (req.mode === 'navigate') { e.respondWith(navigation(req)); return; }
  if (url.origin === self.location.origin) { e.respondWith(cacheFirst(req)); return; }
  if (CDN.indexOf(url.origin + url.pathname) !== -1 || /fonts\.(googleapis|gstatic)\.com$/.test(url.hostname)) {
    e.respondWith(cacheFirst(req));
  }
});
