/* The local test server replaces this single string with the immutable release. */
const RELEASE = '__FIXTURE_RELEASE__';
const NAMESPACE = 'training-web-offline-shell-';
const CACHE = NAMESPACE + RELEASE;
const scope = new URL(self.registration.scope);
const shell = new URL('assets/' + RELEASE + '/shell.html', scope).href;
const css = new URL('assets/' + RELEASE + '/main.css', scope).href;
const assets = new Map([[shell, 'text/html'], [css, 'text/css']]);

self.addEventListener('install', event => {
  event.waitUntil((async () => {
    // Validate all responses before putting any into the new release cache.
    const prepared = await Promise.all([...assets].map(async ([url, type]) => {
      const response = await fetch(url, {
        cache: 'no-store', credentials: 'omit', redirect: 'error',
      });
      if (response.status !== 200 || response.headers.get('X-Offline-Release') !== RELEASE ||
          !response.headers.get('Content-Type')?.startsWith(type + ';')) {
        throw new Error('invalid release asset: ' + url);
      }
      return [url, response];
    }));
    const cache = await caches.open(CACHE);
    try {
      for (const [url, response] of prepared) await cache.put(url, response);
    } catch (error) {
      // Contract: a release identifier is never reused for different worker bytes.
      await caches.delete(CACHE);
      throw error;
    }
  })());
  // Deliberately do not call skipWaiting().
});

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    for (const name of await caches.keys()) {
      if (name.startsWith(NAMESPACE) && name !== CACHE) await caches.delete(name);
    }
    await self.clients.claim();
  })());
});

self.addEventListener('message', event => {
  if (event.data === 'identify-release') event.ports[0]?.postMessage(RELEASE);
});

self.addEventListener('fetch', event => {
  const { request } = event;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== scope.origin || url.search) return;
  const key = request.mode === 'navigate' && url.href === scope.href ? shell : url.href;
  if (!assets.has(key)) return;
  event.respondWith((async () => {
    // A read must not recreate a retired cache. Match only this release name.
    return await caches.match(key, { cacheName: CACHE }) ?? new Response('Release asset is unavailable', {
      status: 503, headers: { 'Content-Type': 'text/plain; charset=utf-8' },
    });
  })());
});
