// Motor de recompensas: puntos, niveles, insignias, cupones. Se guarda en este dispositivo.
// En producción esto debe validarse en un servidor (ver README).
import { randomCode } from "./utils.js";

const KEY = "pasos:v2";
const DIFFICULTY_FACTOR = { Baja: 1, Media: 1.25, Alta: 1.6, Extrema: 2 };

export const SHARE_POINTS = 25;
export const REFERRAL_POINTS = 50;

const defaults = () => ({
  name: "",
  points: 0,
  earned: 0,
  completions: [],
  coupons: [],
  shares: {},
  referralCode: randomCode(6),
  referredBy: null,
  partnerRequests: [],
  favorites: [],
  stamps: [],
  passports: {},
  planVisits: {}
});

let state = load();
const listeners = new Set();

function load() {
  try {
    const saved = JSON.parse(localStorage.getItem(KEY));
    return saved ? { ...defaults(), ...saved } : defaults();
  } catch {
    return defaults();
  }
}

function save() {
  try { localStorage.setItem(KEY, JSON.stringify(state)); } catch { /* almacenamiento lleno o bloqueado */ }
  listeners.forEach((fn) => fn(state));
}

export const getState = () => state;
export const onChange = (fn) => listeners.add(fn);
export function update(mutator) { mutator(state); save(); }
export function resetAll() { state = defaults(); save(); }

// ---------- cálculo por ruta ----------
export function estimateHours(route) {
  if (route.activity === "carretera") return route.km / 22 + route.up / 750;
  if (route.activity === "btt") return route.km / 11 + route.up / 450;
  const h = route.km / 4;
  const v = route.up / 400 + route.down / 600;
  return Math.max(h, v) + Math.min(h, v) / 2;
}

export function routePoints(route) {
  const factor = DIFFICULTY_FACTOR[route.difficulty] || 1.2;
  const perKm = route.activity === "caminar" ? 10 : route.activity === "btt" ? 5 : 2.5;
  const raw = (route.km * perKm + route.up / 10) * factor;
  return Math.max(20, Math.round(raw / 5) * 5);
}

// ---------- niveles ----------
export const LEVELS = [
  { name: "Visitante", min: 0 },
  { name: "Caminante", min: 200 },
  { name: "Explorador", min: 600 },
  { name: "Montañero", min: 1500 },
  { name: "Cumbrero", min: 3000 },
  { name: "Benahoarita", min: 6000 }
];

export function levelInfo(earned = state.earned) {
  let index = 0;
  LEVELS.forEach((level, i) => { if (earned >= level.min) index = i; });
  const current = LEVELS[index];
  const next = LEVELS[index + 1];
  const progress = next ? (earned - current.min) / (next.min - current.min) : 1;
  return { index, current, next, progress, toNext: next ? next.min - earned : 0 };
}

// ---------- insignias ----------
const done = (ids) => ids.filter((id) => state.completions.some((c) => c.routeId === id)).length;

