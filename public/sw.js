const CACHE_NAME = "afp-sulsel-shell-v2";
const STATIC_DESTINATIONS = new Set(["script", "style", "image", "font", "manifest"]);
const STATIC_FILE_PATTERN = /\.(?:js|css|woff2?|ttf|svg|png|jpe?g|webp|ico|webmanifest)$/i;
const OFFLINE_DOCUMENT = `<!doctype html>
<html lang="id">
  <head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <meta name="theme-color" content="#1e3a8a">
    <title>AFP Sulsel sedang offline</title>
  </head>
  <body>
    <main>
      <h1>Koneksi tidak tersedia</h1>
      <p>Periksa jaringan Anda lalu coba buka kembali AFP Sulsel.</p>
      <button onclick="location.reload()">Coba lagi</button>
    </main>
  </body>
</html>`;

self.addEventListener("install", (event) => {
  event.waitUntil(self.skipWaiting());
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys().then((cacheNames) =>
      Promise.all(
        cacheNames
          .filter((cacheName) => cacheName.startsWith("afp-sulsel-shell-") && cacheName !== CACHE_NAME)
          .map((cacheName) => caches.delete(cacheName)),
      ),
    ).then(() => self.clients.claim()),
  );
});

self.addEventListener("fetch", (event) => {
  const request = event.request;
  const requestUrl = new URL(request.url);
  if (request.method !== "GET" || requestUrl.origin !== self.location.origin) return;

  if (request.mode === "navigate") {
    event.respondWith(
      (async () => {
        const cache = await caches.open(CACHE_NAME);
        try {
          const response = await fetch(request);
          const cacheControl = response.headers.get("Cache-Control")?.toLowerCase() ?? "";
          if (
            response.ok &&
            requestUrl.pathname === "/" &&
            !request.headers.has("Authorization") &&
            !cacheControl.includes("private") &&
            !cacheControl.includes("no-store")
          ) {
            await cache.put(request, response.clone());
          }
          return response;
        } catch {
          const cachedPage = await cache.match(request);
          const cachedShell = cachedPage ?? await cache.match(new URL("/", self.location.origin));
          return cachedShell ?? new Response(OFFLINE_DOCUMENT, {
          headers: { "Content-Type": "text/html; charset=utf-8" },
          status: 503,
        });
        }
      })(),
    );
    return;
  }

  const isStaticAsset =
    STATIC_DESTINATIONS.has(request.destination) || STATIC_FILE_PATTERN.test(requestUrl.pathname);
  if (!isStaticAsset) return;

  event.respondWith(
    caches.open(CACHE_NAME).then(async (cache) => {
      try {
        const response = await fetch(request);
        if (response.ok) await cache.put(request, response.clone());
        return response;
      } catch {
        return (await cache.match(request)) ?? new Response("", { status: 503 });
      }
    }),
  );
});