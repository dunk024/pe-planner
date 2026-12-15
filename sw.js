// 체육 수업 플래너 앱: 인터넷이 없어도 열리도록 파일을 폰에 보관한다.
// 플래너 화면(index.html)은 인터넷이 되면 항상 새로 받아 와서, 새 버전을 올리면 다음에 열 때 바로 바뀐다.
const CACHE = 'pe-planner-v3';
const CORE = ['./', './index.html', './install.html', './manifest.webmanifest', './icon-192.png', './icon-512.png'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(CORE)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  // 컴시간 시간표(comci/*.json): 매일 바뀌므로 인터넷 먼저, 안 되면 마지막으로 받은 것
  if (url.origin === location.origin && url.pathname.includes('/comci/')) {
    e.respondWith(fetch(req.url, { cache: 'no-store' }).then(r => { if (r.ok) { const cp = r.clone(); caches.open(CACHE).then(c => c.put(url.pathname, cp)); } return r; })
      .catch(() => caches.match(url.pathname).then(h => h || Response.error())));
    return;
  }
  const page = req.mode === 'navigate' || (url.origin === location.origin && url.pathname.endsWith('.html'));
  if (page) { // 화면: 인터넷 먼저(브라우저 보관본도 건너뜀), 안 되면 폰에 보관한 것
    const key = url.pathname.endsWith('/install.html') ? './install.html' : './index.html';
    e.respondWith(fetch(req.url, { cache: 'no-store' }).then(r => { const cp = r.clone(); caches.open(CACHE).then(c => c.put(key, cp)); return r; })
      .catch(() => caches.match(key)));
    return;
  }
  // 아이콘·글꼴·엑셀/PDF 도구 등: 보관본 먼저, 없으면 받아서 보관
  e.respondWith(caches.match(req).then(hit => hit || fetch(req).then(r => {
    if (r && (r.ok || r.type === 'opaque')) { const cp = r.clone(); caches.open(CACHE).then(c => c.put(req, cp)); }
    return r;
  })));
});