export function badgeDefinitions(routes) {
  const completedRoutes = () => state.completions.map((c) => routes.find((r) => r.id === c.routeId)).filter(Boolean);
  const uniqueRoutes = () => [...new Map(completedRoutes().map((r) => [r.id, r])).values()];
  const totalKm = () => completedRoutes().reduce((s, r) => s + r.km, 0);
  const totalUp = () => completedRoutes().reduce((s, r) => s + r.up, 0);
  const byId = (prefix) => routes.filter((r) => r.id.startsWith(prefix)).map((r) => r.id);
  const gr130 = byId("gr130-").filter((id) => /^gr130-\d$/.test(id));
  const gr131 = byId("gr131-");
  const cima = byId("cima-");
  const btt = byId("btt-");
  const count = (list) => ({ value: done(list), goal: list.length });
  return [
    { id: "first", icon: "👣", name: "Primer paso", desc: "Completa tu primera ruta.", progress: () => ({ value: Math.min(1, state.completions.length), goal: 1 }) },
    { id: "laurisilva", icon: "🌿", name: "Guardián de la laurisilva", desc: "Cubo de La Galga, Marcos y Cordero o Los Tilos.", progress: () => ({ value: Math.min(1, done(["pr-5-1", "pr-6", "pr-7-1"])), goal: 1 }) },
    { id: "volcanes", icon: "🌋", name: "Ruta de los Volcanes", desc: "Recorre la GR 131 Etapa 3 por Cumbre Vieja.", progress: () => ({ value: done(["gr131-3"]), goal: 1 }) },
    { id: "caldera", icon: "⛰️", name: "Corazón de la Caldera", desc: "Una ruta al interior o borde de la Caldera de Taburiente.", progress: () => ({ value: Math.min(1, done(["pr-13", "pr-13-1", "pr-13-3"])), goal: 1 }) },
    { id: "techo", icon: "🏔️", name: "Techo de La Palma", desc: "Completa una ruta que supere los 2.300 m de altitud.", progress: () => ({ value: Math.min(1, uniqueRoutes().filter((r) => r.maxEle >= 2300).length), goal: 1 }) },
    { id: "costa", icon: "🌊", name: "Camino Real de la Costa", desc: "Las 8 etapas de la GR 130 alrededor de la isla.", progress: () => count(gr130) },
    { id: "cumbres", icon: "🧭", name: "Travesía de cumbres", desc: "Las 3 etapas de la GR 131.", progress: () => count(gr131) },
    { id: "roque", icon: "🚴", name: "Escalador del Roque", desc: "Sube al Roque de Los Muchachos en bici (CIMA SC05).", progress: () => ({ value: Math.min(1, done(cima.filter((id) => id.includes("sc05")))), goal: 1 }) },
    { id: "cima", icon: "🏆", name: "Reto CIMA La Palma", desc: "Todas las vertientes CIMA de la isla.", progress: () => count(cima) },
    { id: "btt", icon: "🚵", name: "Rey de las pistas", desc: "Completa 3 rutas de la red BTT de El Pilar.", progress: () => ({ value: Math.min(3, done(btt)), goal: 3 }) },
    { id: "vuelta", icon: "🔄", name: "Vuelta a La Palma", desc: "La vuelta a la isla en bici de carretera.", progress: () => ({ value: done(["vuelta-isla"]), goal: 1 }) },
    { id: "km100", icon: "📏", name: "100 km en La Palma", desc: "Acumula 100 km de rutas completadas.", progress: () => ({ value: Math.min(100, Math.round(totalKm())), goal: 100 }) },
    { id: "up5000", icon: "📈", name: "5.000 m de desnivel", desc: "Acumula 5.000 m de desnivel positivo.", progress: () => ({ value: Math.min(5000, Math.round(totalUp())), goal: 5000 }) },
    { id: "municipios", icon: "🗺️", name: "Isla Bonita", desc: "Rutas que empiezan en 7 municipios distintos.", progress: () => ({ value: Math.min(7, new Set(uniqueRoutes().map((r) => r.municipality)).size), goal: 7 }) },
    { id: "sellos5", icon: "🏅", name: "Pasaporte en marcha", desc: "Consigue 5 sellos en miradores, volcanes o comercios.", progress: () => ({ value: Math.min(5, state.stamps.length), goal: 5 }) },
    { id: "sellos25", icon: "📒", name: "Coleccionista de la isla", desc: "Reúne 25 sellos de lugares distintos.", progress: () => ({ value: Math.min(25, state.stamps.length), goal: 25 }) },
    { id: "social", icon: "📣", name: "Embajador de La Palma", desc: "Comparte 3 rutas en redes sociales.", progress: () => ({ value: Math.min(3, Object.keys(state.shares).length), goal: 3 }) }
  ];
}

export function earnedBadges(routes) {
  return badgeDefinitions(routes).filter((b) => {
    const { value, goal } = b.progress();
    return value >= goal;
  }).map((b) => b.id);
}

