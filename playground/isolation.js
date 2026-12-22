// GitHub Pages cannot set isolation headers for the threaded WASM runtime.
self.addEventListener('install', event => event.waitUntil(self.skipWaiting()));
self.addEventListener('activate', event => event.waitUntil(self.clients.claim()));
self.addEventListener('fetch', event => {
  const request = event.request;
  if ((request.mode !== 'navigate' && request.destination !== 'worker') || !request.url.startsWith(self.registration.scope)) return;
  event.respondWith(fetch(request).then(response => {
    const headers = new Headers(response.headers);
    headers.set('Cross-Origin-Opener-Policy', 'same-origin');
    headers.set('Cross-Origin-Embedder-Policy', 'require-corp');
    return new Response(response.body, {status: response.status, headers});
  }));
});
