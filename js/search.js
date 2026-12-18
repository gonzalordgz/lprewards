// Buscador global: rutas, lugares, comercios, municipios y atajos en una sola caja.
// Sin acentos, por prefijo de palabra y tolerante al orden de las palabras.
import { normalize as baseNormalize } from "./utils.js";

// Sin acentos y sin ceros a la izquierda: «PR LP 06» = «pr lp 6».
const normalize = (text) => baseNormalize(text).replace(/(^|[^0-9.])0+(?=\d)/g, "$1");

const GROUP_LIMIT = { plan: 3, atajo: 3, ruta: 6, lugar: 5, municipio: 3, comercio: 4 };
const GROUP_BOOST = { plan: 38, atajo: 40, ruta: 30, municipio: 25, lugar: 20, comercio: 10 };

export function buildIndex(entries) {
  return entries.map((e) => {
    const title = normalize(e.title);
    return { ...e, nTitle: title, words: normalize(`${e.title} ${e.keywords || ""}`).split(/[^a-z0-9ñ.]+/).filter(Boolean) };
  });
}

function scoreEntry(entry, tokens, full) {
  let score = GROUP_BOOST[entry.type] + (entry.boost || 0);
  for (const token of tokens) {
    let best = 0;
    for (const word of entry.words) {
      if (word === token) { best = 12; break; }
      if (word.startsWith(token)) best = Math.max(best, 8);
      else if (token.length > 3 && word.includes(token)) best = Math.max(best, 3);
    }
    if (!best) return 0;
    score += best;
  }
  if (entry.nTitle.startsWith(full)) score += 25;
  else if (entry.nTitle.includes(full)) score += 10;
  return score - entry.nTitle.length * .04;
}

export function search(index, query) {
  const full = normalize(query).trim();
  const tokens = full.split(/[^a-z0-9ñ.]+/).filter(Boolean);
  if (!tokens.length) return [];
  const scored = [];
  for (const entry of index) {
    const score = scoreEntry(entry, tokens, full);
    if (score > 0) scored.push({ entry, score });
  }
  scored.sort((a, b) => b.score - a.score);
  const counts = {};
  return scored.filter(({ entry }) => {
    counts[entry.type] = (counts[entry.type] || 0) + 1;
    return counts[entry.type] <= GROUP_LIMIT[entry.type];
  }).map((x) => x.entry);
}

export const GROUP_LABEL = { plan: "Planes de un día", atajo: "Ideas", ruta: "Rutas", lugar: "Lugares", municipio: "Municipios", comercio: "Comercios" };
export const GROUP_ORDER = ["plan", "atajo", "ruta", "lugar", "municipio", "comercio"];