// ---------- completar ruta ----------
export function completeRoute(route, { verified, demo = false, durationSec, movedMeters }, routes) {
  const before = new Set(earnedBadges(routes));
  const firstTime = !state.completions.some((c) => c.routeId === route.id);
  // Repetir una ruta da la mitad de puntos (evita farmear la misma ruta).
  const base = routePoints(route);
  const points = verified ? (firstTime ? base : Math.round(base / 2 / 5) * 5) : 0;
  update((s) => {
    s.completions.push({ routeId: route.id, date: new Date().toISOString(), verified, demo, durationSec, movedMeters: Math.round(movedMeters), points });
    s.points += points;
    s.earned += points;
  });
  const after = earnedBadges(routes);
  return { points, firstTime, newBadges: after.filter((id) => !before.has(id)) };
}

// ---------- sellos (check-in por QR o GPS) ----------
export const hasStamp = (checkpointId) => state.stamps.some((s) => s.checkpointId === checkpointId);
export const stampFor = (checkpointId) => state.stamps.find((s) => s.checkpointId === checkpointId);

// Cada lugar sella una sola vez. Devuelve el sello con su código de referencia.
export function claimStamp(checkpoint, { method, demo = false, reference }, routes) {
  const existing = stampFor(checkpoint.id);
  if (existing) return { stamp: existing, points: 0, already: true, newBadges: [] };
  const before = new Set(earnedBadges(routes));
  const points = checkpoint.points;
  const stamp = { checkpointId: checkpoint.id, name: checkpoint.name, method, demo, reference, points, date: new Date().toISOString() };
  update((s) => { s.stamps.push(stamp); s.points += points; s.earned += points; });
  const after = earnedBadges(routes);
  return { stamp, points, already: false, newBadges: after.filter((id) => !before.has(id)) };
}

export const isCompleted = (routeId) => state.completions.some((c) => c.routeId === routeId);

// Puntos por compartir: una vez por ruta completada.
export function rewardShare(routeId) {
  if (!routeId || !isCompleted(routeId) || state.shares[routeId]) return 0;
  update((s) => { s.shares[routeId] = new Date().toISOString(); s.points += SHARE_POINTS; s.earned += SHARE_POINTS; });
  return SHARE_POINTS;
}

export function applyReferral(code) {
  if (!code || state.referredBy || code === state.referralCode) return false;
  update((s) => { s.referredBy = code; s.points += REFERRAL_POINTS; s.earned += REFERRAL_POINTS; });
  return true;
}

// ---------- comercios socios (EJEMPLO) ----------
// Ofertas de demostración para validar la idea. Ningún comercio real ha firmado acuerdo.
export const PARTNER_OFFERS = [
  { id: "cafe-barraquito", partner: "Café del Camino", kind: "cafe", municipality: "El Paso", at: [28.6545, -17.8803], title: "Barraquito + dulce de almendra", detail: "Gratis al terminar cualquier ruta de Cumbre Vieja.", cost: 120, icon: "☕" },
  { id: "menu-mazo", partner: "Casa de Comidas La Ladera", kind: "restaurante", municipality: "Villa de Mazo", at: [28.6085, -17.7780], title: "10 % en el menú del día", detail: "Cocina palmera de temporada.", cost: 250, icon: "🍲" },
  { id: "vino-fuencaliente", partner: "Bodega Malpaís", kind: "bodega", municipality: "Fuencaliente de La Palma", at: [28.4935, -17.8430], title: "Cata de vino volcánico 2×1", detail: "Ideal tras la Ruta de los Volcanes.", cost: 400, icon: "🍷" },
  { id: "helado-llanos", partner: "Heladería Aridane", kind: "heladeria", municipality: "Los Llanos de Aridane", at: [28.6580, -17.9165], title: "Helado artesano de gofio", detail: "Una bola extra en cualquier tarrina.", cost: 90, icon: "🍦" },
  { id: "bici-revision", partner: "Taller Cumbre Bikes", kind: "bici", municipality: "Breña Baja", at: [28.6620, -17.7690], title: "Revisión básica de bici gratis", detail: "Para quien complete una ruta de carretera o BTT.", cost: 350, icon: "🔧", activity: ["carretera", "btt"] },
  { id: "tienda-montana", partner: "Senda Outdoor", kind: "montana", municipality: "Santa Cruz de La Palma", at: [28.6830, -17.7660], title: "15 % en material de montaña", detail: "Bastones, mochilas y frontales.", cost: 500, icon: "🎒" },
  { id: "queso-garafia", partner: "Quesería Llano Negro", kind: "tienda", municipality: "Garafía", at: [28.7940, -17.9420], title: "Degustación de queso palmero", detail: "Queso ahumado de cabra con mojo.", cost: 150, icon: "🧀" },
  { id: "artesania-brena", partner: "Artesanía Las Breñas", kind: "tienda", municipality: "Breña Alta", at: [28.6530, -17.7860], title: "5 % en artesanía local", detail: "Bordados, cerámica y productos de la tierra.", cost: 200, icon: "🎁" }
];

