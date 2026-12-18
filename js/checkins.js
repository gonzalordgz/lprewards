// Puntos de sello: lugares destacados y comercios socios donde se puede "sellar el pasaporte"
// escaneando el cartel QR del sitio o estando cerca (GPS).
// PROTOTIPO: la firma del QR se calcula en el navegador. En producción el código lo emite un servidor
// (rota cada cierto tiempo) y la reclamación se valida allí junto con la posición.
import { distance, slugify, randomCode, normalize } from "./utils.js";

const SECRET = "pasos-la-palma-2026";

// Puntos y radio de detección por tipo de lugar.
const RULES = {
  mirador: { points: 15, radius: 120, prefix: "MIR" },
  volcan: { points: 25, radius: 250, prefix: "VOL" },
  cumbre: { points: 25, radius: 200, prefix: "CUM" },
  agua: { points: 20, radius: 150, prefix: "AGU" },
  playa: { points: 15, radius: 200, prefix: "PLA" },
  astro: { points: 20, radius: 150, prefix: "EST" },
  naturaleza: { points: 15, radius: 200, prefix: "NAT" },
  cultura: { points: 15, radius: 100, prefix: "CUL" },
  arqueologia: { points: 20, radius: 150, prefix: "ARQ" },
  cueva: { points: 15, radius: 120, prefix: "CUE" },
  faro: { points: 15, radius: 150, prefix: "FAR" },
  info: { points: 10, radius: 100, prefix: "INF" },
  refugio: { points: 15, radius: 120, prefix: "REF" },
  socio: { points: 10, radius: 60, prefix: "SOC" }
};

// FNV-1a de 32 bits: suficiente para un prototipo (no es criptográfico).
function hash(text) {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h;
}

export const signature = (id) => hash(`${SECRET}|${id}`).toString(36).toUpperCase().padStart(6, "0").slice(-5);

export function buildCheckpoints(places, partners, isMajor) {
  const used = new Set();
  const uniqueId = (base) => {
    let id = base, n = 2;
    while (used.has(id)) id = `${base}-${n++}`;
    used.add(id);
    return id;
  };
  const list = places.filter((p) => isMajor(p) && RULES[p.cat]).map((p) => {
    const rule = RULES[p.cat];
    const bonus = p.cat === "cumbre" && p.ele >= 2000 ? 15 : 0;
    const id = uniqueId(`${p.cat}-${slugify(p.name)}`);
    return { id, kind: "lugar", cat: p.cat, name: p.name, municipality: p.municipality, lat: p.lat, lon: p.lon, placeId: p.id, points: rule.points + bonus, radius: rule.radius, code: `${rule.prefix}-${signature(id)}` };
  });
  partners.forEach((o) => {
    const id = uniqueId(`socio-${o.id}`);
    list.push({ id, kind: "socio", cat: "socio", name: o.partner, municipality: o.municipality, lat: o.at[0], lon: o.at[1], offerId: o.id, icon: o.icon, points: RULES.socio.points, radius: RULES.socio.radius, code: `SOC-${signature(id)}` });
  });
  return list;
}

// Texto que codifica el cartel QR: un enlace normal que abre Pasos y sella.
export function qrPayload(checkpoint, base = location.origin + location.pathname) {
  return `${base}#sello=${checkpoint.id}.${signature(checkpoint.id)}`;
}

// Acepta un enlace de cartel, el texto "sello=…" o el código corto impreso (MIR-4K2QZ).
export function parseStampInput(text, checkpoints) {
  const raw = String(text || "").trim();
  const link = raw.match(/sello=([a-z0-9-]+)\.([A-Z0-9]{5})/i);
  if (link) {
    const cp = checkpoints.find((c) => c.id === link[1]);
    return cp && signature(cp.id) === link[2].toUpperCase() ? cp : null;
  }
  const code = normalize(raw).replace(/[^a-z0-9]/g, "").toUpperCase();
  if (code.length < 6) return null;
  return checkpoints.find((c) => c.code.replace("-", "") === code) || null;
}

// Código de referencia que queda en el historial (y que un comercio o un servidor podría verificar).
export function referenceCode(checkpoint, method) {
  const d = new Date();
  const day = `${String(d.getDate()).padStart(2, "0")}${String(d.getMonth() + 1).padStart(2, "0")}`;
  return `PAS-${checkpoint.code.slice(0, 3)}${day}-${method === "qr" ? "Q" : method === "gps" ? "G" : "D"}${randomCode(4)}`;
}

// Puntos de sello en radio a partir de una posición (precisión en metros).
export function checkpointsInRange(point, accuracy, checkpoints) {
  const tolerance = Math.min(accuracy || 0, 80) * .5;
  return checkpoints
    .map((cp) => ({ cp, d: distance(point, [cp.lat, cp.lon]) }))
    .filter(({ cp, d }) => d - tolerance <= cp.radius)
    .sort((a, b) => a.d - b.d);
}

export function nearestCheckpoints(point, checkpoints, count = 5) {
  return checkpoints.map((cp) => ({ cp, d: distance(point, [cp.lat, cp.lon]) })).sort((a, b) => a.d - b.d).slice(0, count);
}

export const MAX_ACCURACY = 150;
