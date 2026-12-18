// Service worker: la app y los datos funcionan sin cobertura en el sendero.
// Las teselas del mapa que ya has visto se guardan (máx. ~1500) para poder consultarlas offline.
const VERSION = "pasos-v10";
const SHELL = [
  "./", "./index.html", "./css/styles.css", "./data/pasos-data.js",
  "./js/app.js", "./js/utils.js", "./js/rewards.js", "./js/share.js", "./js/tracking.js",
  "./js/checkins.js", "./js/qr.js", "./js/search.js",
  "./manifest.webmanifest", "./icons/icon.svg", "./icons/icon-192.png",
  "https://unpkg.com/leaflet@1.9.4/dist/leaflet.css", "https://unpkg.com/leaflet@1.9.4/dist/leaflet.js"
];
const TILE_CACHE = `${VERSION}-tiles`;
const MAX_TILES = 1500;
const TILE_HOSTS = ["tile.opentopomap.org", "tile.openstreetmap.org", "server.arcgisonline.com", "tile.waymarkedtrails.org"];

self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(VERSION).then((cache) => cache.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener("activate", (event) => {
  event.waitUntil(caches.keys().then((keys) => Promise.all(
    keys.filter((k) => !k.startsWith(VERSION)).map((k) => caches.delete(k))
  )).then(() => self.clients.claim()));
});

async function trimTiles() {
  const cache = await caches.open(TILE_CACHE);
  const keys = await cache.keys();
  for (let i = 0; i < keys.length - MAX_TILES; i++) await cache.delete(keys[i]);
}

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET") return;
  const url = new URL(request.url);

  // Teselas: caché primero (las que ya has visto) y red como respaldo.
  if (TILE_HOSTS.some((h) => url.hostname.endsWith(h))) {
    event.respondWith(caches.open(TILE_CACHE).then(async (cache) => {
      const hit = await cache.match(request);
      if (hit) return hit;
      try {
        const response = await fetch(request);
        // Solo respuestas CORS válidas: las opacas ocupan muchísima cuota en Chrome.
        if (response.ok && response.type !== "opaque") { cache.put(request, response.clone()); trimTiles(); }
        return response;
      } catch {
        return Response.error();
      }
    }));
    return;
  }

  // Previsión del tiempo: siempre red (no tiene sentido mostrar datos viejos como actuales).
  if (url.hostname.includes("open-meteo.com")) return;

  // App y datos: red primero para recibir actualizaciones; caché si no hay conexión.
  const sameOrigin = url.origin === self.location.origin;
  if (sameOrigin || SHELL.includes(request.url) || url.hostname.includes("fonts.g")) {
    event.respondWith(fetch(request).then((response) => {
      if (response.ok) {
        const copy = response.clone();
        caches.open(VERSION).then((cache) => cache.put(request, copy));
      }
      return response;
    }).catch(() => caches.match(request).then((hit) => hit || caches.match("./index.html"))));
  }
});