export function redeemOffer(offer) {
  if (state.points < offer.cost) return null;
  const coupon = newCoupon(offer.id);
  update((s) => { s.points -= offer.cost; s.coupons.unshift(coupon); });
  return coupon;
}

const newCoupon = (offerId, gift = false) => ({ id: randomCode(10), offerId, code: `LP-${randomCode(4)}-${randomCode(4)}`, createdAt: new Date().toISOString(), activatedAt: null, used: false, gift });

// ---------- pasaportes por niveles ----------
export const passportClaimed = (id) => state.passports[id] || null;

// Premio al completar todas las rutas de un pasaporte: puntos extra + cupón regalo.
export function claimPassport(passport, routes) {
  if (state.passports[passport.id]) return null;
  const before = new Set(earnedBadges(routes));
  const coupon = passport.offer ? newCoupon(passport.offer, true) : null;
  update((s) => {
    s.passports[passport.id] = new Date().toISOString();
    s.points += passport.bonus;
    s.earned += passport.bonus;
    if (coupon) s.coupons.unshift(coupon);
  });
  const after = earnedBadges(routes);
  return { coupon, points: passport.bonus, newBadges: after.filter((id) => !before.has(id)) };
}

// ---------- planes de un día: visitas a cada parada ----------
export const planVisit = (planId, key) => state.planVisits[planId]?.[key] || null;

export function recordPlanVisit(planId, key, { method, demo = false, reference, points = 0 }) {
  if (planVisit(planId, key)) return { visit: planVisit(planId, key), points: 0, already: true };
  const visit = { method, demo, reference, points, date: new Date().toISOString() };
  update((s) => {
    s.planVisits[planId] = { ...(s.planVisits[planId] || {}), [key]: visit };
    s.points += points;
    s.earned += points;
  });
  return { visit, points, already: false };
}

export const COUPON_WINDOW_MIN = 15;
export function activateCoupon(couponId) {
  update((s) => {
    const coupon = s.coupons.find((c) => c.id === couponId);
    if (coupon && !coupon.activatedAt) coupon.activatedAt = new Date().toISOString();
  });
}

export function couponStatus(coupon) {
  if (coupon.used) return { state: "used" };
  if (!coupon.activatedAt) return { state: "ready" };
  const left = COUPON_WINDOW_MIN * 60 - (Date.now() - new Date(coupon.activatedAt).getTime()) / 1000;
  return left > 0 ? { state: "active", left } : { state: "expired" };
}

export function toggleFavorite(routeId) {
  update((s) => {
    s.favorites = s.favorites.includes(routeId) ? s.favorites.filter((id) => id !== routeId) : [...s.favorites, routeId];
  });
  return state.favorites.includes(routeId);
}
