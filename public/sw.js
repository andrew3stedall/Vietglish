// Vietglish service worker: network only, nothing cached, so the app (and `next dev`) always gets
// fresh code. It exists so browsers treat the app as installable, and so opening it with no
// connection shows a short offline page rather than the browser's error. API calls, streams and
// scripts aren't touched: only page loads go through it.
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (event) => event.waitUntil(self.clients.claim()));

const offlinePage = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="theme-color" content="#f7f4ee"><title>Offline · Vietglish</title><style>body{margin:0;min-height:100svh;display:grid;place-items:center;padding:24px;background:#f7f4ee;color:#1f1a17;font-family:system-ui,-apple-system,sans-serif;line-height:1.45}main{max-width:420px}h1{margin:0 0 8px;font-size:28px}p{margin:0;color:#6b625b}</style></head><body><main><h1>You're offline</h1><p>Vietglish needs a connection to hear, translate and speak. It reloads by itself when you're back online.</p></main><script>addEventListener("online", () => location.reload());</script></body></html>`;

self.addEventListener("fetch", (event) => {
  if (event.request.mode !== "navigate") return;
  event.respondWith(
    fetch(event.request).catch(
      () => new Response(offlinePage, { headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" } }),
    ),
  );
});
