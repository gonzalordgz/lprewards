// Utilidades compartidas: geometría, formato y DOM.
const R = 6371000;
const rad = (d) => d * Math.PI / 180;

export function distance([la1, lo1], [la2, lo2]) {
  const a = Math.sin(rad(la2 - la1) / 2) ** 2 + Math.cos(rad(la1)) * Math.cos(rad(la2)) * Math.sin(rad(lo2 - lo1) / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(a));
}

export const flatTrack = (route) => route.track.flat();

// Puntos equiespaciados a lo largo del trazado (para perfil y control de progreso).
export function samplesAlong(route, count) {
  const points = [];
  let total = 0;
  route.track.forEach((chain) => chain.forEach((p, i) => {
    if (points.length && i > 0) total += distance(points[points.length - 1].p, p);
    points.push({ p, d: total });
  }));
  if (points.length < 2) return points.map((x) => x.p);
  const out = [];
  let j = 0;
  for (let k = 0; k < count; k++) {
    const target = total * k / (count - 1);
    while (j < points.length - 2 && points[j + 1].d < target) j++;
    const a = points[j], b = points[j + 1];
    const t = b.d > a.d ? Math.min(1, Math.max(0, (target - a.d) / (b.d - a.d))) : 0;
    out.push([a.p[0] + (b.p[0] - a.p[0]) * t, a.p[1] + (b.p[1] - a.p[1]) * t]);
  }
  return out;
}

// Distancia mínima (aprox.) de un punto a cualquier vértice del trazado.
export function distanceToRoute(point, route, stride = 1) {
  let min = Infinity;
  for (const chain of route.track) {
    for (let i = 0; i < chain.length; i += stride) {
      const d = distance(point, chain[i]);
      if (d < min) min = d;
    }
  }
  return min;
}

export function routeBounds(route) {
  let s = 90, w = 180, n = -90, e = -180;
  route.track.forEach((c) => c.forEach(([la, lo]) => {
    if (la < s) s = la; if (la > n) n = la; if (lo < w) w = lo; if (lo > e) e = lo;
  }));
  return [[s, w], [n, e]];
}

export const formatKm = (km) => `${km.toLocaleString("es-ES", { maximumFractionDigits: km < 10 ? 1 : 1 })} km`;
export const formatM = (m) => `${Math.round(m).toLocaleString("es-ES")} m`;
export const formatNumber = (n) => Math.round(n).toLocaleString("es-ES");

export function formatDuration(hours) {
  const total = Math.round(hours * 60 / 5) * 5;
  const h = Math.floor(total / 60), m = total % 60;
  if (!h) return `${m} min`;
  return m ? `${h} h ${String(m).padStart(2, "0")}` : `${h} h`;
}

export function formatClock(seconds) {
  const h = Math.floor(seconds / 3600), m = Math.floor(seconds % 3600 / 60), s = Math.floor(seconds % 60);
  return h ? `${h}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}` : `${m}:${String(s).padStart(2, "0")}`;
}

export const normalize = (text) => String(text || "").toLocaleLowerCase("es").normalize("NFD").replace(/[̀-ͯ]/g, "");

export function escapeHtml(text) {
  return String(text ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}

export const $ = (selector, root = document) => root.querySelector(selector);
export const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];

export function directionsUrl([lat, lon]) {
  return `https://www.google.com/maps/dir/?api=1&destination=${lat},${lon}`;
}

export function slugify(text) {
  return normalize(text).replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
}

export function randomCode(length = 6) {
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  const values = crypto.getRandomValues(new Uint32Array(length));
  return [...values].map((v) => alphabet[v % alphabet.length]).join("");
}
