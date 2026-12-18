import {
  $, $$, distance, distanceToRoute, samplesAlong, routeBounds, formatKm, formatM, formatNumber,
  formatDuration, formatClock, normalize, escapeHtml, directionsUrl, slugify
} from "./utils.js";
import * as rewards from "./rewards.js";
import { FORMATS, drawCard, canvasToFile, caption, shareLink, networkUrl } from "./share.js";
import { RouteTracker } from "./tracking.js";
import * as checkins from "./checkins.js";
import { drawQR, qrMatrix, paintQR, QRScanner, decodeImageFile } from "./qr.js";
import { buildIndex, search, GROUP_LABEL, GROUP_ORDER } from "./search.js";

const DATA = window.PASOS_DATA || { routes: [], places: [], businesses: [], sources: [] };
const ROUTES = DATA.routes;
// Algunos nombres de OpenStreetMap vienen en alemán.
ROUTES.forEach((r) => { r.name = r.name.replace(/\bNach Wanderweg\b/g, "hacia").replace(/\bWanderweg\b/g, "sendero"); });
const PLACES = DATA.places.map((p, i) => ({ ...p, id: `p${i}` }));
const BUSINESSES = DATA.businesses.map((b, i) => ({ ...b, id: `b${i}` }));
const ISLAND_BOUNDS = [[28.45, -18.01], [28.86, -17.72]];
const MINOR_ZOOM = 13;
// Lugares destacados (siempre visibles) frente a los secundarios (al acercar el mapa).
const isMajorPlace = (p) => (p.src.startsWith("Cabildo") && !["recreativa", "acampada", "avituallamiento"].includes(p.cat)) || Boolean(p.url) || (p.cat === "cumbre" && p.ele >= 2000) || ["faro", "info"].includes(p.cat);

const ACTIVITY = {
  caminar: { label: "Senderismo", short: "A pie", icon: "🥾" },
  carretera: { label: "Bici de carretera", short: "Carretera", icon: "🚴" },
  btt: { label: "BTT", short: "BTT", icon: "🚵" }
};
const NETWORK_COLOR = { GR: "#d03a2f", PR: "#e3a51a", SL: "#3f9a4a", Local: "#6f8f63" };
const ACTIVITY_COLOR = { carretera: "#2f6fd6", btt: "#8a4fd0" };
const FEATURED = ["gr131-3", "pr-5-1", "pr-6", "pr-13", "gr131-2", "pr-13-3", "osm-18990326", "pr-11", "pr-14-1", "gr130-1", "pr-2-3", "pr-13-1",
  "cima-sc05-1", "cima-sc05-2", "vuelta-isla", "cima-sc10-1", "ciclo-sur", "norte-tilos", "subida-time", "btt-3", "btt-2", "btt-4", "btt-7", "btt-5"];

const PLACE_CATS = {
  mirador: { label: "Miradores", icon: "🔭" },
  volcan: { label: "Volcanes", icon: "🌋" },
  cumbre: { label: "Cumbres", icon: "⛰️" },
  agua: { label: "Cascadas y fuentes", icon: "💧" },
  playa: { label: "Playas y charcos", icon: "🏖️" },
  astro: { label: "Cielo y astronomía", icon: "✨" },
  naturaleza: { label: "Naturaleza", icon: "🌿" },
  cueva: { label: "Cuevas", icon: "🕳️" },
  arqueologia: { label: "Arqueología", icon: "🪨" },
  cultura: { label: "Cultura", icon: "🏛️" },
  faro: { label: "Faros", icon: "🗼" },
  info: { label: "Centros de visitantes", icon: "ℹ️" },
  recreativa: { label: "Áreas recreativas", icon: "🧺" },
  acampada: { label: "Acampada", icon: "⛺" },
  refugio: { label: "Refugios", icon: "🛖" },
  avituallamiento: { label: "Avituallamiento ciclista", icon: "🚰" }
};
const BIZ_KINDS = {
  restaurante: { label: "Restaurantes", icon: "🍽️" },
  cafe: { label: "Cafés", icon: "☕" },
  bar: { label: "Bares", icon: "🍺" },
  bodega: { label: "Bodegas y vino", icon: "🍷" },
  dulceria: { label: "Dulcerías y panaderías", icon: "🥐" },
  heladeria: { label: "Heladerías", icon: "🍦" },
  tienda: { label: "Tiendas y productos", icon: "🛍️" },
  bici: { label: "Tiendas de bici", icon: "🔧" },
  montana: { label: "Material de montaña", icon: "🎒" }
};
// Rutas aptas para ir con niños: cortas, poco desnivel, sin avisos y dentro de la red 2026.
const isFamily = (r) => r.activity === "caminar" && r.km <= 7 && r.up <= 350 && ["Baja", "Media"].includes(r.difficulty) && !r.guided && !r.status && r.network2026 !== false;
const textOf = (r) => normalize(`${r.name} ${r.highlight || ""} ${r.code}`);

// Ideas rápidas de la portada: filtran rutas o lugares con un solo toque.
const PRESETS = {
  planes: { icon: "🗓️", label: "Planes de un día", hint: "Todo organizado", plans: true, keywords: "plan planes dia itinerario excursion organizado escapada comer" },
  familia: { icon: "👨‍👩‍👧", label: "En familia", hint: "Fáciles y cortas", activity: "caminar", test: isFamily, keywords: "familia niños ninos crios peques facil faciles carrito" },
  paseos: { icon: "🌼", label: "Paseos cortos", hint: "Hasta 5 km", tile: false, activity: "caminar", test: (r) => r.km <= 5 && ["Baja", "Media"].includes(r.difficulty), keywords: "paseo corto corta sencillo" },
  top: { icon: "⭐", label: "Imprescindibles", hint: "Top oficial 2026", activity: "caminar", test: (r) => Boolean(r.tops), keywords: "top mejores imprescindible famosas recomendadas" },
  volcanes: { icon: "🌋", label: "Volcanes", hint: "Lava y cráteres", activity: "caminar", test: (r) => /volcan|cumbre vieja|teneguia|san antonio|tajogaite|lava|malpais|crater|hoyo negro|deseada/.test(textOf(r)), keywords: "volcan volcanes lava crater erupcion" },
  bosque: { icon: "🌳", label: "Bosques mágicos", hint: "Laurisilva y pinar", activity: "caminar", test: (r) => /tilos|galga|marcos|cordero|cubo|faya|laurisilva|bosque|monte|pinar|nacientes/.test(textOf(r)), keywords: "bosque laurisilva arboles pinar sombra" },
  agua: { icon: "💧", label: "Cascadas", hint: "Agua y nacientes", activity: "caminar", test: (r) => /cascada|nacientes|marcos|cordero|agua|fuente|colores|barranco/.test(textOf(r)), keywords: "cascada cascadas agua fuente nacientes" },
  miradores: { icon: "🔭", label: "Miradores", hint: "Las mejores vistas", place: "mirador", keywords: "mirador miradores vistas" },
  playas: { icon: "🏖️", label: "Playas y charcos", hint: "Baño y mar", place: "playa", keywords: "playa playas charco piscina natural bano mar" },
  estrellas: { icon: "✨", label: "Ver estrellas", hint: "Cielo Starlight", place: "astro", keywords: "estrellas astronomia cielo noche starlight" },
  carretera: { icon: "🚴", label: "Bici de carretera", hint: "Puertos y vueltas", activity: "carretera", test: () => true, keywords: "bici bicicleta ciclismo carretera puerto" },
  btt: { icon: "🚵", label: "Bici de montaña", hint: "Pistas BTT", activity: "btt", test: () => true, keywords: "btt mtb bici montana pistas enduro" },
  cerca: { icon: "📍", label: "Cerca de mí", hint: "Usa tu ubicación", near: true, keywords: "cerca cercanas ubicacion aqui" }
};
const PLACE_SINGULAR = { mirador: "Mirador", volcan: "Volcán", cumbre: "Cumbre", agua: "Agua", playa: "Playa", astro: "Mirador de estrellas", naturaleza: "Naturaleza", cueva: "Cueva", arqueologia: "Arqueología", cultura: "Cultura", faro: "Faro", info: "Centro de visitantes", recreativa: "Área recreativa", acampada: "Zona de acampada", refugio: "Refugio", avituallamiento: "Avituallamiento" };
const STAMP_CATS = { mirador: "Miradores", volcan: "Volcanes", cumbre: "Cumbres", agua: "Agua", playa: "Playas", astro: "Estrellas", naturaleza: "Naturaleza", cultura: "Cultura", arqueologia: "Arqueología", cueva: "Cuevas", faro: "Faros", info: "Centros", refugio: "Refugios", socio: "Comercios" };

const TOP_TYPE = { circular: "circular", ida: "solo ida", "ida-vuelta": "ida y vuelta" };
const WEATHER = {
  0: ["☀️", "Despejado"], 1: ["🌤️", "Casi despejado"], 2: ["⛅", "Nubes y claros"], 3: ["☁️", "Nublado"],
  45: ["🌫️", "Niebla"], 48: ["🌫️", "Niebla"], 51: ["🌦️", "Llovizna"], 53: ["🌦️", "Llovizna"], 55: ["🌧️", "Llovizna intensa"],
  61: ["🌧️", "Lluvia débil"], 63: ["🌧️", "Lluvia"], 65: ["🌧️", "Lluvia fuerte"], 71: ["🌨️", "Nieve"], 73: ["🌨️", "Nieve"], 75: ["❄️", "Nevada"],
  80: ["🌦️", "Chubascos"], 81: ["🌧️", "Chubascos"], 82: ["⛈️", "Chubascos fuertes"], 95: ["⛈️", "Tormenta"], 96: ["⛈️", "Tormenta"], 99: ["⛈️", "Tormenta"]
};

const CHECKPOINTS = checkins.buildCheckpoints(PLACES, rewards.PARTNER_OFFERS, isMajorPlace);
const checkpointByPlace = new Map(CHECKPOINTS.filter((c) => c.placeId).map((c) => [c.placeId, c]));
const checkpointById = (id) => CHECKPOINTS.find((c) => c.id === id);
const cpIcon = (cp) => cp.icon || (PLACE_CATS[cp.cat] || {}).icon || "📍";

const ui = {
  preset: null,
  family: false,
  stampCat: "",
  stampLimit: 12,
  explorerWatch: null,
  position: null,
  dismissed: new Set(),
  scanner: null,
  posterCp: null,
  searchActive: -1,
  activity: "caminar",
  difficulty: "Todas",
  topOnly: false,
  search: "",
  municipality: "",
  length: "",
  sort: "featured",
  selected: null,
  userLocation: null,
  placeCat: "",
  placeSearch: "",
  placeLimit: 12,
  bizKind: "",
  bizSearch: "",
  bizMunicipality: "",
  bizOnTrail: false,
  bizLimit: 12,
  tracker: null,
  share: { route: null, format: "post", photo: null, photoUrl: null }
};

let map, baseLayers = {}, currentBase, waymarkedLayer;
const routeLayers = { caminar: null, carretera: null, btt: null };
const routeLines = new Map();
let placeLayer, placeMinorLayer, businessLayer, selectionLayer, userLayer, hoverMarker, trackingLayer;
const placeMarkers = new Map();
let toastTimer, deferredInstall;

// ---------- helpers ----------
function showToast(message, ms = 3200) {
  const toast = $("#toast");
  toast.textContent = message;
  toast.classList.add("visible");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toast.classList.remove("visible"), ms);
}

const routeColor = (route) => route.activity === "caminar" ? NETWORK_COLOR[route.network] || NETWORK_COLOR.Local : ACTIVITY_COLOR[route.activity];
const routeById = (id) => ROUTES.find((r) => r.id === id);
const difficultyClass = (d) => ({ Baja: "easy", Media: "moderate", Alta: "hard", Extrema: "extreme" }[d] || "moderate");

function formatTrailCode(code) {
  if (!code) return "";
  let m = code.match(/^GR(13\d)(\d)$/);
  if (m) return `GR ${m[1]} E${m[2]}`;
  m = code.match(/^PRLP(\d\d)(\d)0$/);
  if (m) return `PR LP ${m[1]}${m[2] !== "0" ? "." + m[2] : ""}`;
  m = code.match(/^GR(\d+)/);
  return m ? code : code.replace(/^PRLP/, "PR LP ");
}

async function copyText(text, okMessage) {
  try {
    await navigator.clipboard.writeText(text);
    showToast(okMessage);
  } catch {
    showToast("No se pudo copiar automáticamente");
  }
}

function openModal(id) {
  const modal = $(`#${id}`);
  modal.hidden = false;
  document.body.classList.add("modal-open");
  modal.dataset.returnFocus = document.activeElement?.id || "";
  setTimeout(() => modal.querySelector("[data-close].modal-close, button")?.focus(), 30);
}
function closeModal(modal) {
  if (modal.hidden) return;
  modal.hidden = true;
  if (modal.id === "scanModal") ui.scanner?.stop();
  if (!$$(".modal:not([hidden])").length) document.body.classList.remove("modal-open");
  const back = modal.dataset.returnFocus ? document.getElementById(modal.dataset.returnFocus) : null;
  if (back) back.focus();
}
function showGeneric({ eyebrow = "", title, html }) {
  $("#genericEyebrow").textContent = eyebrow;
  $("#genericTitle").textContent = title;
  $("#genericBody").innerHTML = html;
  openModal("genericModal");
}

// ---------- cifras ----------
function renderStats() {
  const walk = ROUTES.filter((r) => r.activity === "caminar");
  const bike = ROUTES.filter((r) => r.activity !== "caminar");
  const km = walk.reduce((s, r) => s + r.km, 0);
  const items = [
    [walk.length, "senderos con trazado"],
    [formatNumber(km), "km a pie"],
    [bike.length, "rutas en bici"],
    [PLACES.filter((p) => p.cat === "mirador").length, "miradores"],
    [PLACES.length, "lugares en el mapa"],
    [BUSINESSES.length, "comercios locales"]
  ];
  $("#statsBand").innerHTML = items.map(([n, l]) => `<div><strong>${n}</strong><span>${l}</span></div>`).join("");
  $$(".activity-tab").forEach((tab) => {
    tab.querySelector("b").textContent = ROUTES.filter((r) => r.activity === tab.dataset.activity).length;
  });
}

// ---------- mapa ----------
function initMap() {
  if (location.protocol === "file:") {
    $("#map").innerHTML = `<div class="map-access-help" role="status"><strong>Abre Pasos desde el servidor local para ver el mapa.</strong><span>Ejecuta <b>start.bat</b> en la carpeta del proyecto; se abrirá la dirección correcta.</span></div>`;
    return;
  }
  if (!window.L) {
    $("#map").innerHTML = '<p class="map-error">No se pudo cargar el mapa. Comprueba tu conexión.</p>';
    return;
  }
  map = L.map("map", { preferCanvas: true, zoomControl: false, scrollWheelZoom: true, minZoom: 9, maxBounds: [[28.2, -18.3], [29.1, -17.4]] })
    .fitBounds(ISLAND_BOUNDS);
  L.control.zoom({ position: "bottomright" }).addTo(map);
  L.control.scale({ imperial: false, position: "bottomleft" }).addTo(map);

  baseLayers.relieve = L.tileLayer("https://{s}.tile.opentopomap.org/{z}/{x}/{y}.png", {
    maxZoom: 17, subdomains: "abc", crossOrigin: true,
    attribution: 'Mapa: &copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>, SRTM | Estilo: &copy; <a href="https://opentopomap.org">OpenTopoMap</a> (CC-BY-SA)'
  });
  baseLayers.satelite = L.tileLayer("https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}", {
    maxZoom: 19, crossOrigin: true, attribution: "Imágenes &copy; Esri, Maxar, Earthstar Geographics"
  });
  baseLayers.callejero = L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
    maxZoom: 19, crossOrigin: true, attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
  });
  waymarkedLayer = L.tileLayer("https://tile.waymarkedtrails.org/hiking/{z}/{x}/{y}.png", {
    maxZoom: 18, opacity: .8, crossOrigin: true, attribution: 'Caminos: <a href="https://hiking.waymarkedtrails.org">Waymarked Trails</a>'
  });
  setBasemap("relieve");

  map.createPane("routesPane").style.zIndex = 410;
  map.createPane("selectedPane").style.zIndex = 450;

  Object.keys(routeLayers).forEach((activity) => {
    routeLayers[activity] = L.layerGroup(ROUTES.filter((r) => r.activity === activity).map((route) => {
      const line = L.polyline(route.track, {
        pane: "routesPane", color: routeColor(route), weight: route.activity === "caminar" ? 3 : 3.5, opacity: .85,
        dashArray: route.activity === "btt" ? "6 6" : null
      });
      line.bindTooltip(`${route.code ? route.code + " · " : ""}${escapeHtml(route.name)}`, { sticky: true, className: "route-tooltip" });
      line.on("click", () => openRoute(route.id));
      routeLines.set(route.id, line);
      return line;
    })).addTo(map);
  });

  const placeMarker = (place) => {
    const cat = PLACE_CATS[place.cat] || { icon: "📍", label: "Lugar" };
    const cp = checkpointByPlace.get(place.id);
    const marker = L.marker([place.lat, place.lon], {
      icon: L.divIcon({ className: "poi-icon", html: `<span class="poi-pin poi-${place.cat}${cp ? " stamp" : ""}" data-cp="${cp?.id || ""}">${cat.icon}</span>`, iconSize: [26, 26], iconAnchor: [13, 13] }),
      title: place.name, riseOnHover: true
    });
    marker.bindPopup(() => placePopup(place), { maxWidth: 260 });
    placeMarkers.set(place.id, marker);
    return marker;
  };
  placeLayer = L.layerGroup(PLACES.filter(isMajorPlace).map(placeMarker)).addTo(map);
  placeMinorLayer = L.layerGroup(PLACES.filter((p) => !isMajorPlace(p)).map(placeMarker));
  map.on("zoomend", syncZoomLayers);
  map.on("layeradd", queueStampSync);
  syncZoomLayers();

  const partnerMarkers = rewards.PARTNER_OFFERS.map((offer) => {
    const cp = CHECKPOINTS.find((c) => c.offerId === offer.id);
    return L.marker(offer.at, {
      icon: L.divIcon({ className: "poi-icon", html: `<span class="poi-pin partner-pin stamp" data-cp="${cp.id}">${offer.icon}</span>`, iconSize: [28, 28], iconAnchor: [14, 14] }),
      title: offer.partner
    }).bindPopup(() => `<div class="popup"><span class="popup-tag">Socio de ejemplo</span><strong>${escapeHtml(offer.partner)}</strong><small>${escapeHtml(offer.municipality)}</small><p>${escapeHtml(offer.title)} · ${offer.cost} pts</p>${stampPopupLine(cp)}<div class="popup-links"><a href="#recompensas">Ver premios</a></div></div>`, { maxWidth: 260 });
  });
  businessLayer = L.layerGroup([
    ...BUSINESSES.map((b) => L.circleMarker([b.lat, b.lon], {
      radius: 5, weight: 1.5, color: "#fff", fillColor: b.onTrail ? "#b9652e" : "#c98a3f", fillOpacity: .95
    }).bindPopup(() => businessPopup(b), { maxWidth: 250 })),
    ...partnerMarkers
  ]);

  selectionLayer = L.layerGroup().addTo(map);
  userLayer = L.layerGroup().addTo(map);
  trackingLayer = L.layerGroup().addTo(map);

  // El contenedor termina de dimensionarse tras el primer render: reajustar la vista a la isla.
  setTimeout(() => { map.invalidateSize(); if (!ui.selected) map.fitBounds(ISLAND_BOUNDS); }, 200);
  window.addEventListener("resize", () => map.invalidateSize());
}

function syncZoomLayers() {
  const zoom = map.getZoom();
  map.getContainer().classList.toggle("zoom-far", zoom < 12);
  const placesOn = $('.overlay-chip[data-overlay="lugares"]').classList.contains("active");
  if (placesOn && zoom >= MINOR_ZOOM) placeMinorLayer.addTo(map);
  else map.removeLayer(placeMinorLayer);
}

function setBasemap(name) {
  if (!map) return;
  if (currentBase) map.removeLayer(currentBase);
  currentBase = baseLayers[name].addTo(map);
  currentBase.bringToBack();
  $$(".basemap-button").forEach((b) => b.classList.toggle("active", b.dataset.basemap === name));
}

function toggleOverlay(name, on) {
  if (!map) return;
  const layer = name === "lugares" ? placeLayer : name === "comercios" ? businessLayer : name === "waymarked" ? waymarkedLayer : routeLayers[name];
  if (!layer) return;
  if (on) layer.addTo(map); else map.removeLayer(layer);
  $(`.overlay-chip[data-overlay="${name}"]`).classList.toggle("active", on);
  if (name === "lugares") syncZoomLayers();
}

function placePopup(place) {
  const cat = PLACE_CATS[place.cat] || { label: "Lugar" };
  return `<div class="popup">
    <span class="popup-tag">${cat.label}</span>
    <strong>${escapeHtml(place.name)}</strong>
    <small>${escapeHtml(place.municipality || "")}${place.ele ? ` · ${formatNumber(place.ele)} m` : ""}</small>
    ${place.desc ? `<p>${escapeHtml(place.desc)}</p>` : ""}
    ${stampPopupLine(checkpointByPlace.get(place.id))}
    <div class="popup-links"><a href="${directionsUrl([place.lat, place.lon])}" target="_blank" rel="noreferrer">Cómo llegar ↗</a>${place.url ? `<a href="${escapeHtml(place.url)}" target="_blank" rel="noreferrer">Más info ↗</a>` : ""}</div>
  </div>`;
}

function stampPopupLine(cp) {
  if (!cp) return "";
  const got = rewards.stampFor(cp.id);
  return got
    ? `<p class="popup-stamp got">🏅 Sello conseguido · ${new Date(got.date).toLocaleDateString("es-ES")}</p>`
    : `<p class="popup-stamp">🏅 Punto de sello · +${cp.points} pts <button type="button" data-stamp-here="${cp.id}">Sellar aquí</button></p>`;
}

let stampSyncQueued = false;
function queueStampSync() {
  if (stampSyncQueued) return;
  stampSyncQueued = true;
  requestAnimationFrame(() => { stampSyncQueued = false; syncStampMarkers(); });
}

// Marca en el mapa los sellos ya conseguidos.
function syncStampMarkers() {
  const got = new Set(rewards.getState().stamps.map((s) => s.checkpointId));
  $$(".poi-pin.stamp").forEach((el) => el.classList.toggle("got", got.has(el.dataset.cp)));
}

function businessPopup(b) {
  const kind = BIZ_KINDS[b.kind] || { label: "Comercio" };
  return `<div class="popup">
    <span class="popup-tag">${kind.label}${b.onTrail ? " · junto al sendero" : ""}</span>
    <strong>${escapeHtml(b.name)}</strong>
    <small>${escapeHtml(b.municipality || "")}${b.cuisine ? ` · ${escapeHtml(b.cuisine)}` : ""}</small>
    ${b.hours ? `<p>🕑 ${escapeHtml(b.hours)}</p>` : ""}
    <div class="popup-links"><a href="${directionsUrl([b.lat, b.lon])}" target="_blank" rel="noreferrer">Cómo llegar ↗</a>${b.web ? `<a href="${escapeHtml(b.web)}" target="_blank" rel="noreferrer">Web ↗</a>` : ""}</div>
  </div>`;
}

function highlightRoute(route, fit = true) {
  if (!map) return;
  selectionLayer.clearLayers();
  routeLines.forEach((line, id) => line.setStyle({ opacity: route && id !== route.id ? .35 : .85 }));
  if (!route) return;
  const color = routeColor(route);
  L.polyline(route.track, { pane: "selectedPane", color: "#ffffff", weight: 10, opacity: .95 }).addTo(selectionLayer);
  L.polyline(route.track, { pane: "selectedPane", color, weight: 5.5, opacity: 1, dashArray: route.status ? "10 8" : null }).addTo(selectionLayer);
  const pin = (cls, label) => L.divIcon({ className: "poi-icon", html: `<span class="end-pin ${cls}">${label}</span>`, iconSize: [30, 30], iconAnchor: [15, 15] });
  L.marker(route.start, { icon: pin("start", "▶"), pane: "selectedPane", title: "Inicio" }).bindTooltip("Inicio").addTo(selectionLayer);
  if (!route.circular) L.marker(route.end, { icon: pin("finish", "⚑"), pane: "selectedPane", title: "Final" }).bindTooltip("Final").addTo(selectionLayer);
  if (fit) map.fitBounds(routeBounds(route), { padding: [40, 40], maxZoom: 15 });
}

// ---------- lista de rutas ----------
function filteredRoutes() {
  const q = normalize(ui.search);
  let list = ROUTES.filter((r) => r.activity === ui.activity);
  const preset = ui.preset && PRESETS[ui.preset];
  if (preset?.test && preset.activity === ui.activity) list = list.filter(preset.test);
  if (ui.family) list = list.filter(isFamily);
  if (ui.topOnly) list = list.filter((r) => r.tops);
  if (ui.difficulty !== "Todas") list = list.filter((r) => r.difficulty === ui.difficulty);
  if (ui.municipality) list = list.filter((r) => r.municipality === ui.municipality || r.endMunicipality === ui.municipality);
  if (ui.length) {
    const [min, max] = ui.length.split("-").map(Number);
    list = list.filter((r) => r.km >= min && r.km < max);
  }
  if (q) list = list.filter((r) => normalize(`${r.code} ${r.name} ${r.municipality} ${r.endMunicipality} ${r.network} ${r.highlight || ""}`).includes(q));
  const rank = (r) => { const i = FEATURED.indexOf(r.id); return (i === -1 ? 999 : i) + (r.tops ? 0 : 50) + (r.guided ? 40 : 0) + (r.status ? 300 : 0) + (r.network2026 === false ? 500 : 0); };
  const sorters = {
    featured: (a, b) => rank(a) - rank(b) || (a.code || a.name).localeCompare(b.code || b.name, "es", { numeric: true }),
    short: (a, b) => a.km - b.km,
    long: (a, b) => b.km - a.km,
    climb: (a, b) => b.up - a.up,
    points: (a, b) => rewards.routePoints(b) - rewards.routePoints(a),
    near: (a, b) => ui.userLocation ? distance(ui.userLocation, a.start) - distance(ui.userLocation, b.start) : 0
  };
  return list.sort(sorters[ui.sort] || sorters.featured);
}

function advancedFilterCount() {
  return [ui.difficulty !== "Todas", ui.municipality, ui.length, ui.sort !== "featured", ui.topOnly, ui.family].filter(Boolean).length;
}

function renderActiveFilters() {
  const chips = [];
  const preset = ui.preset && PRESETS[ui.preset];
  if (preset && preset.activity === ui.activity) chips.push(["preset", `${preset.icon} ${preset.label}`]);
  if (ui.search) chips.push(["search", `“${ui.search}”`]);
  if (ui.family) chips.push(["family", "👨‍👩‍👧 En familia"]);
  if (ui.topOnly) chips.push(["top", "⭐ Imprescindibles"]);
  if (ui.difficulty !== "Todas") chips.push(["difficulty", `Dificultad ${ui.difficulty.toLowerCase()}`]);
  if (ui.municipality) chips.push(["municipality", ui.municipality]);
  if (ui.length) chips.push(["length", $("#lengthFilter").selectedOptions[0]?.textContent || ui.length]);
  $("#activeFilters").innerHTML = chips.map(([key, label]) => `<button class="active-chip" type="button" data-clear="${key}" aria-label="Quitar filtro ${escapeHtml(label)}">${escapeHtml(label)} <span aria-hidden="true">×</span></button>`).join("");
  const count = advancedFilterCount();
  $("#filterCount").hidden = !count;
  $("#filterCount").textContent = count;
}

function clearFilter(key) {
  if (key === "preset") ui.preset = null;
  if (key === "search") { ui.search = ""; $("#routeSearch").value = ""; }
  if (key === "family") { ui.family = false; }
  if (key === "top") { ui.topOnly = false; }
  if (key === "difficulty") ui.difficulty = "Todas";
  if (key === "municipality") { ui.municipality = ""; $("#municipalityFilter").value = ""; }
  if (key === "length") { ui.length = ""; $("#lengthFilter").value = ""; }
  if (key === "all") {
    Object.assign(ui, { preset: null, search: "", family: false, topOnly: false, difficulty: "Todas", municipality: "", length: "", sort: "featured" });
    $("#routeSearch").value = ""; $("#municipalityFilter").value = ""; $("#lengthFilter").value = ""; $("#sortSelect").value = "featured";
  }
  syncFilterControls();
  renderRouteList();
}

function syncFilterControls() {
  $$(".route-filters [data-filter]").forEach((c) => c.classList.toggle("active", c.dataset.filter === ui.difficulty));
  [["#topOnly", ui.topOnly], ["#familyOnly", ui.family]].forEach(([sel, on]) => {
    $(sel).classList.toggle("active", on);
    $(sel).setAttribute("aria-pressed", String(on));
  });
}

// Atenúa en el mapa las rutas que no cumplen los filtros.
function syncRouteVisibility(list) {
  if (!map || ui.selected) return;
  const visible = new Set(list.map((r) => r.id));
  const filtering = advancedFilterCount() || ui.preset || ui.search;
  routeLines.forEach((line, id) => {
    const route = routeById(id);
    const dim = filtering && route.activity === ui.activity && !visible.has(id);
    line.setStyle({ opacity: dim ? .12 : .85 });
  });
}

function renderRouteList() {
  const list = filteredRoutes();
  renderActiveFilters();
  syncRouteVisibility(list);
  $("#resultCount").textContent = `${list.length} ${list.length === 1 ? "ruta" : "rutas"}${ui.userLocation && ui.sort === "near" ? " · ordenadas por cercanía" : ""}`;
  const favorites = rewards.getState().favorites;
  $("#routeList").innerHTML = list.length ? list.map((r) => {
    const done = rewards.isCompleted(r.id);
    const near = ui.userLocation ? ` · a ${formatKm(distance(ui.userLocation, r.start) / 1000)}` : "";
    return `<button class="route-item${ui.selected === r.id ? " selected" : ""}" type="button" data-route="${r.id}">
      <span class="route-badge" style="--c:${routeColor(r)}">${escapeHtml(badgeText(r))}</span>
      <span class="route-info">
        <strong>${escapeHtml(r.name)}</strong>
        <span class="route-meta">${formatKm(r.km)} · ↗ ${formatM(r.up)} · ${formatDuration(rewards.estimateHours(r))}${near}</span>
        <span class="route-tags">
          <span class="difficulty ${difficultyClass(r.difficulty)}">${r.difficulty}</span>
          ${r.tops ? '<span class="tag top">⭐ Top</span>' : ""}
          ${isFamily(r) ? '<span class="tag family">👨‍👩‍👧 Familia</span>' : ""}
          ${r.circular ? '<span class="tag">Circular</span>' : ""}
          ${r.status ? `<span class="tag warn">${escapeHtml(r.status)}</span>` : ""}
          <span class="tag muted">${escapeHtml(r.municipality || "")}</span>
        </span>
      </span>
      <span class="route-reward">${done ? '<span class="done">✓</span>' : ""}${favorites.includes(r.id) ? "♥ " : ""}+${rewards.routePoints(r)}<small>pts</small></span>
    </button>`;
  }).join("") : '<div class="empty-message"><p>No hay rutas con esos filtros.</p><button class="secondary-button" type="button" data-clear="all">Quitar filtros</button></div>';
}

function badgeText(r) {
  if (r.activity === "caminar") {
    if (r.code.startsWith("GR")) return r.code.replace(" · Etapa ", " E");
    if (r.code) return r.code.replace("PR LP ", "PR ").replace(/^SL /, "SL ");
    return "Local";
  }
  if (r.activity === "btt") return r.code;
  return r.network === "CIMA" ? r.code.replace("CIMA ", "CIMA\n") : r.network === "Cabildo" ? "Cabildo" : "Pasos";
}

function setActivity(activity) {
  ui.activity = activity;
  $$(".activity-tab").forEach((tab) => {
    const on = tab.dataset.activity === activity;
    tab.classList.toggle("active", on);
    tab.setAttribute("aria-selected", String(on));
  });
  renderRouteList();
}

// ---------- detalle ----------
function openRoute(id, { fit = true, scroll = true } = {}) {
  const route = routeById(id);
  if (!route) return;
  ui.selected = id;
  if (route.activity !== ui.activity) setActivity(route.activity);
  if (map && !map.hasLayer(routeLayers[route.activity])) toggleOverlay(route.activity, true);
  highlightRoute(route, fit);
  renderDetail(route);
  if (location.hash !== `#ruta=${id}`) history.replaceState(null, "", `#ruta=${id}`);
  if (scroll && window.innerWidth < 900) $("#routePanel").scrollIntoView({ behavior: "smooth", block: "start" });
}

function closeRoute() {
  ui.selected = null;
  $("#detailView").hidden = true;
  $("#listView").hidden = false;
  highlightRoute(null);
  if (hoverMarker) { map.removeLayer(hoverMarker); hoverMarker = null; }
  history.replaceState(null, "", location.pathname + location.search);
  renderRouteList();
}

function nearbyPlaces(route) {
  return PLACES.map((p) => ({ p, d: distanceToRoute([p.lat, p.lon], route) }))
    .filter((x) => x.d < 450 && !["avituallamiento"].includes(x.p.cat))
    .sort((a, b) => a.d - b.d).slice(0, 8).map((x) => x.p);
}

// Código de la Red de Senderos (p. ej. GR1301, PRLP0510) para cruzar con los comercios señalados.
function officialTrailId(route) {
  let m = route.id.match(/^gr(13[01])-(\d)$/);
  if (m) return `GR${m[1]}${m[2]}`;
  m = route.id.match(/^pr-(\d+)(?:-(\d+))?$/);
  return m ? `PRLP${m[1].padStart(2, "0")}${m[2] || "0"}0` : null;
}

function nearbyBusinesses(route) {
  const trailId = officialTrailId(route);
  return BUSINESSES.map((b) => {
    const d = Math.min(distance([b.lat, b.lon], route.start), distance([b.lat, b.lon], route.end));
    const onThis = trailId && b.onTrail === trailId;
    return { b, d: onThis ? 0 : d };
  }).filter((x) => x.d < 1500).sort((a, b) => a.d - b.d).slice(0, 6);
}

function nearbyOffers(route) {
  return rewards.PARTNER_OFFERS
    .map((o) => ({ o, d: Math.min(distance(o.at, route.start), distance(o.at, route.end)) }))
    .filter((x) => !x.o.activity || x.o.activity.includes(route.activity))
    .sort((a, b) => a.d - b.d).slice(0, 2);
}

function profileSvg(route) {
  const p = route.profile;
  const min = Math.min(...p), max = Math.max(...p);
  const span = max - min || 1;
  const W = 320, H = 96;
  const pts = p.map((e, i) => [i / (p.length - 1) * W, H - 8 - (e - min) / span * (H - 20)]);
  const line = pts.map(([x, y], i) => `${i ? "L" : "M"}${x.toFixed(1)},${y.toFixed(1)}`).join("");
  return `<div class="profile" id="profile" data-route="${route.id}">
    <svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" aria-hidden="true">
      <defs><linearGradient id="pg" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stop-color="${routeColor(route)}" stop-opacity=".45"/><stop offset="1" stop-color="${routeColor(route)}" stop-opacity=".04"/></linearGradient></defs>
      <path d="${line}L${W},${H}L0,${H}Z" fill="url(#pg)"/>
      <path d="${line}" fill="none" stroke="${routeColor(route)}" stroke-width="2" vector-effect="non-scaling-stroke"/>
      <line id="profileCursor" x1="0" x2="0" y1="0" y2="${H}" stroke="#24352e" stroke-width="1" vector-effect="non-scaling-stroke" opacity="0"/>
    </svg>
    <div class="profile-axis"><span>${formatNumber(max)} m</span><span>${formatNumber(min)} m</span></div>
    <div class="profile-readout" id="profileReadout">Pasa el dedo o el ratón por el perfil</div>
  </div>`;
}

function routeCheckpoints(route) {
  return CHECKPOINTS.filter((cp) => cp.kind === "lugar")
    .map((cp) => ({ cp, d: distanceToRoute([cp.lat, cp.lon], route) }))
    .filter((x) => x.d <= Math.max(250, x.cp.radius)).sort((a, b) => a.d - b.d).slice(0, 8).map((x) => x.cp);
}

function renderDetail(route) {
  const points = rewards.routePoints(route);
  const done = rewards.isCompleted(route.id);
  const fav = rewards.getState().favorites.includes(route.id);
  const places = nearbyPlaces(route);
  const biz = nearbyBusinesses(route);
  const offers = nearbyOffers(route);
  const stamps = routeCheckpoints(route);
  const family = isFamily(route);
  const view = $("#detailView");
  view.innerHTML = `
    <div class="detail-top">
      <button class="back-button" type="button" id="backToList">‹ Volver</button>
      <button class="fav-button${fav ? " active" : ""}" type="button" id="favButton" aria-pressed="${fav}" aria-label="Guardar en favoritas">${fav ? "♥" : "♡"}</button>
    </div>
    <p class="eyebrow">${ACTIVITY[route.activity].icon} ${ACTIVITY[route.activity].label.toUpperCase()}${route.code ? " · " + escapeHtml(route.code.toUpperCase()) : ""}</p>
    <h2 class="detail-title">${escapeHtml(route.name)}</h2>
    <p class="detail-sub">${escapeHtml(route.municipality || "")}${route.endMunicipality && route.endMunicipality !== route.municipality ? " → " + escapeHtml(route.endMunicipality) : ""} · ${route.circular ? "Circular" : "Lineal"} · <span class="difficulty ${difficultyClass(route.difficulty)}">${route.difficulty}${route.difficultyEstimated ? " (estimada)" : ""}</span></p>
    ${routeCard(route, { wide: true })}
    ${family ? '<p class="family-note">👨‍👩‍👧 <strong>Apta para ir en familia.</strong> Vigila a los peques en los bordes.</p>' : ""}
    ${route.status || route.warning ? `<div class="notice${route.status ? " warn" : ""}">${route.status ? `<strong>${escapeHtml(route.status)}.</strong> ` : ""}${escapeHtml(route.warning || "")} <a href="https://www.senderosdelapalma.es/senderos/estado-de-los-senderos/" target="_blank" rel="noreferrer">Estado oficial ↗</a></div>` : ""}
    <div class="reward-strip">
      <div><span class="reward-kicker">✦ RECOMPENSA</span><strong>${route.guided ? "Experiencia guiada" : `+${points} puntos${stamps.length ? ` y ${stamps.length} ${stamps.length === 1 ? "sello" : "sellos"}` : ""}`}</strong><small>${route.guided ? "No suma puntos por libre: reserva con una empresa autorizada." : done ? "Ya la completaste: repetirla da la mitad." : "Al completarla verificada con GPS."}</small></div>
      <span class="reward-stamp${done ? " done" : ""}">${done ? "✓" : "✦"}</span>
    </div>
    <div class="detail-actions">
      ${route.guided ? '<button class="primary-button" type="button" disabled title="Solo con empresa autorizada">🔒 Solo con guía autorizado</button>' : '<button class="primary-button" type="button" id="startRoute">▶ Empezar ruta</button>'}
      <button class="secondary-button" type="button" id="shareRoute">Compartir ↗</button>
    </div>
    <div class="detail-quick">
      <a href="${directionsUrl(route.start)}" target="_blank" rel="noreferrer">🚗 Cómo llegar</a>
      ${route.guided ? "" : '<button type="button" id="demoRoute" title="Simula el recorrido para probar el sistema de recompensas">🧪 Probar en demo</button>'}
    </div>
    ${stamps.length ? `<h3 class="detail-h">🏅 Sellos por el camino</h3><div class="stamp-strip">${stamps.map((cp) => {
      const got = rewards.hasStamp(cp.id);
      return `<button type="button" class="stamp-chip${got ? " got" : ""}" data-place="${cp.placeId}" title="${escapeHtml(cp.name)}"><span>${cpIcon(cp)}</span><small>${escapeHtml(cp.name)}</small><b>${got ? "✓" : `+${cp.points}`}</b></button>`;
    }).join("")}</div>` : ""}
    ${offers.length ? `<h3 class="detail-h">Premios cerca</h3><div class="mini-list">${offers.map(({ o, d }) => `
      <a class="mini-item partner" href="#recompensas"><span class="mini-icon">${o.icon}</span><span><strong>${escapeHtml(o.title)}</strong><small>${escapeHtml(o.partner)} · ${escapeHtml(o.municipality)} · ${formatKm(d / 1000)} · ${o.cost} pts</small></span><span class="tag">Ejemplo</span></a>`).join("")}</div>` : ""}
    <details class="fold more-details">
      <summary>Más información de la ruta</summary>
      ${route.tops ? `<div class="top-box"><p class="reward-kicker">⭐ CAMINATA TOP · MAPA OFICIAL 2026</p>${route.tops.map((t) => `
        <div class="top-item"><strong>${escapeHtml(t.title)}</strong><span>${formatKm(t.km)} · ${TOP_TYPE[t.type]} · ${t.difficulty} · ${formatDuration(t.hours)}</span></div>`).join("")}
        <small>Tramo recomendado por el Cabildo; el trazado del mapa muestra el sendero completo.</small></div>` : ""}
      <h3 class="detail-h">El tiempo estos días</h3>
      <div class="weather-box" id="routeWeather">Cargando el tiempo en el inicio…</div>
      <h3 class="detail-h">Perfil de altura · máx. ${formatM(route.maxEle)}</h3>
      ${profileSvg(route)}
      ${places.length ? `<h3 class="detail-h">Qué verás por el camino</h3><div class="mini-list">${places.map((p) => `
        <button class="mini-item" type="button" data-place="${p.id}"><span class="mini-icon">${(PLACE_CATS[p.cat] || {}).icon || "📍"}</span><span><strong>${escapeHtml(p.name)}</strong><small>${(PLACE_CATS[p.cat] || {}).label || ""}${p.ele ? ` · ${formatNumber(p.ele)} m` : ""}</small></span></button>`).join("")}</div>` : ""}
      ${biz.length ? `<h3 class="detail-h">Repón fuerzas al inicio o al final</h3><div class="mini-list">${biz.map(({ b, d }) => `
        <button class="mini-item" type="button" data-business="${b.id}"><span class="mini-icon">${(BIZ_KINDS[b.kind] || {}).icon || "🛍️"}</span><span><strong>${escapeHtml(b.name)}</strong><small>${(BIZ_KINDS[b.kind] || {}).label || ""} · ${escapeHtml(b.municipality || "")}${d ? ` · ${d < 1000 ? Math.round(d / 10) * 10 + " m" : formatKm(d / 1000)}` : " · en el sendero"}</small></span></button>`).join("")}</div>` : ""}
      <div class="detail-links">
        <button type="button" id="downloadGpx">⬇ Descargar GPX</button>
        <a href="${escapeHtml(route.source)}" target="_blank" rel="noreferrer">📄 ${escapeHtml(route.sourceLabel || "Más información")}</a>
      </div>
      <p class="small-note">Fuente: ${escapeHtml(route.origin)}. Distancias oficiales cuando existen; desnivel y perfil calculados con modelo digital del terreno. Consulta siempre el estado del sendero y la meteorología.</p>
    </details>`;
  $("#listView").hidden = true;
  view.hidden = false;
  view.scrollTop = 0;

  $("#backToList").addEventListener("click", closeRoute);
  $("#favButton").addEventListener("click", () => {
    const on = rewards.toggleFavorite(route.id);
    showToast(on ? "Guardada en tus favoritas" : "Quitada de favoritas");
    renderDetail(route);
  });
  $("#startRoute")?.addEventListener("click", () => startTracking(route, false));
  $("#demoRoute")?.addEventListener("click", () => startTracking(route, true));
  $("#shareRoute").addEventListener("click", () => openShare(route));
  $("#downloadGpx").addEventListener("click", () => downloadGpx(route));
  $$("[data-place]", view).forEach((btn) => btn.addEventListener("click", () => focusPlace(btn.dataset.place)));
  $$("[data-business]", view).forEach((btn) => btn.addEventListener("click", () => focusBusiness(btn.dataset.business)));
  bindProfile(route);
  loadRouteWeather(route);
}

function bindProfile(route) {
  const el = $("#profile");
  if (!el) return;
  const samples = samplesAlong(route, route.profile.length);
  const svg = el.querySelector("svg");
  const cursor = $("#profileCursor");
  const readout = $("#profileReadout");
  const move = (clientX) => {
    const rect = svg.getBoundingClientRect();
    const t = Math.min(1, Math.max(0, (clientX - rect.left) / rect.width));
    const i = Math.round(t * (route.profile.length - 1));
    cursor.setAttribute("x1", t * 320); cursor.setAttribute("x2", t * 320); cursor.setAttribute("opacity", 1);
    readout.textContent = `km ${(route.km * t).toLocaleString("es-ES", { maximumFractionDigits: 1 })} · ${formatNumber(route.profile[i])} m de altitud`;
    if (!map) return;
    if (!hoverMarker) hoverMarker = L.circleMarker(samples[i], { radius: 7, color: "#fff", weight: 3, fillColor: "#24352e", fillOpacity: 1, pane: "selectedPane" }).addTo(map);
    else hoverMarker.setLatLng(samples[i]);
  };
  svg.addEventListener("pointermove", (e) => move(e.clientX));
  svg.addEventListener("pointerdown", (e) => move(e.clientX));
  svg.addEventListener("pointerleave", () => {
    cursor.setAttribute("opacity", 0);
    if (hoverMarker && map) { map.removeLayer(hoverMarker); hoverMarker = null; }
  });
}

function downloadGpx(route) {
  const esc = (s) => String(s).replace(/[<&>]/g, (c) => ({ "<": "&lt;", "&": "&amp;", ">": "&gt;" }[c]));
  const segments = route.track.map((chain) => `<trkseg>${chain.map(([la, lo]) => `<trkpt lat="${la}" lon="${lo}"/>`).join("")}</trkseg>`).join("");
  const gpx = `<?xml version="1.0" encoding="UTF-8"?>\n<gpx version="1.1" creator="Pasos La Palma" xmlns="http://www.topografix.com/GPX/1/1"><metadata><name>${esc(route.name)}</name><desc>${esc(route.origin)}. Trazado orientativo: consulta la fuente oficial.</desc></metadata><trk><name>${esc((route.code ? route.code + " " : "") + route.name)}</name>${segments}</trk></gpx>`;
  const url = URL.createObjectURL(new Blob([gpx], { type: "application/gpx+xml" }));
  const a = Object.assign(document.createElement("a"), { href: url, download: `${route.id}.gpx` });
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  showToast("GPX descargado: ábrelo en tu app de navegación favorita");
}

// ---------- tiempo ----------
const weatherCache = new Map();
async function fetchWeather([lat, lon], elevation) {
  const key = `${lat.toFixed(2)},${lon.toFixed(2)},${elevation ?? ""}`;
  if (weatherCache.has(key)) return weatherCache.get(key);
  const url = `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}${elevation != null ? `&elevation=${elevation}` : ""}&current=temperature_2m,weather_code,wind_speed_10m,wind_gusts_10m&daily=temperature_2m_max,temperature_2m_min,precipitation_probability_max,weather_code,sunset&timezone=Atlantic%2FCanary&forecast_days=3`;
  const promise = fetch(url).then((r) => r.ok ? r.json() : Promise.reject(new Error("tiempo")));
  weatherCache.set(key, promise);
  return promise;
}

async function loadHeaderWeather() {
  try {
    const [coast, summit] = await Promise.all([fetchWeather([28.6835, -17.7642], 20), fetchWeather([28.7542, -17.8847], 2400)]);
    const [ci, ct] = WEATHER[coast.current.weather_code] || ["⛅", ""];
    const [si] = WEATHER[summit.current.weather_code] || ["⛅"];
    $("#weatherPill").innerHTML = `<span aria-hidden="true">${ci}</span><strong>${Math.round(coast.current.temperature_2m)}°</strong><span>Santa Cruz · ${ct}</span><i></i><span aria-hidden="true">${si}</span><strong>${Math.round(summit.current.temperature_2m)}°</strong><span>Roque</span>`;
  } catch {
    $("#weatherPill").innerHTML = '<span aria-hidden="true">⛅</span><span>Tiempo no disponible</span>';
  }
}

async function loadRouteWeather(route) {
  const box = $("#routeWeather");
  try {
    const w = await fetchWeather(route.start, route.profile[0]);
    if (ui.selected !== route.id || !box.isConnected) return;
    const [icon, text] = WEATHER[w.current.weather_code] || ["⛅", ""];
    const days = w.daily.time.map((t, i) => {
      const [di] = WEATHER[w.daily.weather_code[i]] || ["⛅"];
      const name = i === 0 ? "Hoy" : new Date(t).toLocaleDateString("es-ES", { weekday: "short" });
      return `<span>${name} ${di} ${Math.round(w.daily.temperature_2m_min[i])}°/${Math.round(w.daily.temperature_2m_max[i])}° · 💧${w.daily.precipitation_probability_max[i] ?? 0}%</span>`;
    }).join("");
    const gust = w.current.wind_gusts_10m;
    const alert = gust >= 60 ? '<p class="weather-alert">⚠ Rachas fuertes en la zona: valora aplazar la ruta, sobre todo en cumbres y crestas.</p>' : "";
    const sunset = w.daily.sunset?.[0] ? ` · 🌇 ${w.daily.sunset[0].slice(11, 16)}` : "";
    box.innerHTML = `<div class="weather-now"><span class="weather-icon">${icon}</span><strong>${Math.round(w.current.temperature_2m)}°</strong><span>${text} en el inicio · 💨 ${Math.round(w.current.wind_speed_10m)} km/h${sunset}</span></div><div class="weather-days">${days}</div>${alert}`;
  } catch {
    box.textContent = "No se pudo cargar la previsión. Consulta AEMET antes de salir.";
  }
}

// ---------- seguimiento ----------
function startTracking(route, demo) {
  if (route.guided) {
    showToast("Esta ruta solo se puede hacer con una empresa autorizada");
    return;
  }
  if (ui.tracker) {
    showToast("Ya tienes una ruta en curso");
    return;
  }
  if (!demo && ui.userLocation) {
    const d = distance(ui.userLocation, route.start);
    if (d > 2000) showToast(`Estás a ${formatKm(d / 1000)} del inicio. El progreso contará cuando estés en el trazado.`, 5000);
  }
  $("#trackingBar").hidden = false;
  $("#trackingTitle").textContent = `${demo ? "Demo · " : ""}${route.name}`;
  trackingLayer.clearLayers?.();
  const pathLine = map ? L.polyline([], { color: "#24352e", weight: 4, opacity: .9, pane: "selectedPane" }).addTo(trackingLayer) : null;
  const me = map ? L.circleMarker(route.start, { radius: 8, color: "#fff", weight: 3, fillColor: "#2f6fd6", fillOpacity: 1, pane: "selectedPane" }) : null;
  ui.tracker = new RouteTracker(route, {
    demo,
    onUpdate: ({ progress, moved, elapsed, point, path }) => {
      $("#trackingStats").textContent = `${Math.round(progress * 100)} % del recorrido · ${formatKm(moved / 1000)} · ${formatClock(elapsed)}`;
      $("#trackingProgress").style.width = `${Math.round(progress * 100)}%`;
      if (point && map) {
        pathLine.setLatLngs(path);
        if (!trackingLayer.hasLayer(me)) me.addTo(trackingLayer);
        me.setLatLng(point);
        if (!demo) map.panTo(point, { animate: true });
      }
      if (point) onPosition(point, demo ? 10 : 25, demo);
    },
    onComplete: (result) => finishTracking(route, result),
    onError: (message) => { showToast(message, 5000); stopTracking(); }
  });
  ui.tracker.start();
  showToast(demo ? "Modo demo: simulando el recorrido…" : "¡En marcha! Mantén Pasos abierto para registrar tu ruta.");
  if (window.innerWidth < 900) $("#mapCanvas").scrollIntoView({ behavior: "smooth" });
}

function stopTracking() {
  ui.tracker?.stop();
  ui.tracker = null;
  $("#trackingBar").hidden = true;
  setTimeout(() => trackingLayer?.clearLayers(), 4000);
}

function finishTracking(route, result) {
  ui.tracker = null;
  $("#trackingBar").hidden = true;
  const outcome = rewards.completeRoute(route, { ...result }, ROUTES);
  const defs = rewards.badgeDefinitions(ROUTES);
  const badges = outcome.newBadges.map((id) => defs.find((b) => b.id === id)).filter(Boolean);
  renderAll();
  showGeneric({
    eyebrow: result.demo ? "MODO DEMO · PUNTOS DE PRUEBA" : "¡ENHORABUENA!",
    title: "Ruta completada.",
    html: `<div class="celebration">
      <div class="celebration-points"><span>✦</span><strong>+${outcome.points}</strong><small>puntos</small></div>
      <p><strong>${escapeHtml(route.name)}</strong><br>${formatKm(route.km)} · ${formatM(route.up)} de desnivel · ${formatClock(result.durationSec)}</p>
      ${!result.verified ? '<p class="notice warn">Detectamos velocidades propias de un vehículo, así que esta vez no suma puntos.</p>' : ""}
      ${!outcome.firstTime && result.verified ? '<p class="small-note">Ya la habías completado: repetirla suma la mitad de puntos.</p>' : ""}
      ${badges.length ? `<div class="new-badges">${badges.map((b) => `<div class="badge earned"><span>${b.icon}</span><strong>${b.name}</strong></div>`).join("")}</div>` : ""}
      <p>Comparte tu logro y gana <strong>+${rewards.SHARE_POINTS} pts</strong> extra.</p>
      <div class="detail-actions"><button class="primary-button" type="button" id="celebrateShare">Compartir mi logro</button><a class="secondary-button" href="#recompensas" data-close>Ver recompensas</a></div>
    </div>`
  });
  $("#celebrateShare").addEventListener("click", () => { closeModal($("#genericModal")); openShare(route); });
  $("#genericBody [data-close]")?.addEventListener("click", () => closeModal($("#genericModal")));
}

// ---------- compartir ----------
function openShare(route) {
  ui.share.route = route;
  $("#shareRouteName").textContent = `${route.code ? route.code + " · " : ""}${route.name}`;
  $("#shareCaption").value = caption(route, rewards.isCompleted(route.id));
  const shared = rewards.getState().shares[route.id];
  $("#shareRewardNote").textContent = rewards.isCompleted(route.id)
    ? (shared ? "Ya sumaste los puntos por compartir esta ruta." : `Compartir esta ruta completada suma +${rewards.SHARE_POINTS} pts.`)
    : "Completa la ruta para ganar puntos extra al compartirla.";
  redrawShare();
  openModal("shareModal");
}

function redrawShare() {
  const route = ui.share.route;
  if (!route) return;
  drawCard($("#shareCanvas"), route, {
    format: ui.share.format,
    photo: ui.share.photo,
    theme: $("#shareMapStyle").checked ? "map" : "photo",
    stats: $("#shareStats").checked
  });
}

function onShared() {
  const pts = rewards.rewardShare(ui.share.route?.id);
  if (pts) { showToast(`¡Gracias por compartir! +${pts} pts`); renderAll(); }
}

async function shareImage(preferNative = true) {
  const route = ui.share.route;
  const file = await canvasToFile($("#shareCanvas"), `pasos-${route.id}.png`);
  const text = $("#shareCaption").value;
  const url = shareLink(route, rewards.getState().referralCode);
  if (preferNative && navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file], text: `${text}\n${url}`, title: route.name });
      onShared();
      return true;
    } catch (error) {
      if (error.name === "AbortError") return false;
    }
  }
  return false;
}

async function downloadCard() {
  const route = ui.share.route;
  const file = await canvasToFile($("#shareCanvas"), `pasos-${route.id}-${ui.share.format}.png`);
  const url = URL.createObjectURL(file);
  Object.assign(document.createElement("a"), { href: url, download: file.name }).click();
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}

async function shareTo(network) {
  const route = ui.share.route;
  const text = $("#shareCaption").value;
  const url = shareLink(route, rewards.getState().referralCode);
  if (network === "instagram") {
    if (await shareImage(true)) return;
    if (!ui.share.format || ui.share.format === "post") { /* se mantiene el formato elegido */ }
    await downloadCard();
    try { await navigator.clipboard.writeText(`${text}\n${url}`); } catch { /* sin portapapeles */ }
    showToast("Imagen descargada y texto copiado. Abre Instagram, súbela a tu historia o feed y pega el texto.", 6500);
    onShared();
    return;
  }
  if (network === "whatsapp" && await shareImage(true)) return;
  window.open(networkUrl(network, { text, url }), "_blank", "noopener,noreferrer");
  onShared();
}

// ---------- lugares ----------
function renderPlaceCategories() {
  const counts = {};
  PLACES.forEach((p) => { counts[p.cat] = (counts[p.cat] || 0) + 1; });
  const cats = Object.keys(PLACE_CATS).filter((c) => counts[c]);
  $("#placeCategories").innerHTML = `<button class="filter-chip${!ui.placeCat ? " active" : ""}" data-cat="" type="button">Todos <span>${PLACES.length}</span></button>` +
    cats.map((c) => `<button class="filter-chip${ui.placeCat === c ? " active" : ""}" data-cat="${c}" type="button">${PLACE_CATS[c].icon} ${PLACE_CATS[c].label} <span>${counts[c]}</span></button>`).join("");
}

function renderPlaces() {
  const q = normalize(ui.placeSearch);
  const priority = ["mirador", "volcan", "cumbre", "agua", "playa", "astro", "naturaleza", "info"];
  const list = PLACES.filter((p) => (!ui.placeCat || p.cat === ui.placeCat) && (!q || normalize(`${p.name} ${p.municipality}`).includes(q)))
    .sort((a, b) => {
      const pa = priority.indexOf(a.cat), pb = priority.indexOf(b.cat);
      return (pa === -1 ? 99 : pa) - (pb === -1 ? 99 : pb) || (b.desc ? 1 : 0) - (a.desc ? 1 : 0) || a.name.localeCompare(b.name, "es");
    });
  $("#placesGrid").innerHTML = list.slice(0, ui.placeLimit).map((p) => {
    const cat = PLACE_CATS[p.cat] || { icon: "📍", label: "Lugar" };
    return `<article class="place-card">
      <span class="place-icon poi-${p.cat}" aria-hidden="true">${cat.icon}</span>
      <div class="place-body">
        <span class="place-kind">${cat.label}${p.ele ? ` · ${formatNumber(p.ele)} m` : ""}</span>
        <strong>${escapeHtml(p.name)}</strong>
        <span class="place-muni">${escapeHtml(p.municipality || "")}</span>
        ${p.desc ? `<p>${escapeHtml(p.desc)}</p>` : ""}
        <div class="card-links">
          <button type="button" data-place="${p.id}">Ver en el mapa</button>
          <a href="${directionsUrl([p.lat, p.lon])}" target="_blank" rel="noreferrer">Cómo llegar ↗</a>
        </div>
      </div>
    </article>`;
  }).join("") || '<p class="empty-message">No encontramos lugares con ese nombre.</p>';
  $("#morePlaces").hidden = list.length <= ui.placeLimit;
  $$("#placesGrid [data-place]").forEach((b) => b.addEventListener("click", () => focusPlace(b.dataset.place)));
}

function focusPlace(id) {
  const place = PLACES.find((p) => p.id === id);
  if (!place || !map) return;
  toggleOverlay("lugares", true);
  $("#mapCanvas").scrollIntoView({ behavior: "smooth", block: "center" });
  map.setView([place.lat, place.lon], 15);
  setTimeout(() => { syncZoomLayers(); placeMarkers.get(id)?.openPopup(); }, 400);
}

function focusBusiness(id) {
  const b = BUSINESSES.find((x) => x.id === id);
  if (!b || !map) return;
  toggleOverlay("comercios", true);
  $("#mapCanvas").scrollIntoView({ behavior: "smooth", block: "center" });
  map.setView([b.lat, b.lon], 17);
  L.popup({ maxWidth: 250 }).setLatLng([b.lat, b.lon]).setContent(businessPopup(b)).openOn(map);
}

// ---------- comercios ----------
function renderBusinessFilters() {
  const counts = {};
  BUSINESSES.forEach((b) => { counts[b.kind] = (counts[b.kind] || 0) + 1; });
  $("#businessKinds").innerHTML = `<button class="filter-chip${!ui.bizKind ? " active" : ""}" data-kind="" type="button">Todos <span>${BUSINESSES.length}</span></button>` +
    Object.keys(BIZ_KINDS).filter((k) => counts[k]).map((k) => `<button class="filter-chip${ui.bizKind === k ? " active" : ""}" data-kind="${k}" type="button">${BIZ_KINDS[k].icon} ${BIZ_KINDS[k].label} <span>${counts[k]}</span></button>`).join("");
}

function renderBusinesses() {
  const q = normalize(ui.bizSearch);
  const list = BUSINESSES.filter((b) => (!ui.bizKind || b.kind === ui.bizKind) && (!ui.bizMunicipality || b.municipality === ui.bizMunicipality) &&
    (!ui.bizOnTrail || b.onTrail) && (!q || normalize(`${b.name} ${b.municipality} ${b.cuisine || ""} ${(BIZ_KINDS[b.kind] || {}).label}`).includes(q)))
    .sort((a, b) => (b.onTrail ? 1 : 0) - (a.onTrail ? 1 : 0) || a.name.localeCompare(b.name, "es"));
  $("#businessGrid").innerHTML = list.slice(0, ui.bizLimit).map((b) => {
    const kind = BIZ_KINDS[b.kind] || { icon: "🛍️", label: "Comercio" };
    return `<article class="business-card">
      <span class="business-icon" aria-hidden="true">${kind.icon}</span>
      <div class="business-body">
        <span class="business-type">${kind.label}${b.cuisine ? ` · ${escapeHtml(b.cuisine)}` : ""}</span>
        <strong>${escapeHtml(b.name)}</strong>
        <span class="place-muni">${escapeHtml(b.municipality || "")}</span>
        ${b.onTrail ? `<span class="tag trail">🥾 Junto al sendero ${escapeHtml(formatTrailCode(b.onTrail))}</span>` : ""}
        <div class="card-links">
          <button type="button" data-business="${b.id}">Ver en el mapa</button>
          <a href="${directionsUrl([b.lat, b.lon])}" target="_blank" rel="noreferrer">Cómo llegar ↗</a>
          ${b.web ? `<a href="${escapeHtml(b.web)}" target="_blank" rel="noreferrer">Web ↗</a>` : ""}
        </div>
      </div>
    </article>`;
  }).join("") || '<p class="empty-message">No encontramos comercios con esos filtros.</p>';
  $("#moreBusinesses").hidden = list.length <= ui.bizLimit;
  $$("#businessGrid [data-business]").forEach((b) => b.addEventListener("click", () => focusBusiness(b.dataset.business)));
}

// ---------- recompensas ----------
function renderRewards() {
  const state = rewards.getState();
  const level = rewards.levelInfo();
  const unique = new Set(state.completions.map((c) => c.routeId));
  const km = state.completions.reduce((s, c) => s + (routeById(c.routeId)?.km || 0), 0);
  const up = state.completions.reduce((s, c) => s + (routeById(c.routeId)?.up || 0), 0);
  $("#pointsValue").textContent = formatNumber(state.points);
  $("#referralCode").textContent = state.referralCode;
  $("#levelCard").innerHTML = `
    <div class="level-top">
      <div><p class="reward-kicker">✦ NIVEL ${level.index + 1} DE ${rewards.LEVELS.length}</p><h3>${level.current.name}</h3></div>
      <div class="level-points"><strong>${formatNumber(state.points)}</strong><span>pts disponibles</span></div>
    </div>
    <div class="level-bar"><i style="width:${Math.round(level.progress * 100)}%"></i></div>
    <p class="level-next">${level.next ? `${formatNumber(level.toNext)} pts para <strong>${level.next.name}</strong>` : "Has alcanzado el nivel máximo. ¡Eres de la isla!"}</p>
    <div class="level-stats">
      <div><strong>${unique.size}</strong><span>rutas</span></div>
      <div><strong>${formatNumber(km)}</strong><span>km</span></div>
      <div><strong>${formatNumber(up)}</strong><span>m desnivel</span></div>
      <div><strong>${formatNumber(state.earned)}</strong><span>pts ganados</span></div>
    </div>`;

  const offersById = Object.fromEntries(rewards.PARTNER_OFFERS.map((o) => [o.id, o]));
  const coupons = state.coupons.filter((c) => rewards.couponStatus(c).state !== "expired").slice(0, 4);
  $("#walletCard").innerHTML = `<p class="eyebrow">TU CARTERA</p><h3>Cupones</h3>` + (coupons.length ? coupons.map((c) => {
    const o = offersById[c.offerId] || { title: "Recompensa", partner: "" };
    const st = rewards.couponStatus(c);
    return `<div class="coupon ${st.state}">
      <span class="coupon-icon">${o.icon || "🎟️"}</span>
      <div><strong>${escapeHtml(o.title)}</strong><small>${escapeHtml(o.partner)}${c.gift ? " · 🎁 premio de pasaporte" : ""}</small></div>
      ${st.state === "ready" ? `<button class="secondary-button" type="button" data-coupon="${c.id}">Usar en el local</button>` : `<span class="coupon-code" data-countdown="${c.id}">${c.code}<small>${formatClock(st.left)}</small></span>`}
      ${st.state === "active" ? `<canvas class="coupon-qr" data-qr="PASOS-CUPON:${c.code}" aria-label="Código QR del cupón ${c.code}"></canvas>` : ""}
    </div>`;
  }).join("") : `<p class="wallet-empty">Aún no tienes cupones. Completa rutas, suma puntos y canjéalos abajo.</p>`);
  $$("canvas[data-qr]").forEach((canvas) => drawQR(canvas, canvas.dataset.qr, 200).catch(() => canvas.remove()));
  $$("[data-coupon]").forEach((b) => b.addEventListener("click", () => {
    if (!confirm("Actívalo solo delante del personal del comercio: el código será válido durante 15 minutos.")) return;
    rewards.activateCoupon(b.dataset.coupon);
    renderRewards();
  }));

  $("#offersGrid").innerHTML = rewards.PARTNER_OFFERS.map((o) => {
    const can = state.points >= o.cost;
    return `<article class="offer-card">
      <span class="offer-icon" aria-hidden="true">${o.icon}</span>
      <div class="offer-body">
        <span class="tag">Socio de ejemplo</span>
        <strong>${escapeHtml(o.title)}</strong>
        <small>${escapeHtml(o.partner)} · ${escapeHtml(o.municipality)}</small>
        <p>${escapeHtml(o.detail)}</p>
      </div>
      <button class="${can ? "primary-button" : "secondary-button"}" type="button" data-offer="${o.id}" ${can ? "" : "disabled"}>${o.cost} pts</button>
    </article>`;
  }).join("");
  $$("[data-offer]").forEach((b) => b.addEventListener("click", () => {
    const offer = rewards.PARTNER_OFFERS.find((o) => o.id === b.dataset.offer);
    const coupon = rewards.redeemOffer(offer);
    if (!coupon) { showToast("Te faltan puntos para esta recompensa"); return; }
    showToast(`Cupón guardado en tu cartera: ${offer.title}`);
    renderAll();
    $("#walletCard").scrollIntoView({ behavior: "smooth", block: "center" });
  }));

  const defs = rewards.badgeDefinitions(ROUTES);
  $("#badgeSummary").textContent = `${defs.filter((b) => { const { value, goal } = b.progress(); return value >= goal; }).length} de ${defs.length}`;
  $("#badgesGrid").innerHTML = defs.map((b) => {
    const { value, goal } = b.progress();
    const earned = value >= goal;
    return `<div class="badge${earned ? " earned" : ""}" title="${escapeHtml(b.desc)}">
      <span aria-hidden="true">${b.icon}</span><strong>${b.name}</strong><small>${escapeHtml(b.desc)}</small>
      ${goal > 1 ? `<i class="badge-bar"><b style="width:${Math.round(value / goal * 100)}%"></b></i><small>${formatNumber(value)} / ${formatNumber(goal)}</small>` : ""}
    </div>`;
  }).join("");
}

function tickCoupons() {
  const state = rewards.getState();
  $$("[data-countdown]").forEach((el) => {
    const c = state.coupons.find((x) => x.id === el.dataset.countdown);
    const st = c && rewards.couponStatus(c);
    if (!st || st.state !== "active") { renderRewards(); return; }
    el.querySelector("small").textContent = formatClock(st.left);
  });
}

// ---------- perfil ----------
function openProfile() {
  const state = rewards.getState();
  const level = rewards.levelInfo();
  const history = state.completions.slice().reverse().slice(0, 15);
  const favs = state.favorites.map(routeById).filter(Boolean);
  showGeneric({
    eyebrow: `NIVEL · ${level.current.name.toUpperCase()}`,
    title: state.name ? `Hola, ${state.name}.` : "Tu perfil.",
    html: `<form class="profile-form" id="profileForm"><label>Tu nombre<input name="name" value="${escapeHtml(state.name)}" maxlength="30" placeholder="Cómo quieres que te llamemos"></label><button class="secondary-button" type="submit">Guardar</button></form>
      <h3 class="detail-h">Rutas favoritas</h3>
      ${favs.length ? `<div class="mini-list">${favs.map((r) => `<button class="mini-item" type="button" data-open="${r.id}"><span class="mini-icon">${ACTIVITY[r.activity].icon}</span><span><strong>${escapeHtml(r.name)}</strong><small>${formatKm(r.km)} · ${r.difficulty}</small></span></button>`).join("")}</div>` : '<p class="small-note">Pulsa ♡ en una ruta para guardarla.</p>'}
      <h3 class="detail-h">Historial</h3>
      ${history.length ? `<div class="mini-list">${history.map((c) => { const r = routeById(c.routeId); return r ? `<button class="mini-item" type="button" data-open="${r.id}"><span class="mini-icon">${c.demo ? "🧪" : "✓"}</span><span><strong>${escapeHtml(r.name)}</strong><small>${new Date(c.date).toLocaleDateString("es-ES")} · ${formatClock(c.durationSec || 0)} · +${c.points} pts${c.demo ? " · demo" : ""}</small></span></button>` : ""; }).join("")}</div>` : '<p class="small-note">Todavía no has completado ninguna ruta.</p>'}
      <div class="profile-danger"><button type="button" class="link-button" id="exportData">Exportar mis datos</button><button type="button" class="link-button danger" id="resetData">Borrar mis datos de este dispositivo</button></div>`
  });
  $("#profileForm").addEventListener("submit", (e) => {
    e.preventDefault();
    const name = new FormData(e.target).get("name").toString().trim();
    rewards.update((s) => { s.name = name; });
    showToast("Perfil guardado");
    closeModal($("#genericModal"));
  });
  $$("#genericBody [data-open]").forEach((b) => b.addEventListener("click", () => { closeModal($("#genericModal")); openRoute(b.dataset.open); $("#explorar").scrollIntoView({ behavior: "smooth" }); }));
  $("#exportData").addEventListener("click", () => {
    const url = URL.createObjectURL(new Blob([JSON.stringify(rewards.getState(), null, 2)], { type: "application/json" }));
    Object.assign(document.createElement("a"), { href: url, download: "pasos-mis-datos.json" }).click();
  });
  $("#resetData").addEventListener("click", () => {
    if (!confirm("¿Borrar puntos, cupones e historial de este dispositivo? No se puede deshacer.")) return;
    rewards.resetAll();
    closeModal($("#genericModal"));
    renderAll();
    showToast("Datos borrados");
  });
}

// ---------- ubicación ----------
function locateUser(sortAfter = false) {
  if (!("geolocation" in navigator)) { showToast("Tu navegador no permite la ubicación"); return; }
  showToast("Buscando tu ubicación…");
  navigator.geolocation.getCurrentPosition((pos) => {
    ui.userLocation = [pos.coords.latitude, pos.coords.longitude];
    if (map) {
      userLayer.clearLayers();
      L.circle(ui.userLocation, { radius: pos.coords.accuracy, color: "#2f6fd6", weight: 1, fillOpacity: .1 }).addTo(userLayer);
      L.circleMarker(ui.userLocation, { radius: 7, color: "#fff", weight: 3, fillColor: "#2f6fd6", fillOpacity: 1 }).bindTooltip("Estás aquí").addTo(userLayer);
      const onIsland = ui.userLocation[0] > 28.4 && ui.userLocation[0] < 28.9 && ui.userLocation[1] > -18.05 && ui.userLocation[1] < -17.65;
      if (onIsland) map.setView(ui.userLocation, 13);
      else showToast("Parece que no estás en La Palma. ¡Te esperamos!");
    }
    if (sortAfter) { ui.sort = "near"; $("#sortSelect").value = "near"; }
    renderRouteList();
  }, () => showToast("No pudimos acceder a tu ubicación"), { enableHighAccuracy: true, timeout: 15000 });
}

// ---------- portada: ideas rápidas ----------
const goTo = (id) => document.getElementById(id)?.scrollIntoView({ behavior: "smooth", block: "start" });
const fmtDist = (m) => m < 1000 ? `${Math.max(10, Math.round(m / 10) * 10)} m` : formatKm(m / 1000);

function renderQuickTiles() {
  $("#quickTiles").innerHTML = Object.entries(PRESETS).filter(([, p]) => p.tile !== false).map(([id, p]) => `<button class="quick-tile" type="button" data-preset="${id}">
    <span class="quick-icon" aria-hidden="true">${p.icon}</span><strong>${p.label}</strong><small>${p.hint}</small></button>`).join("");
}

function showPresetOnMap(id) {
  const preset = PRESETS[id];
  if (!preset) return;
  if (preset.place) {
    Object.assign(ui, { placeCat: preset.place, placeSearch: "", placeLimit: 12 });
    $("#placeSearch").value = "";
    renderPlaceCategories();
    renderPlaces();
    toggleOverlay("lugares", true);
    goTo("lugares");
    return;
  }
  if (ui.selected) closeRoute();
  if (preset.near) {
    ui.preset = null;
    setActivity("caminar");
    goTo("explorar");
    locateUser(true);
    return;
  }
  ui.preset = id;
  setActivity(preset.activity);
  if (map && !map.hasLayer(routeLayers[preset.activity])) toggleOverlay(preset.activity, true);
  goTo("explorar");
  const list = filteredRoutes();
  if (map && list.length) map.fitBounds(L.latLngBounds(list.flatMap((r) => [r.start, r.end])), { padding: [50, 50], maxZoom: 13 });
}

// ---------- buscador global ----------
const PLACE_WORDS = {
  agua: "cascada fuente nacientes agua", playa: "playa charco piscina natural baño bano mar", astro: "estrellas astronomia cielo noche",
  volcan: "volcan crater lava", mirador: "mirador vistas", cumbre: "cumbre pico montaña montana roque", recreativa: "area recreativa picnic barbacoa familia niños",
  acampada: "acampada camping tienda", cultura: "cultura museo iglesia ermita", arqueologia: "petroglifos grabados benahoarita arqueologia"
};
let searchIndex = [];

function buildSearchIndex() {
  const entries = [];
  Object.entries(PRESETS).forEach(([id, p]) => entries.push({ type: "atajo", id, title: p.label, sub: p.hint, icon: p.icon, keywords: p.keywords }));
  PLAN_LIST.forEach((p) => entries.push({ type: "plan", id: p.id, title: p.title, sub: `${p.duration} · ${p.zone}`, icon: p.icon, keywords: `plan ${p.zone} ${p.tags.join(" ")} ${p.stops.map((s) => s.title).join(" ")}` }));
  ROUTES.forEach((r) => entries.push({
    type: "ruta", id: r.id, title: r.name, icon: ACTIVITY[r.activity].icon,
    sub: `${r.code ? r.code + " · " : ""}${formatKm(r.km)} · ${r.difficulty}${r.municipality ? " · " + r.municipality : ""}`,
    keywords: `${r.code} ${r.code.replace(/\s+/g, "")} ${r.municipality} ${r.endMunicipality || ""} ${r.highlight || ""} ${ACTIVITY[r.activity].label} ${r.activity === "caminar" ? "sendero caminar senderismo" : "bici bicicleta ciclismo"} ${isFamily(r) ? "familia niños ninos" : ""} ${r.tops ? "top imprescindible" : ""}`,
    boost: (r.tops ? 8 : 0) + (FEATURED.includes(r.id) ? 5 : 0) - (r.network2026 === false ? 8 : 0)
  }));
  PLACES.forEach((p) => {
    const cat = PLACE_CATS[p.cat] || {};
    entries.push({ type: "lugar", id: p.id, title: p.name, icon: cat.icon || "📍", sub: `${cat.label || "Lugar"}${p.municipality ? " · " + p.municipality : ""}${checkpointByPlace.has(p.id) ? " · 🏅 sello" : ""}`, keywords: `${cat.label || ""} ${p.municipality || ""} ${PLACE_WORDS[p.cat] || ""}`, boost: isMajorPlace(p) ? 6 : 0 });
  });
  const munis = [...new Set(ROUTES.map((r) => r.municipality).filter(Boolean))];
  munis.forEach((m) => entries.push({ type: "municipio", id: m, title: m, icon: "🏘️", sub: `${ROUTES.filter((r) => r.municipality === m).length} rutas empiezan aquí`, keywords: "municipio pueblo" }));
  BUSINESSES.forEach((b) => {
    const kind = BIZ_KINDS[b.kind] || {};
    entries.push({ type: "comercio", id: b.id, title: b.name, icon: kind.icon || "🛍️", sub: `${kind.label || "Comercio"}${b.municipality ? " · " + b.municipality : ""}`, keywords: `${kind.label || ""} ${b.cuisine || ""} ${b.municipality || ""} comer tomar` });
  });
  searchIndex = buildIndex(entries);
}

function renderSearch() {
  const input = $("#globalSearch");
  const q = input.value.trim();
  const box = $("#searchResults");
  if (!q) { closeSearch(); return; }
  const results = search(searchIndex, q);
  const groups = GROUP_ORDER.map((g) => [g, results.filter((r) => r.type === g)]).filter(([, l]) => l.length);
  ui.searchResults = groups.flatMap(([, l]) => l);
  ui.searchActive = -1;
  let i = 0;
  box.innerHTML = (groups.length
    ? groups.map(([g, list]) => `<p class="search-group">${GROUP_LABEL[g]}</p>` + list.map((e) => `<button type="button" role="option" aria-selected="false" id="sr-${i}" class="search-item" data-index="${i++}"><span class="search-icon" aria-hidden="true">${e.icon}</span><span class="search-text"><strong>${escapeHtml(e.title)}</strong><small>${escapeHtml(e.sub)}</small></span></button>`).join("")).join("")
    : `<p class="search-empty">Nada con «${escapeHtml(q)}». Prueba con un pueblo, «mirador», «cascada» o «familia».</p>`)
    + `<button type="button" class="search-all" data-search-all>Buscar «${escapeHtml(q)}» en todas las rutas →</button>`;
  box.hidden = false;
  input.setAttribute("aria-expanded", "true");
}

function closeSearch() {
  $("#searchResults").hidden = true;
  $("#globalSearch").setAttribute("aria-expanded", "false");
  $("#globalSearch").removeAttribute("aria-activedescendant");
}

function moveSearch(delta) {
  const items = $$("#searchResults .search-item");
  if (!items.length) return;
  ui.searchActive = (ui.searchActive + delta + items.length) % items.length;
  items.forEach((el, i) => { el.classList.toggle("active", i === ui.searchActive); el.setAttribute("aria-selected", String(i === ui.searchActive)); });
  items[ui.searchActive].scrollIntoView({ block: "nearest" });
  $("#globalSearch").setAttribute("aria-activedescendant", items[ui.searchActive].id);
}

function chooseResult(entry) {
  closeSearch();
  if (!entry) return;
  if (entry.type === "atajo") openCollection(entry.id);
  else if (entry.type === "plan") openPlan(entry.id);
  else if (entry.type === "ruta") { goTo("explorar"); openRoute(entry.id, { scroll: false }); }
  else if (entry.type === "lugar") focusPlace(entry.id);
  else if (entry.type === "comercio") focusBusiness(entry.id);
  else if (entry.type === "municipio") {
    if (ui.selected) closeRoute();
    Object.assign(ui, { municipality: entry.id, preset: null });
    $("#municipalityFilter").value = entry.id;
    setActivity("caminar");
    goTo("explorar");
    const list = filteredRoutes();
    if (map && list.length) map.fitBounds(L.latLngBounds(list.flatMap((r) => [r.start, r.end])), { padding: [50, 50], maxZoom: 13 });
  }
}

function searchAllRoutes(q) {
  closeSearch();
  if (ui.selected) closeRoute();
  Object.assign(ui, { search: q, preset: null });
  $("#routeSearch").value = q;
  const counts = Object.keys(ACTIVITY).map((a) => { ui.activity = a; return [a, filteredRoutes().length]; });
  const best = counts.find(([, n]) => n) || counts[0];
  setActivity(best[0]);
  goTo("explorar");
}

// ---------- pasaporte de sellos ----------
const METHOD_LABEL = { qr: "Sellado con el código QR del cartel", gps: "Sellado por tu ubicación GPS", codigo: "Sellado con el código impreso" };

function renderStampCategories() {
  const all = {}, got = {};
  const have = new Set(rewards.getState().stamps.map((s) => s.checkpointId));
  CHECKPOINTS.forEach((cp) => { all[cp.cat] = (all[cp.cat] || 0) + 1; if (have.has(cp.id)) got[cp.cat] = (got[cp.cat] || 0) + 1; });
  $("#stampCategories").innerHTML = `<button class="filter-chip${!ui.stampCat ? " active" : ""}" data-stamp-cat="" type="button">Todos <span>${have.size}/${CHECKPOINTS.length}</span></button>` +
    Object.keys(STAMP_CATS).filter((c) => all[c]).map((c) => `<button class="filter-chip${ui.stampCat === c ? " active" : ""}" data-stamp-cat="${c}" type="button">${c === "socio" ? "🛍️" : PLACE_CATS[c]?.icon || "📍"} ${STAMP_CATS[c]} <span>${got[c] || 0}/${all[c]}</span></button>`).join("");
}

function renderPassport() {
  const state = rewards.getState();
  const total = CHECKPOINTS.length;
  const got = state.stamps.filter((s) => checkpointById(s.checkpointId)).length;
  const pts = state.stamps.reduce((sum, s) => sum + (s.points || 0), 0);
  $("#passportProgress").innerHTML = `<div class="passport-ring" style="--p:${Math.max(2, Math.round(got / total * 100))}"><strong>${got}</strong><span>de ${total}</span></div>
    <div class="passport-progress-text"><strong>${got ? `¡${got} ${got === 1 ? "sello" : "sellos"} en tu pasaporte!` : "Tu pasaporte está vacío"}</strong><small>${got ? `${formatNumber(pts)} pts ganados sellando` : "Consigue el primero en cualquier mirador"}</small></div>`;
  $("#stampSummary").textContent = `${got}/${total}`;
  renderPassportBooks();
  renderPlans();
  renderStampCategories();
  const stampOf = new Map(state.stamps.map((s) => [s.checkpointId, s]));
  const here = ui.position || ui.userLocation;
  const priority = ["mirador", "volcan", "cumbre", "agua", "astro", "playa", "socio"];
  const list = CHECKPOINTS.filter((cp) => !ui.stampCat || cp.cat === ui.stampCat).sort((a, b) => {
    const ga = stampOf.has(a.id) ? 0 : 1, gb = stampOf.has(b.id) ? 0 : 1;
    if (ga !== gb) return ga - gb;
    if (here) return distance(here, [a.lat, a.lon]) - distance(here, [b.lat, b.lon]);
    const pa = priority.indexOf(a.cat), pb = priority.indexOf(b.cat);
    return (pa === -1 ? 99 : pa) - (pb === -1 ? 99 : pb) || b.points - a.points || a.name.localeCompare(b.name, "es");
  });
  $("#stampsGrid").innerHTML = list.slice(0, ui.stampLimit).map((cp) => {
    const s = stampOf.get(cp.id);
    const dist = here ? ` · a ${fmtDist(distance(here, [cp.lat, cp.lon]))}` : "";
    return `<article class="stamp-card${s ? " got" : ""}">
      <span class="stamp-seal" aria-hidden="true"><span>${cpIcon(cp)}</span></span>
      <div class="stamp-body">
        <span class="place-kind">${STAMP_CATS[cp.cat] || "Lugar"} · +${cp.points} pts</span>
        <strong>${escapeHtml(cp.name)}</strong>
        <span class="place-muni">${escapeHtml(cp.municipality || "")}${dist}</span>
        ${s ? `<span class="stamp-ref">✓ ${new Date(s.date).toLocaleDateString("es-ES")}${s.demo ? " · demo" : ""} · <code>${escapeHtml(s.reference || "")}</code></span>` : ""}
        <div class="card-links">
          <button type="button" data-stamp-map="${cp.id}">Ver en el mapa</button>
          ${s ? "" : `<button type="button" data-stamp-demo="${cp.id}" title="Prueba el sellado sin ir al lugar">🧪 Simular visita</button>`}
        </div>
      </div>
    </article>`;
  }).join("") || '<p class="empty-message">No hay puntos de sello en esta categoría.</p>';
  $("#moreStamps").hidden = list.length <= ui.stampLimit;
}

function focusCheckpoint(cp) {
  if (!cp) return;
  if (cp.placeId) { focusPlace(cp.placeId); return; }
  if (!map) return;
  toggleOverlay("comercios", true);
  $("#mapCanvas").scrollIntoView({ behavior: "smooth", block: "center" });
  map.setView([cp.lat, cp.lon], 16);
}

function claimCheckpoint(cp, method, { demo = false } = {}) {
  const reference = checkins.referenceCode(cp, demo ? "demo" : method);
  const result = rewards.claimStamp(cp, { method, demo, reference }, ROUTES);
  hideNearbyBanner(cp.id);
  renderPassport();
  renderRewards();
  syncStampMarkers();
  if (ui.selected && !$("#detailView").hidden && !ui.tracker) renderDetail(routeById(ui.selected));
  showStampModal(cp, result);
}

function showStampModal(cp, { stamp, points, already, newBadges = [] }) {
  const defs = rewards.badgeDefinitions(ROUTES);
  const badges = newBadges.map((id) => defs.find((b) => b.id === id)).filter(Boolean);
  showGeneric({
    eyebrow: already ? "YA ESTÁ EN TU PASAPORTE" : stamp.demo ? "MODO DEMO · SELLO DE PRUEBA" : "¡SELLO CONSEGUIDO!",
    title: `${cp.name}.`,
    html: `<div class="celebration">
      <div class="big-stamp${already ? " old" : ""}"><span>${cpIcon(cp)}</span><small>${escapeHtml(STAMP_CATS[cp.cat] || "Lugar")}</small><b>${new Date(stamp.date).toLocaleDateString("es-ES")}</b></div>
      ${already ? "<p>Este sello ya lo tenías. ¡Busca otros rincones de la isla!</p>" : `<div class="celebration-points"><span>✦</span><strong>+${points}</strong><small>puntos</small></div>`}
      <div class="ref-box"><span>Código de referencia</span><code>${escapeHtml(stamp.reference || "")}</code><small>${stamp.demo ? "Simulación de prueba" : METHOD_LABEL[stamp.method] || ""}. Queda guardado en tu pasaporte.</small></div>
      ${badges.length ? `<div class="new-badges">${badges.map((b) => `<div class="badge earned"><span>${b.icon}</span><strong>${b.name}</strong></div>`).join("")}</div>` : ""}
      <div class="detail-actions"><button class="primary-button" type="button" id="stampShare">Compartir</button><a class="secondary-button" href="#pasaporte" data-close>Ver pasaporte</a></div>
    </div>`
  });
  $("#stampShare").addEventListener("click", async () => {
    const url = new URL(location.href);
    url.hash = ""; url.search = `?ref=${rewards.getState().referralCode}`;
    const text = `🏅 He sellado mi pasaporte de La Palma en ${cp.name} con Pasos. ¿Te animas? #LaPalma #PasosLaPalma #IslaBonita`;
    if (navigator.share) {
      try { await navigator.share({ title: "Pasos La Palma", text, url: url.href }); return; } catch (err) { if (err.name === "AbortError") return; }
    }
    copyText(`${text}\n${url.href}`, "Texto copiado: pégalo en tu red social");
  });
}

function getPosition() {
  return new Promise((resolve, reject) => {
    if (!("geolocation" in navigator)) { reject(new Error("sin geolocalización")); return; }
    navigator.geolocation.getCurrentPosition(resolve, reject, { enableHighAccuracy: true, timeout: 15000, maximumAge: 10000 });
  });
}

async function checkHere(targetId = null) {
  showToast("Comprobando dónde estás…");
  let pos;
  try { pos = await getPosition(); } catch {
    showToast("No pudimos acceder a tu ubicación. Revisa los permisos del navegador.", 5000);
    return;
  }
  const point = [pos.coords.latitude, pos.coords.longitude];
  const accuracy = pos.coords.accuracy;
  ui.position = ui.userLocation = point;
  if (accuracy > checkins.MAX_ACCURACY) { showToast(`La señal GPS es débil (±${Math.round(accuracy)} m). Sal a cielo abierto y prueba otra vez.`, 5500); return; }
  const inRange = checkins.checkpointsInRange(point, accuracy, CHECKPOINTS);
  if (targetId) {
    const cp = checkpointById(targetId);
    const hit = inRange.find((x) => x.cp.id === targetId);
    if (hit) claimCheckpoint(cp, "gps");
    else showToast(`Estás a ${fmtDist(distance(point, [cp.lat, cp.lon]))} de ${cp.name}. Acércate a menos de ${cp.radius} m para sellar.`, 5500);
    return;
  }
  const fresh = inRange.find((x) => !rewards.hasStamp(x.cp.id));
  if (fresh) { claimCheckpoint(fresh.cp, "gps"); return; }
  if (inRange.length) { showStampModal(inRange[0].cp, { stamp: rewards.stampFor(inRange[0].cp.id), points: 0, already: true }); return; }
  const near = checkins.nearestCheckpoints(point, CHECKPOINTS.filter((c) => !rewards.hasStamp(c.id)), 4);
  renderPassport();
  showGeneric({
    eyebrow: "PASAPORTE",
    title: "Aquí no hay sello todavía.",
    html: `<p>El punto de sello más cercano está a <strong>${fmtDist(near[0].d)}</strong>. ¡Ve a por él!</p>
      <div class="mini-list">${near.map(({ cp, d }) => `<button class="mini-item" type="button" data-stamp-map="${cp.id}"><span class="mini-icon">${cpIcon(cp)}</span><span><strong>${escapeHtml(cp.name)}</strong><small>${STAMP_CATS[cp.cat]} · a ${fmtDist(d)} · +${cp.points} pts</small></span></button>`).join("")}</div>`
  });
}

// Modo «avísame al llegar»: vigila la posición y ofrece sellar al entrar en el radio de un punto.
function setExplorerMode(on) {
  if (on && !("geolocation" in navigator)) { showToast("Tu navegador no permite la ubicación"); on = false; }
  if (on && ui.explorerWatch == null) {
    ui.explorerWatch = navigator.geolocation.watchPosition(
      (pos) => onPosition([pos.coords.latitude, pos.coords.longitude], pos.coords.accuracy, false),
      () => { showToast("No pudimos seguir tu ubicación"); setExplorerMode(false); },
      { enableHighAccuracy: true, maximumAge: 15000, timeout: 30000 }
    );
    showToast("Te avisaremos al llegar a un punto de sello 🏅");
  }
  if (!on && ui.explorerWatch != null) {
    navigator.geolocation.clearWatch(ui.explorerWatch);
    ui.explorerWatch = null;
  }
  $("#explorerMode").checked = on;
}

function onPosition(point, accuracy, demo) {
  if (!demo) ui.position = point;
  if (accuracy > checkins.MAX_ACCURACY) return;
  const hit = checkins.checkpointsInRange(point, accuracy, CHECKPOINTS).find((x) => !rewards.hasStamp(x.cp.id) && !ui.dismissed.has(x.cp.id));
  if (hit) showNearbyBanner(hit.cp, demo);
}

function showNearbyBanner(cp, demo) {
  const banner = $("#nearbyBanner");
  if (banner.dataset.cp === cp.id && !banner.hidden) return;
  banner.dataset.cp = cp.id;
  banner.innerHTML = `<span class="nearby-icon" aria-hidden="true">${cpIcon(cp)}</span>
    <div class="nearby-text"><small>${demo ? "Demo · " : ""}¡Estás en un punto de sello!</small><strong>${escapeHtml(cp.name)}</strong></div>
    <button class="primary-button" type="button" data-stamp-claim="${cp.id}" data-demo="${demo ? 1 : 0}">Sellar +${cp.points}</button>
    <button class="banner-close" type="button" data-stamp-dismiss="${cp.id}" aria-label="Ahora no">×</button>`;
  banner.hidden = false;
  if (navigator.userActivation?.hasBeenActive) navigator.vibrate?.([80, 40, 80]);
}

function hideNearbyBanner(id) {
  const banner = $("#nearbyBanner");
  if (!id || banner.dataset.cp === id) { banner.hidden = true; banner.dataset.cp = ""; }
}

// ---------- lector QR ----------
async function openScanner() {
  openModal("scanModal");
  const status = $("#scanStatus");
  status.textContent = "Activando la cámara…";
  ui.scanner?.stop();
  ui.scanner = new QRScanner($("#scanVideo"), handleScanText);
  try {
    await ui.scanner.start();
    status.textContent = "Apunta al código QR del cartel";
  } catch (err) {
    const insecure = !window.isSecureContext;
    status.textContent = insecure ? "La cámara solo funciona en una web segura (https). Lee el QR desde una foto o escribe el código."
      : err?.name === "NotAllowedError" ? "Sin permiso para usar la cámara. Lee el QR desde una foto o escribe el código."
        : "No pudimos abrir la cámara. Prueba con una foto o escribe el código.";
  }
}

function handleScanText(text) {
  const cp = checkins.parseStampInput(text, CHECKPOINTS);
  closeModal($("#scanModal"));
  if (!cp) { showToast("Ese QR no es un cartel de Pasos válido", 4500); return; }
  claimCheckpoint(cp, "qr");
}

// ---------- cartel QR para puntos de sello ----------
const posterOptions = new Map();

function openQrKit(cpId) {
  if (!posterOptions.size) {
    CHECKPOINTS.forEach((cp) => posterOptions.set(`${cp.name} · ${STAMP_CATS[cp.cat]}${cp.municipality ? " · " + cp.municipality : ""}`, cp));
    $("#posterOptions").innerHTML = [...posterOptions.keys()].map((v) => `<option value="${escapeHtml(v)}"></option>`).join("");
  }
  openModal("qrKitModal");
  selectPoster(checkpointById(cpId) || ui.posterCp || CHECKPOINTS.find((c) => c.cat === "mirador") || CHECKPOINTS[0]);
}

async function selectPoster(cp) {
  if (!cp) return;
  ui.posterCp = cp;
  $("#posterName").textContent = cp.name;
  $("#posterCode").innerHTML = `Código para escribir a mano: <strong>${escapeHtml(cp.code)}</strong> · +${cp.points} pts · radio GPS ${cp.radius} m`;
  try { await drawPoster($("#posterCanvas"), cp); } catch { showToast("No se pudo generar el QR. Comprueba tu conexión."); }
}

function wrapLines(ctx, text, maxWidth) {
  const words = text.split(" ");
  const lines = [];
  let line = "";
  words.forEach((w) => {
    const test = line ? `${line} ${w}` : w;
    if (ctx.measureText(test).width > maxWidth && line) { lines.push(line); line = w; } else line = test;
  });
  if (line) lines.push(line);
  return lines;
}

async function drawPoster(canvas, cp) {
  const matrix = await qrMatrix(checkins.qrPayload(cp));
  const W = 1080, H = 1350;
  canvas.width = W; canvas.height = H;
  const ctx = canvas.getContext("2d");
  ctx.fillStyle = "#2f5946"; ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = "#3d6b53";
  ctx.beginPath(); ctx.moveTo(0, H - 260); ctx.bezierCurveTo(260, H - 360, 520, H - 200, 760, H - 290); ctx.bezierCurveTo(900, H - 340, 1000, H - 300, W, H - 320); ctx.lineTo(W, H); ctx.lineTo(0, H); ctx.fill();
  ctx.fillStyle = "#24473a";
  ctx.beginPath(); ctx.moveTo(0, H - 140); ctx.bezierCurveTo(300, H - 200, 640, H - 110, W, H - 170); ctx.lineTo(W, H); ctx.lineTo(0, H); ctx.fill();
  ctx.fillStyle = "#f6d77a"; ctx.beginPath(); ctx.arc(900, 130, 54, 0, Math.PI * 2); ctx.fill();
  ctx.textAlign = "center";
  ctx.fillStyle = "#ffffff"; ctx.font = "800 64px Manrope, sans-serif"; ctx.fillText("pasos.", W / 2, 120);
  ctx.fillStyle = "#dce8b3"; ctx.font = "700 28px 'DM Sans', sans-serif"; ctx.fillText("PUNTO DE SELLO · PASAPORTE DE LA PALMA", W / 2, 172);
  ctx.fillStyle = "#ffffff"; ctx.font = "800 58px Manrope, sans-serif";
  const lines = wrapLines(ctx, `${cpIcon(cp)} ${cp.name}`, W - 160).slice(0, 2);
  lines.forEach((l, i) => ctx.fillText(l, W / 2, 262 + i * 66));
  const top = 262 + lines.length * 66;
  const size = 560, x = (W - size) / 2;
  ctx.fillStyle = "#ffffff";
  ctx.beginPath(); ctx.roundRect ? ctx.roundRect(x - 30, top, size + 60, size + 60, 36) : ctx.rect(x - 30, top, size + 60, size + 60); ctx.fill();
  paintQR(ctx, matrix, x, top + 30, size, { margin: 1 });
  ctx.fillStyle = "#f6d77a"; ctx.font = "800 52px ui-monospace, Consolas, monospace"; ctx.fillText(cp.code, W / 2, top + size + 140);
  ctx.fillStyle = "#ffffff"; ctx.font = "500 34px 'DM Sans', sans-serif";
  ctx.fillText("Escanéalo con la cámara del móvil", W / 2, top + size + 200);
  ctx.fillText(`y suma +${cp.points} puntos en Pasos 🏅`, W / 2, top + size + 246);
  ctx.fillStyle = "#dce8b3"; ctx.font = "500 24px 'DM Sans', sans-serif"; ctx.fillText("Respeta el entorno · No salgas del sendero · Emergencias 112", W / 2, H - 50);
}

// ---------- tarjetas que se dan la vuelta ----------
const DIFF_FACE = { Baja: "😊", Media: "🙂", Alta: "😤", Extrema: "🥵" };
const DIFF_TEXT = {
  Baja: "Sencilla: perfecta para ir con calma o con niños.",
  Media: "Requiere algo de forma física y buen calzado.",
  Alta: "Exigente: lleva agua de sobra y sal temprano.",
  Extrema: "Muy dura: solo con experiencia y buena preparación."
};

function describeRoute(r) {
  const where = r.endMunicipality && r.endMunicipality !== r.municipality ? `de ${r.municipality} a ${r.endMunicipality}` : `por ${r.municipality || "La Palma"}`;
  const kind = r.activity === "caminar" ? (r.circular ? "Ruta circular" : "Ruta lineal") : r.activity === "btt" ? "Ruta en BTT" : "Ruta en bici de carretera";
  const base = `${kind} ${where}: ${formatKm(r.km)} con ${formatM(r.up)} de subida, hasta ${formatM(r.maxEle)} de altitud.`;
  return r.highlight ? `${r.highlight} ${base}` : `${base} ${DIFF_TEXT[r.difficulty] || ""}`;
}

// Dibujo simplificado del trazado para la portada de la tarjeta.
function traceSvg(route, W = 300, H = 120) {
  const pts = route.track.flat();
  const lats = pts.map((p) => p[0]), lons = pts.map((p) => p[1]);
  const minLat = Math.min(...lats), maxLat = Math.max(...lats), minLon = Math.min(...lons), maxLon = Math.max(...lons);
  const k = Math.cos(minLat * Math.PI / 180);
  const w = (maxLon - minLon) * k || 1e-4, h = (maxLat - minLat) || 1e-4;
  const scale = Math.min((W - 24) / w, (H - 24) / h);
  const ox = (W - w * scale) / 2, oy = (H - h * scale) / 2;
  const total = pts.length;
  const paths = route.track.map((chain) => {
    const step = Math.max(1, Math.ceil(chain.length / Math.max(8, 160 * chain.length / total)));
    const sampled = chain.filter((_, i) => i % step === 0 || i === chain.length - 1);
    return sampled.map(([la, lo], i) => `${i ? "L" : "M"}${(ox + (lo - minLon) * k * scale).toFixed(1)},${(oy + (maxLat - la) * scale).toFixed(1)}`).join("");
  }).join("");
  return `<svg class="card-trace" viewBox="0 0 ${W} ${H}" aria-hidden="true"><path d="${paths}" fill="none" stroke="rgba(0,0,0,.25)" stroke-width="7" stroke-linecap="round" stroke-linejoin="round"/><path d="${paths}" fill="none" stroke="#fff" stroke-width="3.5" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
}

function routeCard(r, { wide = false, distanceM = null } = {}) {
  const done = rewards.isCompleted(r.id);
  const time = formatDuration(rewards.estimateHours(r));
  return `<article class="flip-card${wide ? " wide" : ""}" tabindex="0" role="button" aria-haspopup="dialog" aria-label="${escapeHtml(r.name)}: toca para ver más información" data-card-route="${r.id}">
    <div class="flip-inner">
      <div class="flip-face flip-front">
        <div class="card-art" style="--c:${routeColor(r)}">
          ${traceSvg(r)}
          <span class="card-badges">${isFamily(r) ? '<span>👨‍👩‍👧 Familia</span>' : ""}${r.tops ? "<span>⭐ Top</span>" : ""}${r.status ? '<span class="warn">⚠ Aviso</span>' : ""}</span>
          <span class="card-activity" aria-hidden="true">${ACTIVITY[r.activity].icon}</span>
          ${done ? '<span class="card-done">✓ Hecha</span>' : ""}
        </div>
        <div class="card-body">
          <strong class="card-title" title="${escapeHtml(r.name)}">${escapeHtml(r.name)}</strong>
          <small class="card-sub">${escapeHtml(r.municipality || "")}${distanceM != null ? ` · a ${fmtDist(distanceM)}` : ""}${r.code ? ` · ${escapeHtml(r.code)}` : ""}</small>
          <div class="card-stats"><span><b>${formatKm(r.km)}</b>distancia</span><span><b>${time}</b>tiempo</span><span><b>${formatM(r.up)}</b>subida</span></div>
          <span class="flip-hint">Toca para ver más ↻</span>
        </div>
      </div>
    </div>
  </article>`;
}

function placeCard(p, distanceM = null) {
  const cat = PLACE_CATS[p.cat] || { icon: "📍", label: "Lugar" };
  const cp = checkpointByPlace.get(p.id);
  const got = cp && rewards.hasStamp(cp.id);
  return `<article class="flip-card" tabindex="0" role="button" aria-haspopup="dialog" aria-label="${escapeHtml(p.name)}: toca para ver más información" data-card-place="${p.id}">
    <div class="flip-inner">
      <div class="flip-face flip-front">
        <div class="card-art place-art poi-${p.cat}">
          <span class="place-big" aria-hidden="true">${cat.icon}</span>
          <span class="card-badges">${cp ? `<span>🏅 +${cp.points}</span>` : ""}</span>
          ${got ? '<span class="card-done">✓ Sellado</span>' : ""}
        </div>
        <div class="card-body">
          <strong class="card-title" title="${escapeHtml(p.name)}">${escapeHtml(p.name)}</strong>
          <small class="card-sub">${cat.label} · ${escapeHtml(p.municipality || "")}${distanceM != null ? ` · a ${fmtDist(distanceM)}` : ""}</small>
          <div class="card-stats"><span><b>${p.ele ? formatM(p.ele) : "—"}</b>altitud</span><span><b>${cp ? `+${cp.points}` : "—"}</b>sello</span></div>
          <span class="flip-hint">Toca para ver más ↻</span>
        </div>
      </div>
    </div>
  </article>`;
}

// ---------- tarjeta abierta en grande (con fotos reales de la zona) ----------
function routeCardDetail(r, wide) {
  const time = formatDuration(rewards.estimateHours(r));
  const done = rewards.isCompleted(r.id);
  return `<div class="cm-art" style="--c:${routeColor(r)}">
      ${traceSvg(r, 520, 170)}
      <span class="card-badges">${isFamily(r) ? '<span>👨‍👩‍👧 Familia</span>' : ""}${r.tops ? "<span>⭐ Top</span>" : ""}${done ? "<span>✓ Hecha</span>" : ""}</span>
    </div>
    <div class="cm-body">
      <small class="cm-eyebrow">${ACTIVITY[r.activity].icon} ${escapeHtml(ACTIVITY[r.activity].label || "Ruta")}${r.code ? ` · ${escapeHtml(r.code)}` : ""}${r.municipality ? ` · ${escapeHtml(r.municipality)}` : ""}</small>
      <h2 class="cm-title" id="cardModalTitle">${escapeHtml(r.name)}</h2>
      ${r.status ? `<p class="cm-warn">⚠ ${escapeHtml(r.status)}</p>` : ""}
      <div class="back-weather" data-card-weather>⛅ Mirando el tiempo…</div>
      <div class="card-stats"><span><b>${formatKm(r.km)}</b>distancia</span><span><b>${time}</b>tiempo</span><span><b>${formatM(r.up)}</b>subida</span><span><b>${formatM(r.maxEle)}</b>altitud máx.</span></div>
      <div class="back-facts">
        <span class="difficulty ${difficultyClass(r.difficulty)}">${DIFF_FACE[r.difficulty] || ""} Dificultad ${String(r.difficulty).toLowerCase()}</span>
        <span>${r.circular ? "🔁 Circular" : "➡️ Lineal"}</span>
        <span>✦ +${rewards.routePoints(r)} pts</span>
      </div>
      <p class="cm-text">${escapeHtml(describeRoute(r))}</p>
      <div class="cm-actions">
        ${wide ? "" : `<button class="primary-button" type="button" data-open-route="${r.id}">Ver la ruta</button>`}
        <a class="secondary-button" href="${directionsUrl(r.start)}" target="_blank" rel="noreferrer">🚗 Cómo llegar</a>
      </div>
    </div>`;
}

function placeCardDetail(p) {
  const cat = PLACE_CATS[p.cat] || { icon: "📍", label: "Lugar" };
  const cp = checkpointByPlace.get(p.id);
  const got = cp && rewards.hasStamp(cp.id);
  const text = p.desc || `${PLACE_SINGULAR[p.cat] || "Lugar"} en ${p.municipality || "La Palma"}${p.ele ? `, a ${formatNumber(p.ele)} m de altitud` : ""}.`;
  return `<div class="cm-art place-art poi-${p.cat}">
      <span class="place-big" aria-hidden="true">${cat.icon}</span>
      <span class="card-badges">${got ? "<span>✓ Sellado</span>" : ""}</span>
    </div>
    <div class="cm-body">
      <small class="cm-eyebrow">${cat.icon} ${escapeHtml(PLACE_SINGULAR[p.cat] || cat.label)}${p.municipality ? ` · ${escapeHtml(p.municipality)}` : ""}</small>
      <h2 class="cm-title" id="cardModalTitle">${escapeHtml(p.name)}</h2>
      ${p.ele || cp ? `<div class="card-stats">${p.ele ? `<span><b>${formatM(p.ele)}</b>altitud</span>` : ""}${cp ? `<span><b>+${cp.points}</b>pts del sello</span>` : ""}</div>` : ""}
      <p class="cm-text">${escapeHtml(text)}</p>
      ${cp ? `<p class="cm-note">🏅 Es un punto de sello: ${got ? "ya lo tienes en tu pasaporte." : `al llegar, sella aquí con el GPS o el QR y suma +${cp.points} pts.`}</p>` : ""}
      <div class="cm-actions">
        <button class="primary-button" type="button" data-open-place="${p.id}">Ver en el mapa</button>
        <a class="secondary-button" href="${directionsUrl([p.lat, p.lon])}" target="_blank" rel="noreferrer">🚗 Cómo llegar</a>
      </div>
    </div>`;
}

async function loadCardWeather(box, route) {
  if (!box || !route) return;
  try {
    const w = await fetchWeather(route.start, route.profile[0]);
    const [icon, text] = WEATHER[w.current.weather_code] || ["⛅", ""];
    box.innerHTML = `<span class="weather-icon">${icon}</span><span><b>${Math.round(w.current.temperature_2m)}°</b> ${text} en el inicio<br><small>💧 ${w.daily.precipitation_probability_max[0] ?? 0}% de lluvia hoy · 💨 ${Math.round(w.current.wind_speed_10m)} km/h</small></span>`;
  } catch {
    box.textContent = "Tiempo no disponible ahora mismo";
  }
}

// Fotos libres (Wikimedia Commons) hechas cerca del punto.
const photoCache = new Map();
const NOT_PHOTO = /\b(map|mapa|plano|logo|escudo|coat of arms|diagram|flag|bandera|locator|sign|cartel|señal)\b/i;
async function nearbyPhotos(lat, lon, radius = 2500) {
  const key = `${lat.toFixed(3)},${lon.toFixed(3)},${radius}`;
  if (photoCache.has(key)) return photoCache.get(key);
  const url = `https://commons.wikimedia.org/w/api.php?action=query&format=json&origin=*&generator=geosearch&ggsnamespace=6&ggscoord=${lat}|${lon}&ggsradius=${radius}&ggslimit=30&prop=imageinfo&iiprop=url|mime|extmetadata&iiurlwidth=960&iiextmetadatafilter=Artist|LicenseShortName`;
  const job = fetch(url).then((r) => r.json()).then((data) => Object.values(data.query?.pages || {})
    .filter((p) => p.imageinfo?.[0]?.mime === "image/jpeg" && !NOT_PHOTO.test(p.title))
    .sort((a, b) => (a.index ?? 0) - (b.index ?? 0))
    .slice(0, 6)
    .map((p) => {
      const info = p.imageinfo[0];
      const meta = info.extmetadata || {};
      const strip = (html) => { const d = document.createElement("div"); d.innerHTML = html || ""; return d.textContent.trim(); };
      const src = info.thumburl || info.url;
      return { src, thumb: src.includes("/960px-") ? src.replace("/960px-", "/250px-") : src, page: info.descriptionurl, author: strip(meta.Artist?.value).slice(0, 60) || "Autor desconocido", license: strip(meta.LicenseShortName?.value) };
    })).catch(() => []);
  photoCache.set(key, job);
  return job;
}

const cardModal = { el: null, source: null };
function cardModalEl() {
  if (cardModal.el) return cardModal.el;
  const el = document.createElement("div");
  el.className = "card-modal";
  el.hidden = true;
  el.innerHTML = `<div class="cm-backdrop" data-cm-close><div class="cm-photo"></div><div class="cm-photo"></div></div>
    <div class="cm-stage">
      <article class="cm-card" role="dialog" aria-modal="true" aria-labelledby="cardModalTitle">
        <button class="cm-close" type="button" data-cm-close aria-label="Cerrar">×</button>
        <div class="cm-content"></div>
      </article>
      <div class="cm-photos" aria-label="Fotos de la zona"></div>
    </div>`;
  el.addEventListener("click", (e) => {
    if (e.target.closest("[data-cm-close]") || e.target.classList.contains("cm-stage")) closeCardModal();
    const thumb = e.target.closest("[data-cm-photo]");
    if (thumb) showCardPhoto(Number(thumb.dataset.cmPhoto));
  });
  el.addEventListener("keydown", (e) => {
    if (e.key === "Escape") { e.stopPropagation(); closeCardModal(); }
    if (e.key === "Tab") {
      const items = $$("button, a[href], [tabindex='0']", el).filter((x) => x.offsetParent);
      const first = items[0], last = items[items.length - 1];
      if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
    }
  });
  document.body.append(el);
  cardModal.el = el;
  return el;
}

function showCardPhoto(i) {
  const el = cardModal.el, photos = cardModal.photos || [];
  const p = photos[i];
  if (!p) return;
  const layers = $$(".cm-photo", el);
  const next = layers.find((l) => !l.classList.contains("show")) || layers[0];
  const img = new Image();
  img.onload = () => {
    if (cardModal.el.hidden) return;
    next.style.backgroundImage = `url("${p.src.replace(/"/g, "%22")}")`;
    layers.forEach((l) => l.classList.toggle("show", l === next));
  };
  img.src = p.src;
  $$("[data-cm-photo]", el).forEach((b) => b.setAttribute("aria-pressed", String(Number(b.dataset.cmPhoto) === i)));
  const credit = $(".cm-credit", el);
  if (credit) credit.innerHTML = `📷 <a href="${p.page}" target="_blank" rel="noreferrer">${escapeHtml(p.author)}${p.license ? ` · ${escapeHtml(p.license)}` : ""}</a> · Wikimedia Commons`;
}

const reducedMotion = () => matchMedia("(prefers-reduced-motion: reduce)").matches;

function openCardModal(card) {
  const route = card.dataset.cardRoute ? routeById(card.dataset.cardRoute) : null;
  const place = card.dataset.cardPlace ? PLACES.find((p) => String(p.id) === card.dataset.cardPlace) : null;
  if (!route && !place) return;
  const el = cardModalEl();
  const box = $(".cm-content", el);
  box.innerHTML = route ? routeCardDetail(route, card.classList.contains("wide")) : placeCardDetail(place);
  $$(".cm-photo", el).forEach((l) => { l.classList.remove("show"); l.style.backgroundImage = ""; });
  $(".cm-photos", el).innerHTML = "";
  cardModal.photos = [];
  cardModal.source = card;
  el.hidden = false;
  el.classList.remove("closing");
  document.body.classList.add("card-modal-open");
  $(".cm-card", el).scrollTop = 0;
  if (route) loadCardWeather($("[data-card-weather]", el), route);

  // La tarjeta "sale" de su sitio y se da la vuelta hasta el centro.
  const cmCard = $(".cm-card", el);
  if (!reducedMotion()) {
    const from = card.getBoundingClientRect(), to = cmCard.getBoundingClientRect();
    const dx = from.left + from.width / 2 - (to.left + to.width / 2);
    const dy = from.top + from.height / 2 - (to.top + to.height / 2);
    const s = Math.max(0.3, from.width / to.width);
    card.style.visibility = "hidden";
    cmCard.animate([
      { transform: `translate(${dx}px, ${dy}px) scale(${s}) rotateY(-180deg)` },
      { transform: "none" }
    ], { duration: 620, easing: "cubic-bezier(.3, .75, .25, 1)" });
  }
  setTimeout(() => $(".cm-close", el).focus({ preventScroll: true }), 40);

  // Fotos de la zona al fondo (si no hay, se queda el fondo desenfocado).
  const [lat, lon] = route ? route.start : [place.lat, place.lon];
  const target = card;
  nearbyPhotos(lat, lon, route ? 3000 : 2000).then(async (photos) => {
    if (!photos.length) photos = await nearbyPhotos(lat, lon, 8000);
    if (cardModal.source !== target || el.hidden || !photos.length) return;
    cardModal.photos = photos;
    $(".cm-photos", el).innerHTML = `${photos.length > 1 ? `<div class="cm-thumbs">${photos.map((p, i) => `<button type="button" data-cm-photo="${i}" aria-label="Ver foto ${i + 1}" aria-pressed="false" style="background-image:url('${p.thumb.replace(/'/g, "%27")}')"></button>`).join("")}</div>` : ""}<small class="cm-credit"></small>`;
    showCardPhoto(0);
  });
}

function closeCardModal(instant = false) {
  const el = cardModal.el;
  if (!el || el.hidden) return;
  const card = cardModal.source;
  cardModal.source = null;
  const done = () => {
    el.hidden = true;
    el.classList.remove("closing");
    document.body.classList.remove("card-modal-open");
    if (card) { card.style.visibility = ""; if (!instant) card.focus({ preventScroll: true }); }
  };
  if (instant || reducedMotion()) { done(); return; }
  el.classList.add("closing");
  const cmCard = $(".cm-card", el);
  const from = card?.isConnected ? card.getBoundingClientRect() : null;
  const to = cmCard.getBoundingClientRect();
  const visible = from && from.bottom > 0 && from.top < innerHeight && from.width > 0;
  const end = visible
    ? { transform: `translate(${from.left + from.width / 2 - (to.left + to.width / 2)}px, ${from.top + from.height / 2 - (to.top + to.height / 2)}px) scale(${Math.max(0.3, from.width / to.width)}) rotateY(180deg)` }
    : { transform: "scale(.9)", opacity: 0 };
  cmCard.animate([{ transform: "none", opacity: 1 }, end], { duration: 420, easing: "cubic-bezier(.5, 0, .75, .3)", fill: "forwards" }).finished.then(() => {
    done();
    cmCard.getAnimations().forEach((a) => a.cancel());
  });
}

// ---------- listados de cada idea ----------
function featuredSort(list) {
  const rank = (r) => { const i = FEATURED.indexOf(r.id); return (i === -1 ? 999 : i) + (r.tops ? 0 : 50) + (r.status ? 300 : 0) + (r.network2026 === false ? 500 : 0); };
  return list.sort((a, b) => rank(a) - rank(b) || a.km - b.km);
}

function showCollection({ eyebrow, title, intro, top = "", cards, foot = "" }) {
  $("#collectionEyebrow").textContent = eyebrow;
  $("#collectionTitle").textContent = title;
  $("#collectionIntro").textContent = intro || "";
  $("#collectionTop").innerHTML = top;
  ui.collection = { cards, limit: 12, foot };
  renderCollectionCards();
  if ($("#collectionModal").hidden) openModal("collectionModal");
  $("#collectionModal .modal-dialog").scrollTop = 0;
}

function renderCollectionCards() {
  const { cards, limit, foot } = ui.collection;
  if (!cards) { $("#collectionGrid").innerHTML = ""; $("#collectionFoot").innerHTML = foot || ""; return; }
  $("#collectionGrid").innerHTML = cards.length ? cards.slice(0, limit).join("") : '<p class="empty-message">No hay nada que mostrar aquí todavía.</p>';
  $("#collectionFoot").innerHTML = (cards.length > limit ? `<button class="more-button" type="button" data-collection-more>Ver más (${cards.length - limit})</button>` : "") + foot;
}

async function openCollection(id) {
  const preset = PRESETS[id];
  if (!preset) return;
  if (preset.plans) { goTo("planes"); return; }
  const mapButton = `<button class="secondary-button" type="button" data-preset-map="${id}">🗺️ Ver en el mapa</button>`;
  if (preset.place) {
    const list = PLACES.filter((p) => p.cat === preset.place).sort((a, b) => (isMajorPlace(b) ? 1 : 0) - (isMajorPlace(a) ? 1 : 0) || (b.desc ? 1 : 0) - (a.desc ? 1 : 0) || a.name.localeCompare(b.name, "es"));
    showCollection({ eyebrow: `${preset.icon} ${list.length} LUGARES`, title: preset.label, intro: `${preset.hint}. Toca una tarjeta para ver más.`, cards: list.map((p) => placeCard(p)), foot: mapButton });
    return;
  }
  if (preset.near) {
    showToast("Buscando rutas cerca de ti…");
    let pos;
    try { pos = await getPosition(); } catch { showToast("No pudimos acceder a tu ubicación. Revisa los permisos del navegador.", 5000); return; }
    const here = [pos.coords.latitude, pos.coords.longitude];
    ui.userLocation = ui.position = here;
    const list = ROUTES.filter((r) => !r.guided && r.network2026 !== false).map((r) => ({ r, d: distance(here, r.start) })).sort((a, b) => a.d - b.d).slice(0, 24);
    showCollection({ eyebrow: "📍 CERCA DE TI", title: "Rutas cerca de mí", intro: "Ordenadas por la distancia hasta su inicio.", cards: list.map(({ r, d }) => routeCard(r, { distanceM: d })), foot: mapButton });
    return;
  }
  const list = featuredSort(ROUTES.filter((r) => r.activity === preset.activity && preset.test(r)));
  showCollection({ eyebrow: `${preset.icon} ${list.length} ${list.length === 1 ? "RUTA" : "RUTAS"}`, title: preset.label, intro: `${preset.hint}. Toca una tarjeta para darle la vuelta.`, cards: list.map((r) => routeCard(r)), foot: mapButton });
}

// ---------- pasaportes por niveles ----------
const PASSPORTS = [
  { id: "principiante", track: "pie", icon: "🥾", name: "Senderista principiante", color: "#3f9a4a", intro: "Cinco paseos fáciles para empezar, perfectos para ir en familia.", routes: ["osm-9308729", "pr-2-2", "sl-110", "sl-103", "sl-132"], bonus: 100, offer: "helado-llanos", prize: "Helado artesano de gofio" },
  { id: "explorador", track: "pie", icon: "🧭", name: "Senderista explorador", color: "#2f6fd6", intro: "Clásicos de la isla: laurisilva, salinas, el Bejenado y la costa de Tijarafe.", routes: ["pr-5-1", "pr-16-1", "pr-13-3", "pr-12-2", "pr-9-2"], bonus: 200, offer: "cafe-barraquito", prize: "Barraquito + dulce de almendra" },
  { id: "montanero", track: "pie", icon: "⛰️", name: "Montañero", color: "#b5542f", intro: "Grandes rutas: la Caldera, la Ruta de los Volcanes y las cumbres.", routes: ["gr131-3", "gr131-2", "pr-13", "pr-3", "pr-16"], bonus: 400, offer: "vino-fuencaliente", prize: "Cata de vino volcánico 2×1" },
  { id: "leyenda", track: "pie", icon: "🏆", name: "Leyenda de La Palma", color: "#3a3228", intro: "Del mar al Roque de Los Muchachos y el Camino Real de la Costa.", routes: ["gr131-1", "gr130-2", "gr130-3", "gr130-4", "gr130-6"], bonus: 800, offer: "tienda-montana", prize: "15 % en material de montaña" },
  { id: "ciclista", track: "bici", icon: "🚴", name: "Ciclista de La Palma", color: "#8a4fd0", intro: "Pistas BTT desde El Pilar y los puertos más bonitos en carretera.", routes: ["btt-2", "btt-7", "subida-time", "cima-sc10-1", "norte-tilos"], bonus: 300, offer: "bici-revision", prize: "Revisión de bici gratis" }
].map((p) => ({ ...p, routes: p.routes.filter((id) => routeById(id)) }));
const HIKING = PASSPORTS.filter((p) => p.track === "pie");

function passportState(p) {
  const done = p.routes.filter((id) => rewards.isCompleted(id)).length;
  const claimed = rewards.passportClaimed(p.id);
  const i = HIKING.indexOf(p);
  const locked = i > 0 && !rewards.passportClaimed(HIKING[i - 1].id) && !claimed;
  const status = claimed ? "claimed" : done === p.routes.length ? "ready" : locked ? "locked" : "active";
  return { done, total: p.routes.length, claimed, status };
}

function renderPassportBooks() {
  const lastClaimed = [...HIKING].reverse().find((p) => rewards.passportClaimed(p.id));
  const next = HIKING.find((p) => !rewards.passportClaimed(p.id));
  const nextState = next && passportState(next);
  $("#hikerLevel").innerHTML = `<span class="level-emblem" style="--c:${lastClaimed?.color || "#a3ab9c"}">${lastClaimed?.icon || "👣"}</span>
    <span class="level-text"><small>Tu nivel</small><strong>${lastClaimed ? lastClaimed.name : "Recién llegado"}</strong>
    ${next ? `<span class="level-mini-bar"><i style="width:${Math.round(nextState.done / nextState.total * 100)}%"></i></span><small>${nextState.done}/${nextState.total} rutas para <b>${next.name}</b></small>` : "<small>¡Has completado todos los pasaportes!</small>"}</span>`;
  $("#passportBooks").innerHTML = PASSPORTS.map((p) => {
    const st = passportState(p);
    const label = { claimed: "✓ Conseguido", ready: "🎁 ¡Recoge tu premio!", locked: "🔒 Completa el anterior", active: st.done ? "En marcha" : "Empieza aquí" }[st.status];
    return `<button class="passport-book ${st.status}" type="button" style="--c:${p.color}" data-passport="${p.id}">
      <span class="book-cover">
        <span class="book-kicker">PASAPORTE${p.track === "bici" ? " · BICI" : ""}</span>
        <span class="book-emblem" aria-hidden="true">${p.icon}</span>
        <strong>${p.name}</strong>
      </span>
      <span class="book-page">
        <span class="book-dots" aria-label="${st.done} de ${st.total} rutas">${p.routes.map((id) => `<i class="${rewards.isCompleted(id) ? "on" : ""}"></i>`).join("")}</span>
        <small>${st.done}/${st.total} rutas</small>
        <span class="book-prize">🎁 ${escapeHtml(p.prize)}</span>
        <span class="book-state">${label}</span>
      </span>
    </button>`;
  }).join("");
}

function openPassport(id) {
  const p = PASSPORTS.find((x) => x.id === id);
  if (!p) return;
  const st = passportState(p);
  const top = `<div class="passport-prize ${st.status}" style="--c:${p.color}">
    <span class="prize-emblem" aria-hidden="true">${p.icon}</span>
    <div class="prize-text">
      <strong>${st.done}/${st.total} rutas completadas</strong>
      <span class="level-mini-bar"><i style="width:${Math.round(st.done / st.total * 100)}%"></i></span>
      <small>Premio: <b>${escapeHtml(p.prize)}</b> + ${p.bonus} pts${st.claimed ? ` · conseguido el ${new Date(st.claimed).toLocaleDateString("es-ES")}` : ""}</small>
      ${st.status === "locked" ? `<small>🔒 Puedes ir haciendo rutas, pero el premio se desbloquea al terminar el pasaporte anterior.</small>` : ""}
    </div>
    ${st.status === "ready" ? `<button class="primary-button" type="button" data-claim-passport="${p.id}">🎁 Recoger premio</button>` : ""}
  </div>`;
  showCollection({ eyebrow: `PASAPORTE${p.track === "bici" ? " · BICI" : ""} · ${p.routes.length} RUTAS`, title: `${p.icon} ${p.name}`, intro: p.intro, top, cards: p.routes.map((rid) => routeCard(routeById(rid))) });
}

function claimPassportPrize(id) {
  const p = PASSPORTS.find((x) => x.id === id);
  if (!p || passportState(p).status !== "ready") return;
  const result = rewards.claimPassport(p, ROUTES);
  if (!result) return;
  closeModal($("#collectionModal"));
  renderAll();
  const offer = rewards.PARTNER_OFFERS.find((o) => o.id === p.offer);
  showGeneric({
    eyebrow: "¡PASAPORTE COMPLETADO!",
    title: `Ya eres ${p.name}.`,
    html: `<div class="celebration">
      <div class="big-stamp" style="border-color:${p.color};color:${p.color}"><span>${p.icon}</span><small>Nivel</small><b>${new Date().toLocaleDateString("es-ES")}</b></div>
      <div class="celebration-points"><span>✦</span><strong>+${result.points}</strong><small>puntos</small></div>
      ${offer ? `<p>🎁 Te hemos guardado un regalo en tu cartera:<br><strong>${escapeHtml(offer.title)}</strong> en ${escapeHtml(offer.partner)} (socio de ejemplo).</p>` : ""}
      <div class="detail-actions"><a class="primary-button" href="#recompensas" data-close>Ver mi cartera</a><button class="secondary-button" type="button" data-close>Seguir</button></div>
    </div>`
  });
}

// ---------- planes de un día: rutas + lugares + comercio local encadenados ----------
// Cada parada: { ruta: id } | { lugar: nombre exacto, cat } | { comercio: [tipos], label, near?: [lat, lon], nearLabel? }
const PLANS = [
  {
    id: "sur-volcanes", icon: "🌋", color: "#c0553a", title: "Volcanes del sur en familia", zone: "Fuencaliente", duration: "1 día", start: "09:30", tags: ["👨‍👩‍👧 Familia"],
    intro: "Un paseo fácil entre volcanes, el cráter de San Antonio, las salinas junto al faro, comida en Fuencaliente y un brindis con vino volcánico.",
    bonus: 150, offer: "vino-fuencaliente", prize: "Cata de vino volcánico 2×1",
    stops: [
      { ruta: "sl-110", note: "Paseo corto y llano por la Montaña de Los Faros." },
      { lugar: "Mirador Volcán de San Antonio", cat: "mirador", min: 60, note: "Borde del cráter y centro de visitantes del volcán." },
      { lugar: "Nuevo Faro de Fuencaliente", cat: "faro", min: 45, note: "Salinas de Fuencaliente y la costa de lava de 1971." },
      { comercio: ["restaurante"], label: "Comida", min: 75, note: "Prueba las papas arrugadas con mojo y el queso palmero." },
      { comercio: ["bodega"], label: "Cata de vino", min: 45, note: "Malvasía y vinos de suelo volcánico." }
    ]
  },
  {
    id: "noreste-bosque", icon: "🌳", color: "#3f7d4a", title: "Bosques y charcos del noreste", zone: "Puntallana · San Andrés y Sauces", duration: "1 día", start: "09:00", tags: ["🌿 Naturaleza"],
    intro: "Laurisilva del Cubo de La Galga por la mañana, comida en Los Sauces, el bosque de Los Tilos y baño en las piscinas naturales del Charco Azul.",
    bonus: 200, offer: "cafe-barraquito", prize: "Barraquito + dulce de almendra",
    stops: [
      { ruta: "pr-5-1", note: "Si vas con niños, haz solo el tramo del Cubo (ida y vuelta)." },
      { comercio: ["restaurante"], label: "Comida", min: 75, near: [28.8030, -17.7700], nearLabel: "en Los Sauces" },
      { lugar: "Los Tilos", cat: "recreativa", min: 45, note: "Reserva de la Biosfera: paseo corto entre tilos y helechos." },
      { lugar: "Charco Azul", cat: "playa", min: 90, note: "Piscinas naturales: báñate solo si el mar está en calma." },
      { comercio: ["dulceria", "cafe"], label: "Café y dulces", min: 30 }
    ]
  },
  {
    id: "caldera", icon: "⛰️", color: "#2f6fd6", title: "Asómate a la Caldera", zone: "El Paso · Los Llanos", duration: "1 día", start: "09:30", tags: ["🥾 Fácil"],
    intro: "Centro de visitantes del Parque Nacional, el mirador de La Cumbrecita sobre la Caldera, petroglifos, comida en El Paso, merienda en Los Llanos y atardecer en El Time.",
    bonus: 200, offer: "helado-llanos", prize: "Helado artesano de gofio",
    stops: [
      { lugar: "Caldera de Taburiente", cat: "info", min: 30, note: "Centro de visitantes del Parque Nacional: pregunta por el acceso en coche a La Cumbrecita, que requiere reserva." },
      { ruta: "osm-9308729", note: "Sendero sencillo con vistas al interior de la Caldera." },
      { lugar: "Mirador de la Cumbrecita", cat: "mirador", min: 20 },
      { lugar: "Acceso a los petroglifos de La Fajana", cat: "arqueologia", min: 40, note: "Grabados de los antiguos benahoaritas." },
      { comercio: ["restaurante"], label: "Comida", min: 75, near: [28.6505, -17.8790], nearLabel: "en El Paso" },
      { comercio: ["heladeria", "dulceria", "cafe"], label: "Merienda", min: 30, near: [28.6580, -17.9165], nearLabel: "en Los Llanos" },
      { lugar: "Mirador El Time", cat: "mirador", min: 40, note: "Uno de los mejores atardeceres de la isla.", sunset: true }
    ]
  },
  {
    id: "ruta-volcanes", icon: "🔥", color: "#8a3b26", title: "La Ruta de los Volcanes", zone: "El Pilar → Fuencaliente", duration: "1 día", start: "08:00", tags: ["💪 Exigente"],
    intro: "La gran travesía de Cumbre Vieja de norte a sur, con final dulce: vino y cena en Fuencaliente.",
    bonus: 300, offer: "vino-fuencaliente", prize: "Cata de vino volcánico 2×1",
    stops: [
      { lugar: "Cumbre Vieja El Pilar", cat: "info", min: 15, note: "Ruta lineal: organiza la vuelta (taxi o guagua) antes de salir." },
      { ruta: "gr131-3" },
      { comercio: ["bodega"], label: "Brindis volcánico", min: 45 },
      { comercio: ["restaurante"], label: "Cena", min: 75 }
    ]
  },
  {
    id: "capital", icon: "🏛️", color: "#8a5a2b", title: "Santa Cruz, molinos y playa", zone: "Santa Cruz · Breña Baja", duration: "1 día", start: "09:30", tags: ["👨‍👩‍👧 Familia", "🛍️ Compras"],
    intro: "Ruta circular de los molinos, el santuario de Las Nieves, comida y dulces en la capital, compras locales y tarde de playa en Los Cancajos.",
    bonus: 150, offer: "artesania-brena", prize: "5 % en artesanía local",
    stops: [
      { ruta: "pr-2-2" },
      { lugar: "Museo Camarin de la Virgen de las Nieves", cat: "cultura", min: 30, note: "Santuario de Las Nieves, patrona de la isla." },
      { comercio: ["restaurante"], label: "Comida", min: 75, near: [28.6835, -17.7642], nearLabel: "en Santa Cruz" },
      { comercio: ["dulceria"], label: "Dulces palmeros", min: 20, near: [28.6835, -17.7642], nearLabel: "en Santa Cruz", note: "Rapaduras, marquesotes y bienmesabe." },
      { comercio: ["tienda"], label: "Productos de la isla", min: 30, near: [28.6835, -17.7642], nearLabel: "en Santa Cruz" },
      { lugar: "Playa los Cancajos", cat: "playa", min: 90 }
    ]
  },
  {
    id: "bici-time", icon: "🚴", color: "#8a4fd0", title: "Pedalea hasta El Time", zone: "Los Llanos · Tazacorte", duration: "Medio día", start: "09:00", tags: ["🚴 Bici"], travel: "bici",
    intro: "Subida en bici al mirador de El Time, café con vistas, bajada al Puerto de Tazacorte para comer pescado y helado de vuelta en Los Llanos.",
    bonus: 200, offer: "bici-revision", prize: "Revisión de bici gratis",
    stops: [
      { ruta: "subida-time" },
      { lugar: "Mirador El Time", cat: "mirador", min: 20 },
      { comercio: ["cafe", "bar"], label: "Café con vistas", min: 30 },
      { comercio: ["restaurante"], label: "Comida en el puerto", min: 75, near: [28.6476, -17.9443], nearLabel: "en el Puerto de Tazacorte", note: "Pescado del día." },
      { comercio: ["heladeria", "dulceria"], label: "Helado de vuelta", min: 20, after: "14:30", near: [28.6580, -17.9165], nearLabel: "en Los Llanos" }
    ]
  },
  {
    id: "cumbres-estrellas", icon: "✨", color: "#3c4f8a", title: "Cumbres y estrellas", zone: "Roque de Los Muchachos · Puntagorda", duration: "Tarde y noche", startBeforeSunset: 150, tags: ["🌌 Starlight"],
    intro: "Miradores sobre la Caldera, los telescopios del Roque, atardecer por encima de las nubes y cena en el norte.",
    bonus: 150, offer: "queso-garafia", prize: "Degustación de queso palmero",
    stops: [
      { lugar: "Mirador de Los Andenes", cat: "mirador", min: 20, note: "Lleva abrigo: arriba hace frío incluso en verano." },
      { lugar: "Observatorio del Roque de los Muchachos", cat: "astro", min: 30, note: "Telescopios por fuera; las visitas guiadas se reservan aparte." },
      { lugar: "Mirador del Roque de Los Muchachos", cat: "mirador", min: 50, note: "Atardecer sobre el mar de nubes.", sunset: true },
      { comercio: ["restaurante"], label: "Cena", min: 75, near: [28.7726, -17.9416], nearLabel: "en Puntagorda", note: "Baja con calma: carretera de montaña de noche." }
    ]
  }
];

// Hora mínima por tipo de parada (no se come a las 11:30).
const MEAL_AFTER = { Comida: "13:00", "Comida en el puerto": "13:00", Cena: "19:30" };

// Puesta de sol aproximada (minutos, hora local de Canarias) para hoy.
function sunsetMinutes(lat, lon, date = new Date()) {
  const rad = Math.PI / 180;
  const day = Math.floor((Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) - Date.UTC(date.getFullYear(), 0, 0)) / 864e5);
  const decl = -23.44 * Math.cos(rad * 360 / 365 * (day + 10));
  const ha = Math.acos(-Math.tan(lat * rad) * Math.tan(decl * rad)) / rad;
  const B = rad * 360 / 365 * (day - 81);
  const eot = 9.87 * Math.sin(2 * B) - 7.53 * Math.cos(B) - 1.5 * Math.sin(B);
  const utc = 720 - 4 * lon - eot + 4 * ha + 4;
  const canary = new Intl.DateTimeFormat("en-GB", { timeZone: "Atlantic/Canary", hour: "2-digit", hourCycle: "h23" }).format(new Date(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate(), 12)));
  return utc + (Number(canary) - 12) * 60;
}

const BIZ_POINTS = 10;
const toMin = (hhmm) => { const [h, m] = hhmm.split(":").map(Number); return h * 60 + m; };
const hhmm = (min) => `${String(Math.floor(min / 60) % 24).padStart(2, "0")}:${String(Math.round(min % 60)).padStart(2, "0")}`;

function pickBusinesses(kinds, near, used) {
  return BUSINESSES
    .filter((b) => kinds.includes(b.kind) && b.name && !used.has(b.id))
    .map((b) => ({ b, d: distance(near, [b.lat, b.lon]) - (b.onTrail ? 300 : 0) - (b.web ? 100 : 0) }))
    .filter((x) => x.d < 7000)
    .sort((a, b) => a.d - b.d)
    .slice(0, 3)
    .map((x) => x.b);
}

// Convierte la definición en paradas concretas (con comercios reales cercanos) y horario.
function resolvePlan(plan) {
  const used = new Set();
  let prev = null;
  const firstPoint = (() => { const d = plan.stops[0]; if (d.ruta) return routeById(d.ruta)?.start; const p = PLACES.find((x) => x.name === d.lugar); return p ? [p.lat, p.lon] : [28.68, -17.86]; })();
  const sunset = sunsetMinutes(firstPoint[0], firstPoint[1]);
  const startAt = plan.startBeforeSunset ? Math.round((sunset - plan.startBeforeSunset) / 15) * 15 : toMin(plan.start);
  let clock = startAt;
  const stops = [];
  plan.stops.forEach((def) => {
    let stop = null;
    if (def.ruta) {
      const r = routeById(def.ruta);
      if (!r) return;
      stop = { type: "ruta", key: `r:${r.id}`, route: r, title: r.name, icon: ACTIVITY[r.activity].icon, kind: `Ruta · ${formatKm(r.km)} · ${r.difficulty}`, point: r.start, endPoint: r.circular ? r.start : r.end, minutes: Math.round(rewards.estimateHours(r) * 60), note: def.note || (r.circular ? "" : "Ruta lineal: organiza la vuelta o regresa por el mismo camino.") };
    } else if (def.lugar) {
      const p = PLACES.find((x) => x.name === def.lugar && (!def.cat || x.cat === def.cat)) || PLACES.find((x) => x.name === def.lugar);
      if (!p) return;
      const cat = PLACE_CATS[p.cat] || { icon: "📍", label: "Lugar" };
      stop = { type: "lugar", key: `p:${slugify(p.name)}`, place: p, cp: checkpointByPlace.get(p.id), title: p.name, icon: cat.icon, kind: PLACE_SINGULAR[p.cat] || "Lugar", point: [p.lat, p.lon], minutes: def.min || 30, note: def.note || "", sunset: def.sunset };
    } else if (def.comercio) {
      const near = def.near || prev;
      if (!near) return;
      const [main, ...alts] = pickBusinesses(def.comercio, near, used);
      if (!main) return;
      used.add(main.id);
      const kind = BIZ_KINDS[main.kind] || { icon: "🛍️", label: "Comercio" };
      const offer = rewards.PARTNER_OFFERS.find((o) => def.comercio.includes(o.kind) && distance(o.at, [main.lat, main.lon]) < 9000);
      stop = { type: "comercio", key: `b:${slugify(main.name)}`, business: main, alts, offer, title: main.name, icon: kind.icon, kind: `${def.label} ${def.nearLabel || ""}`.trim(), point: [main.lat, main.lon], minutes: def.min || 45, note: def.note || "" };
    }
    if (!stop) return;
    if (prev) {
      const d = distance(prev, stop.point);
      if (d < 400) stop.travel = { icon: "🚶", text: `${Math.max(2, Math.round(d / 70))} min a pie` , min: Math.max(2, Math.round(d / 70)) };
      else {
        const km = d * 1.45 / 1000;
        const bike = plan.travel === "bici";
        const min = Math.round(km / (bike ? 16 : 38) * 60) + (bike ? 0 : 5);
        stop.travel = { icon: bike ? "🚴" : "🚗", text: `${min} min ${bike ? "en bici" : "en coche"} · ${formatKm(km)}`, min };
      }
      clock += stop.travel.min;
    }
    const after = def.sunset ? Math.round(sunset - stop.minutes + 10) : (def.after || MEAL_AFTER[def.label]) ? toMin(def.after || MEAL_AFTER[def.label]) : null;
    if (after && after > clock + 10) { stop.wait = after - clock; clock = after; }
    stop.at = clock;
    clock += stop.minutes;
    prev = stop.endPoint || stop.point;
    stops.push(stop);
  });
  return { ...plan, stops, startAt, endAt: clock };
}

let PLAN_LIST = [];
const planById = (id) => PLAN_LIST.find((p) => p.id === id);

function stopDone(plan, stop) {
  if (stop.type === "ruta") return rewards.isCompleted(stop.route.id);
  if (rewards.planVisit(plan.id, stop.key)) return true;
  return stop.type === "lugar" && stop.cp ? rewards.hasStamp(stop.cp.id) : false;
}

function planProgress(plan) {
  const done = plan.stops.filter((s) => stopDone(plan, s)).length;
  const claimed = rewards.passportClaimed(`plan-${plan.id}`);
  return { done, total: plan.stops.length, claimed, ready: done === plan.stops.length && !claimed };
}

function renderPlans() {
  if (!PLAN_LIST.length) return;
  $("#plansGrid").innerHTML = PLAN_LIST.map((plan) => {
    const pr = planProgress(plan);
    const shops = plan.stops.filter((s) => s.type === "comercio").length;
    return `<button class="plan-card${pr.claimed ? " claimed" : pr.ready ? " ready" : ""}" type="button" style="--c:${plan.color}" data-plan="${plan.id}">
      <span class="plan-cover">
        <span class="plan-icon" aria-hidden="true">${plan.icon}</span>
        <span class="plan-chips"><span>🕘 ${plan.duration}</span>${plan.tags.map((t) => `<span>${t}</span>`).join("")}</span>
      </span>
      <span class="plan-body">
        <strong>${escapeHtml(plan.title)}</strong>
        <small>📍 ${escapeHtml(plan.zone)} · ${hhmm(plan.startAt)}–${hhmm(plan.endAt)}</small>
        <span class="plan-steps" aria-label="${plan.stops.length} paradas">${plan.stops.map((s) => `<i class="${stopDone(plan, s) ? "on" : ""}" title="${escapeHtml(s.title)}">${s.icon}</i>`).join('<b aria-hidden="true">›</b>')}</span>
        <small>${plan.stops.length} paradas · ${shops} ${shops === 1 ? "comercio local" : "comercios locales"}</small>
        <span class="plan-foot"><span>🎁 ${escapeHtml(plan.prize)}</span><span class="plan-count">${pr.claimed ? "✓ Conseguido" : pr.ready ? "¡Premio listo!" : `${pr.done}/${pr.total}`}</span></span>
      </span>
    </button>`;
  }).join("");
}

function openPlan(id) {
  const plan = planById(id);
  if (!plan) return;
  const pr = planProgress(plan);
  const timeline = plan.stops.map((s, i) => {
    const done = stopDone(plan, s);
    const visit = rewards.planVisit(plan.id, s.key);
    const actions = [];
    if (s.type === "ruta") actions.push(`<button class="mini-button primary" type="button" data-open-route="${s.route.id}">Ver ruta</button>`);
    else actions.push(`<button class="mini-button" type="button" data-plan-map-stop="${plan.id}|${i}">Ver en el mapa</button>`);
    actions.push(`<a class="mini-button" href="${directionsUrl(s.point)}" target="_blank" rel="noreferrer">🚗 Cómo llegar</a>`);
    if (!done && s.type !== "ruta") {
      actions.push(`<button class="mini-button stamp" type="button" data-plan-checkin="${plan.id}|${i}">📍 Sellar aquí</button>`);
      actions.push(`<button class="mini-button ghost" type="button" data-plan-demo="${plan.id}|${i}" title="Prueba el sellado sin ir al lugar">🧪 Simular</button>`);
    }
    return `${s.travel ? `<li class="tl-travel"><span>${s.travel.icon} ${s.travel.text}</span></li>` : ""}
      ${s.wait >= 20 ? `<li class="tl-travel free"><span>⏳ ${s.wait >= 60 ? formatDuration(s.wait / 60) : `${s.wait} min`} libres para ir sin prisa: descansa, pasea o toma algo</span></li>` : ""}
      <li class="tl-item${done ? " done" : ""}${s.type === "comercio" ? " shop" : ""}">
        <span class="tl-time">${hhmm(s.at)}</span>
        <span class="tl-dot" aria-hidden="true">${s.icon}</span>
        <div class="tl-body">
          <span class="tl-kind">${escapeHtml(s.kind)} · ${s.minutes >= 60 ? formatDuration(s.minutes / 60) : `${s.minutes} min`}</span>
          <strong>${escapeHtml(s.title)}</strong>
          ${s.type === "comercio" ? `<span class="tl-tag">🛍️ Comercio local${s.business.cuisine ? ` · ${escapeHtml(s.business.cuisine)}` : ""}</span>` : ""}
          ${s.note ? `<p class="tl-note">${escapeHtml(s.note)}</p>` : ""}
          ${s.sunset ? '<p class="tl-note" data-plan-sunset>🌇 Mirando a qué hora se pone el sol…</p>' : ""}
          ${s.offer ? `<p class="tl-offer">✦ Con Pasos: ${escapeHtml(s.offer.title)} en ${escapeHtml(s.offer.partner)} (${s.offer.cost} pts · ejemplo)</p>` : ""}
          ${s.alts?.length ? `<p class="tl-alt">Otras opciones cerca: ${s.alts.map((b) => escapeHtml(b.name)).join(" · ")}</p>` : ""}
          ${visit ? `<p class="tl-visit">✓ Sellado ${new Date(visit.date).toLocaleDateString("es-ES")}${visit.demo ? " · demo" : ""} · <code>${escapeHtml(visit.reference)}</code></p>` : ""}
          <div class="tl-actions">${actions.join("")}</div>
        </div>
        <span class="tl-check" aria-label="${done ? "Hecho" : "Pendiente"}">${done ? "✓" : ""}</span>
      </li>`;
  }).join("");
  const top = `<div class="passport-prize${pr.ready ? " ready" : ""}" style="--c:${plan.color}">
      <span class="prize-emblem" aria-hidden="true">${plan.icon}</span>
      <div class="prize-text">
        <strong>Pasaporte del plan · ${pr.done}/${pr.total} paradas</strong>
        <span class="level-mini-bar"><i style="width:${Math.round(pr.done / pr.total * 100)}%"></i></span>
        <small>Premio: <b>${escapeHtml(plan.prize)}</b> + ${plan.bonus} pts${pr.claimed ? ` · conseguido el ${new Date(pr.claimed).toLocaleDateString("es-ES")}` : ""} · Cada comercio sellado suma +${BIZ_POINTS} pts</small>
      </div>
      ${pr.ready ? `<button class="primary-button" type="button" data-claim-plan="${plan.id}">🎁 Recoger premio</button>` : ""}
    </div>
    <div class="plan-toolbar">
      <span class="plan-meta">🕘 ${hhmm(plan.startAt)} – ${hhmm(plan.endAt)} · 📍 ${escapeHtml(plan.zone)}</span>
      <button class="secondary-button" type="button" data-plan-map="${plan.id}">🗺️ Ver el plan en el mapa</button>
      <button class="secondary-button" type="button" data-plan-share="${plan.id}">Compartir plan ↗</button>
    </div>
    <ol class="timeline">${timeline}</ol>
    <p class="small-note">Horarios orientativos: comprueba que los comercios estén abiertos y el estado de los senderos. Los comercios sugeridos son reales (OpenStreetMap) pero aún no son socios de Pasos.</p>`;
  showCollection({ eyebrow: `PLAN · ${plan.duration.toUpperCase()}`, title: `${plan.icon} ${plan.title}`, intro: plan.intro, top, cards: null });
  const sunsetStop = plan.stops.find((s) => s.sunset);
  if (sunsetStop) {
    fetchWeather(sunsetStop.point).then((w) => {
      const el = $("[data-plan-sunset]");
      if (el && w.daily.sunset?.[0]) el.textContent = `🌇 Hoy el sol se pone a las ${w.daily.sunset[0].slice(11, 16)}: llega con tiempo.`;
    }).catch(() => $("[data-plan-sunset]")?.remove());
  }
}

async function planCheckin(planId, index, demo = false) {
  const plan = planById(planId);
  const stop = plan?.stops[index];
  if (!stop) return;
  if (!demo) {
    showToast("Comprobando dónde estás…");
    let pos;
    try { pos = await getPosition(); } catch { showToast("No pudimos acceder a tu ubicación. Revisa los permisos del navegador.", 5000); return; }
    const here = [pos.coords.latitude, pos.coords.longitude];
    const radius = stop.type === "comercio" ? 80 : (stop.cp?.radius || 150);
    const d = distance(here, stop.point) - Math.min(pos.coords.accuracy || 0, 80) * .5;
    if (d > radius) { showToast(`Estás a ${fmtDist(distance(here, stop.point))} de ${stop.title}. Acércate a menos de ${radius} m para sellar.`, 5500); return; }
  }
  const reference = checkins.referenceCode({ code: stop.type === "comercio" ? "COM" : "PLN" }, demo ? "demo" : "gps");
  const result = rewards.recordPlanVisit(plan.id, stop.key, { method: "gps", demo, reference, points: stop.type === "comercio" ? BIZ_POINTS : 0 });
  if (stop.type === "lugar" && stop.cp && !rewards.hasStamp(stop.cp.id)) rewards.claimStamp(stop.cp, { method: "gps", demo, reference }, ROUTES);
  renderAll();
  openPlan(plan.id);
  showToast(stop.type === "comercio"
    ? `${demo ? "Demo · " : ""}¡Sellado! +${result.points} pts. Enseña el código ${reference} en ${stop.title}.`
    : `${demo ? "Demo · " : ""}¡${stop.title} sellado en tu plan!`, 6000);
}

function claimPlanPrize(id) {
  const plan = planById(id);
  if (!plan || !planProgress(plan).ready) return;
  const result = rewards.claimPassport({ id: `plan-${plan.id}`, bonus: plan.bonus, offer: plan.offer }, ROUTES);
  if (!result) return;
  closeModal($("#collectionModal"));
  renderAll();
  const offer = rewards.PARTNER_OFFERS.find((o) => o.id === plan.offer);
  showGeneric({
    eyebrow: "¡PLAN COMPLETADO!",
    title: `${plan.title}.`,
    html: `<div class="celebration">
      <div class="big-stamp" style="border-color:${plan.color};color:${plan.color}"><span>${plan.icon}</span><small>Plan</small><b>${new Date().toLocaleDateString("es-ES")}</b></div>
      <div class="celebration-points"><span>✦</span><strong>+${result.points}</strong><small>puntos</small></div>
      ${offer ? `<p>🎁 Regalo en tu cartera: <strong>${escapeHtml(offer.title)}</strong> en ${escapeHtml(offer.partner)} (socio de ejemplo).</p>` : ""}
      <div class="detail-actions"><a class="primary-button" href="#recompensas" data-close>Ver mi cartera</a><button class="secondary-button" type="button" data-plan-share="${plan.id}">Compartir</button></div>
    </div>`
  });
}

function drawPlanOnMap(id, focusIndex = null) {
  const plan = planById(id);
  if (!plan || !map) return;
  closeModal($("#collectionModal"));
  if (ui.selected) closeRoute();
  selectionLayer.clearLayers();
  plan.stops.forEach((s, i) => {
    if (s.type === "ruta") {
      L.polyline(s.route.track, { pane: "selectedPane", color: "#fff", weight: 9, opacity: .95 }).addTo(selectionLayer);
      L.polyline(s.route.track, { pane: "selectedPane", color: plan.color, weight: 5 }).addTo(selectionLayer);
    }
    L.marker(s.point, { pane: "selectedPane", icon: L.divIcon({ className: "poi-icon", html: `<span class="plan-pin" style="--c:${plan.color}">${i + 1}</span>`, iconSize: [30, 30], iconAnchor: [15, 15] }) })
      .bindPopup(`<div class="popup"><span class="popup-tag">${hhmm(s.at)} · ${escapeHtml(s.kind)}</span><strong>${escapeHtml(s.title)}</strong>${s.note ? `<p>${escapeHtml(s.note)}</p>` : ""}<div class="popup-links"><a href="${directionsUrl(s.point)}" target="_blank" rel="noreferrer">Cómo llegar ↗</a></div></div>`)
      .addTo(selectionLayer);
  });
  goTo("explorar");
  const target = focusIndex != null ? plan.stops[focusIndex] : null;
  setTimeout(() => {
    if (target) map.setView(target.point, 16);
    else map.fitBounds(L.latLngBounds(plan.stops.flatMap((s) => s.type === "ruta" ? s.route.track.flat() : [s.point])), { padding: [40, 40] });
  }, 350);
  showToast(`${plan.icon} ${plan.title}: paradas numeradas en el mapa`);
}

async function sharePlan(id) {
  const plan = planById(id);
  if (!plan) return;
  const url = new URL(location.href);
  url.hash = ""; url.search = `?ref=${rewards.getState().referralCode}`;
  const text = `${plan.icon} ${plan.title} (La Palma)\n` + plan.stops.map((s) => `${hhmm(s.at)} ${s.icon} ${s.title}`).join("\n") + `\n\nPlan completo en Pasos 👇 #LaPalma #PasosLaPalma`;
  if (navigator.share) {
    try { await navigator.share({ title: plan.title, text, url: url.href }); return; } catch (err) { if (err.name === "AbortError") return; }
  }
  copyText(`${text}\n${url.href}`, "Plan copiado: pégalo en WhatsApp o en tus redes");
}

// ---------- render global ----------
function renderAll() {
  renderPlans();
  renderRouteList();
  renderRewards();
  renderPassport();
  if (ui.selected && !$("#detailView").hidden) renderDetail(routeById(ui.selected));
}

function fillMunicipalitySelects() {
  const munis = [...new Set([...ROUTES.map((r) => r.municipality), ...BUSINESSES.map((b) => b.municipality)].filter(Boolean))].sort((a, b) => a.localeCompare(b, "es"));
  const options = munis.map((m) => `<option value="${escapeHtml(m)}">${escapeHtml(m)}</option>`).join("");
  $("#municipalityFilter").insertAdjacentHTML("beforeend", options);
  $("#businessMunicipality").insertAdjacentHTML("beforeend", options);
  $("#partnerForm select[name=municipality]").insertAdjacentHTML("beforeend", options);
}

function renderFooter() {
  $("#footerSources").innerHTML = `Datos actualizados el ${new Date(DATA.generatedAt).toLocaleDateString("es-ES")}: ` +
    DATA.sources.map((s) => `<a href="${s.url}" target="_blank" rel="noreferrer">${escapeHtml(s.name)}</a>`).join(" · ");
}

function handleHash() {
  const stamp = location.hash.match(/^#sello=([a-z0-9-]+\.[a-z0-9]{5})/i);
  if (stamp) {
    history.replaceState(null, "", location.pathname + location.search);
    const cp = checkins.parseStampInput(`sello=${stamp[1]}`, CHECKPOINTS);
    if (!cp) { showToast("Ese cartel QR no es válido", 4500); return; }
    goTo("pasaporte");
    setTimeout(() => claimCheckpoint(cp, "qr"), 500);
    return;
  }
  const match = location.hash.match(/^#ruta=([\w.-]+)/);
  if (match && routeById(match[1])) {
    openRoute(match[1], { scroll: false });
    setTimeout(() => $("#explorar").scrollIntoView({ behavior: "smooth" }), 300);
  }
}

function handleReferral() {
  const params = new URLSearchParams(location.search);
  const ref = params.get("ref");
  if (ref && rewards.applyReferral(ref.toUpperCase())) {
    showToast(`¡Bienvenida/o! Has recibido +${rewards.REFERRAL_POINTS} pts por invitación`, 5000);
  }
}

// ---------- eventos ----------
function bindEvents() {
  $$(".activity-tab").forEach((tab) => tab.addEventListener("click", () => {
    if (PRESETS[ui.preset]?.activity !== tab.dataset.activity) ui.preset = null;
    setActivity(tab.dataset.activity);
    if (ui.selected) closeRoute();
  }));
  $("#filtersToggle").addEventListener("click", (e) => {
    const open = $("#advancedFilters").hidden;
    $("#advancedFilters").hidden = !open;
    e.currentTarget.setAttribute("aria-expanded", String(open));
  });
  $("#familyOnly").addEventListener("click", () => { ui.family = !ui.family; syncFilterControls(); renderRouteList(); });
  $("#clearFilters").addEventListener("click", () => clearFilter("all"));
  $("#layersButton").addEventListener("click", (e) => {
    const open = $("#layersPanel").hidden;
    $("#layersPanel").hidden = !open;
    e.currentTarget.setAttribute("aria-expanded", String(open));
  });
  $("#mapCanvas").addEventListener("pointerdown", (e) => {
    if (!$("#layersPanel").hidden && !e.target.closest("#layersPanel, #layersButton")) {
      $("#layersPanel").hidden = true;
      $("#layersButton").setAttribute("aria-expanded", "false");
    }
  });

  // Portada: ideas y buscador
  $("#quickTiles").addEventListener("click", (e) => { const t = e.target.closest("[data-preset]"); if (t) openCollection(t.dataset.preset); });
  const searchInput = $("#globalSearch");
  searchInput.addEventListener("input", renderSearch);
  searchInput.addEventListener("focus", () => { if (searchInput.value.trim()) renderSearch(); });
  searchInput.addEventListener("keydown", (e) => {
    if (e.key === "ArrowDown") { e.preventDefault(); if ($("#searchResults").hidden) renderSearch(); moveSearch(1); }
    else if (e.key === "ArrowUp") { e.preventDefault(); moveSearch(-1); }
    else if (e.key === "Escape") closeSearch();
    else if (e.key === "Enter") {
      e.preventDefault();
      const q = searchInput.value.trim();
      if (!q) return;
      if (ui.searchActive >= 0) chooseResult(ui.searchResults[ui.searchActive]);
      else if (ui.searchResults?.length === 1 || ui.searchResults?.[0]?.type === "ruta" && normalize(ui.searchResults[0].title) === normalize(q)) chooseResult(ui.searchResults[0]);
      else searchAllRoutes(q);
    }
  });
  $("#searchResults").addEventListener("click", (e) => {
    const item = e.target.closest("[data-index]");
    if (item) chooseResult(ui.searchResults[Number(item.dataset.index)]);
    else if (e.target.closest("[data-search-all]")) searchAllRoutes(searchInput.value.trim());
  });
  document.addEventListener("pointerdown", (e) => { if (!e.target.closest("#globalSearchBox")) closeSearch(); });
  $("#topSearchButton").addEventListener("click", () => {
    window.scrollTo({ top: 0, behavior: "smooth" });
    setTimeout(() => searchInput.focus({ preventScroll: true }), 350);
  });

  // Pasaporte
  $("#scanButton").addEventListener("click", openScanner);
  $("#tabScan").addEventListener("click", openScanner);
  $("#tabProfile").addEventListener("click", openProfile);
  $("#nearButton").addEventListener("click", () => checkHere());
  $("#explorerMode").addEventListener("change", (e) => setExplorerMode(e.target.checked));
  $("#codeForm").addEventListener("submit", (e) => {
    e.preventDefault();
    const value = $("#stampCode").value;
    const cp = checkins.parseStampInput(value, CHECKPOINTS);
    if (!cp) { showToast("Código no válido. Revisa que esté bien escrito (por ejemplo MIR-4K2QZ).", 4500); return; }
    $("#stampCode").value = "";
    claimCheckpoint(cp, "codigo");
  });
  $("#stampCategories").addEventListener("click", (e) => {
    const chip = e.target.closest("[data-stamp-cat]");
    if (!chip) return;
    ui.stampCat = chip.dataset.stampCat; ui.stampLimit = 12;
    renderPassport();
  });
  $("#moreStamps").addEventListener("click", () => { ui.stampLimit += 12; renderPassport(); });
  $("#scanFile").addEventListener("change", async (e) => {
    const file = e.target.files[0];
    e.target.value = "";
    if (!file) return;
    $("#scanStatus").textContent = "Leyendo la foto…";
    try {
      const text = await decodeImageFile(file);
      if (text) handleScanText(text);
      else $("#scanStatus").textContent = "No encontramos un QR en esa foto. Prueba más cerca y con buena luz.";
    } catch {
      $("#scanStatus").textContent = "No pudimos leer esa imagen.";
    }
  });
  $("#scanTypeCode").addEventListener("click", () => {
    closeModal($("#scanModal"));
    goTo("pasaporte");
    setTimeout(() => $("#stampCode").focus({ preventScroll: true }), 450);
  });
  $("#qrKitButton").addEventListener("click", () => openQrKit());
  $("#posterSearch").addEventListener("change", (e) => {
    const cp = posterOptions.get(e.target.value);
    if (cp) selectPoster(cp);
  });
  $("#posterDownload").addEventListener("click", () => {
    $("#posterCanvas").toBlob((blob) => {
      if (!blob) return;
      const url = URL.createObjectURL(blob);
      Object.assign(document.createElement("a"), { href: url, download: `cartel-pasos-${ui.posterCp.id}.png` }).click();
      setTimeout(() => URL.revokeObjectURL(url), 1500);
    });
  });
  $("#posterCopy").addEventListener("click", () => copyText(checkins.qrPayload(ui.posterCp), "Enlace del QR copiado"));

  // Botones que aparecen en popups, tarjetas y avisos.
  document.addEventListener("click", (e) => {
    const t = e.target;
    const here = t.closest("[data-stamp-here]");
    if (here) { checkHere(here.dataset.stampHere); return; }
    const onMap = t.closest("[data-stamp-map]");
    if (onMap) {
      const modal = onMap.closest(".modal");
      if (modal) closeModal(modal);
      focusCheckpoint(checkpointById(onMap.dataset.stampMap));
      return;
    }
    const demo = t.closest("[data-stamp-demo]");
    if (demo) { claimCheckpoint(checkpointById(demo.dataset.stampDemo), "gps", { demo: true }); return; }
    const claim = t.closest("[data-stamp-claim]");
    if (claim) { claimCheckpoint(checkpointById(claim.dataset.stampClaim), "gps", { demo: claim.dataset.demo === "1" }); return; }
    const dismiss = t.closest("[data-stamp-dismiss]");
    if (dismiss) { ui.dismissed.add(dismiss.dataset.stampDismiss); hideNearbyBanner(); return; }
    const clear = t.closest("[data-clear]");
    if (clear) { clearFilter(clear.dataset.clear); return; }
    const planBtn = t.closest("[data-plan]");
    if (planBtn) { openPlan(planBtn.dataset.plan); return; }
    const claimPlan = t.closest("[data-claim-plan]");
    if (claimPlan) { claimPlanPrize(claimPlan.dataset.claimPlan); return; }
    const planMap = t.closest("[data-plan-map]");
    if (planMap) { drawPlanOnMap(planMap.dataset.planMap); return; }
    const planStop = t.closest("[data-plan-map-stop]");
    if (planStop) { const [pid, i] = planStop.dataset.planMapStop.split("|"); drawPlanOnMap(pid, Number(i)); return; }
    const planCheck = t.closest("[data-plan-checkin], [data-plan-demo]");
    if (planCheck) {
      const demo = planCheck.hasAttribute("data-plan-demo");
      const [pid, i] = (demo ? planCheck.dataset.planDemo : planCheck.dataset.planCheckin).split("|");
      planCheckin(pid, Number(i), demo);
      return;
    }
    const planShare = t.closest("[data-plan-share]");
    if (planShare) { sharePlan(planShare.dataset.planShare); return; }
    const book = t.closest("[data-passport]");
    if (book) { openPassport(book.dataset.passport); return; }
    const prize = t.closest("[data-claim-passport]");
    if (prize) { claimPassportPrize(prize.dataset.claimPassport); return; }
    const openR = t.closest("[data-open-route]");
    if (openR) {
      closeCardModal(true);
      closeModal($("#collectionModal"));
      goTo("explorar");
      openRoute(openR.dataset.openRoute, { scroll: false });
      return;
    }
    const openP = t.closest("[data-open-place]");
    if (openP) { closeCardModal(true); closeModal($("#collectionModal")); focusPlace(openP.dataset.openPlace); return; }
    if (t.closest("[data-collection-more]")) { ui.collection.limit += 12; renderCollectionCards(); return; }
    const presetMap = t.closest("[data-preset-map]");
    if (presetMap) { closeModal($("#collectionModal")); showPresetOnMap(presetMap.dataset.presetMap); return; }
    const card = t.closest(".flip-card");
    if (card && !t.closest("a, button")) openCardModal(card);
  });
  document.addEventListener("keydown", (e) => {
    const card = e.target.closest?.(".flip-card");
    if (card && e.target === card && (e.key === "Enter" || e.key === " ")) { e.preventDefault(); openCardModal(card); }
  });
  $$(".route-filters [data-filter]").forEach((chip) => chip.addEventListener("click", () => {
    ui.difficulty = chip.dataset.filter;
    $$(".route-filters [data-filter]").forEach((c) => c.classList.toggle("active", c === chip));
    renderRouteList();
  }));
  $("#topOnly").addEventListener("click", () => { ui.topOnly = !ui.topOnly; syncFilterControls(); renderRouteList(); });
  $("#routeSearch").addEventListener("input", (e) => { ui.search = e.target.value.trim(); renderRouteList(); });
  $("#municipalityFilter").addEventListener("change", (e) => { ui.municipality = e.target.value; renderRouteList(); });
  $("#lengthFilter").addEventListener("change", (e) => { ui.length = e.target.value; renderRouteList(); });
  $("#sortSelect").addEventListener("change", (e) => {
    ui.sort = e.target.value;
    if (ui.sort === "near" && !ui.userLocation) locateUser(true); else renderRouteList();
  });
  $("#routeList").addEventListener("click", (e) => {
    const btn = e.target.closest("[data-route]");
    if (btn) openRoute(btn.dataset.route);
  });

  $$(".overlay-chip").forEach((chip) => chip.addEventListener("click", () => toggleOverlay(chip.dataset.overlay, !chip.classList.contains("active"))));
  $$(".basemap-button").forEach((b) => b.addEventListener("click", () => setBasemap(b.dataset.basemap)));
  $("#locateButton").addEventListener("click", () => locateUser(false));
  $("#resetViewButton").addEventListener("click", () => map?.fitBounds(ISLAND_BOUNDS));
  $("#trackingStop").addEventListener("click", () => {
    if (confirm("¿Detener la ruta? Perderás el progreso de esta salida.")) { stopTracking(); showToast("Ruta detenida"); }
  });

  $("#placeCategories").addEventListener("click", (e) => {
    const chip = e.target.closest("[data-cat]");
    if (!chip) return;
    ui.placeCat = chip.dataset.cat; ui.placeLimit = 12;
    renderPlaceCategories(); renderPlaces();
  });
  $("#placeSearch").addEventListener("input", (e) => { ui.placeSearch = e.target.value.trim(); ui.placeLimit = 12; renderPlaces(); });
  $("#morePlaces").addEventListener("click", () => { ui.placeLimit += 12; renderPlaces(); });

  $("#businessKinds").addEventListener("click", (e) => {
    const chip = e.target.closest("[data-kind]");
    if (!chip) return;
    ui.bizKind = chip.dataset.kind; ui.bizLimit = 12;
    renderBusinessFilters(); renderBusinesses();
  });
  $("#businessSearch").addEventListener("input", (e) => { ui.bizSearch = e.target.value.trim(); ui.bizLimit = 12; renderBusinesses(); });
  $("#businessMunicipality").addEventListener("change", (e) => { ui.bizMunicipality = e.target.value; ui.bizLimit = 12; renderBusinesses(); });
  $("#onTrailOnly").addEventListener("change", (e) => { ui.bizOnTrail = e.target.checked; ui.bizLimit = 12; renderBusinesses(); });
  $("#moreBusinesses").addEventListener("click", () => { ui.bizLimit += 12; renderBusinesses(); });

  $("#partnerForm").addEventListener("submit", (e) => {
    e.preventDefault();
    const data = Object.fromEntries(new FormData(e.target));
    rewards.update((s) => s.partnerRequests.push({ ...data, date: new Date().toISOString() }));
    e.target.reset();
    showToast("¡Gracias! Solicitud guardada (prototipo: aún no se envía a ningún servidor).", 5000);
  });

  $("#inviteButton").addEventListener("click", async () => {
    const url = new URL(location.href);
    url.hash = ""; url.search = `?ref=${rewards.getState().referralCode}`;
    const text = "Descubre La Palma con Pasos: rutas a pie y en bici que te dan descuentos en comercios locales. Entra con mi enlace y gana 50 pts 🌋🥾";
    if (navigator.share) {
      try { await navigator.share({ title: "Pasos La Palma", text, url: url.href }); return; } catch (err) { if (err.name === "AbortError") return; }
    }
    copyText(`${text}\n${url.href}`, "Enlace de invitación copiado");
  });

  $("#pointsChip").addEventListener("click", () => $("#recompensas").scrollIntoView({ behavior: "smooth" }));
  $("#profileButton").addEventListener("click", openProfile);

  // Modales
  $$(".modal").forEach((modal) => modal.addEventListener("click", (e) => {
    if (e.target.closest("[data-close]")) closeModal(modal);
  }));
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") $$(".modal:not([hidden])").forEach(closeModal);
  });

  // Compartir
  $$(".segmented [data-format]").forEach((b) => b.addEventListener("click", () => {
    ui.share.format = b.dataset.format;
    $$(".segmented [data-format]").forEach((x) => x.classList.toggle("active", x === b));
    redrawShare();
  }));
  $("#shareStats").addEventListener("change", redrawShare);
  $("#shareMapStyle").addEventListener("change", redrawShare);
  $("#routePhoto").addEventListener("change", (e) => {
    const file = e.target.files[0];
    if (!file) return;
    if (!file.type.startsWith("image/")) { showToast("Elige un archivo de imagen"); return; }
    if (ui.share.photoUrl) URL.revokeObjectURL(ui.share.photoUrl);
    ui.share.photoUrl = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => { ui.share.photo = img; $("#shareMapStyle").checked = false; $("#photoLabel").textContent = "📷 Cambiar foto"; redrawShare(); };
    img.onerror = () => showToast("No se pudo abrir esa imagen");
    img.src = ui.share.photoUrl;
  });
  $("#nativeShareButton").addEventListener("click", async () => {
    if (await shareImage(true)) return;
    await downloadCard();
    showToast("Tu navegador no permite compartir imágenes: la hemos descargado para que la subas.", 5000);
  });
  $$("[data-network]").forEach((b) => b.addEventListener("click", () => shareTo(b.dataset.network)));
  $("#copyCaption").addEventListener("click", () => copyText($("#shareCaption").value, "Texto copiado: pégalo en tu publicación"));
  $("#copyLink").addEventListener("click", () => copyText(shareLink(ui.share.route, rewards.getState().referralCode), "Enlace copiado"));
  $("#downloadCard").addEventListener("click", async () => { await downloadCard(); showToast("Imagen descargada"); });

  // Navegación activa
  const sections = ["pasaporte", "planes", "explorar", "lugares", "recompensas", "comercios"].map((id) => document.getElementById(id));
  const observer = new IntersectionObserver((entries) => {
    entries.forEach((entry) => {
      if (entry.isIntersecting) $$(".nav-link, .tabbar a").forEach((a) => a.classList.toggle("active", a.getAttribute("href") === `#${entry.target.id}`));
    });
  }, { rootMargin: "-45% 0px -50% 0px" });
  sections.forEach((s) => s && observer.observe(s));

  window.addEventListener("hashchange", handleHash);
  window.addEventListener("beforeinstallprompt", (e) => {
    e.preventDefault();
    deferredInstall = e;
    $("#installButton").hidden = false;
  });
  $("#installButton").addEventListener("click", async () => {
    if (!deferredInstall) return;
    deferredInstall.prompt();
    await deferredInstall.userChoice;
    deferredInstall = null;
    $("#installButton").hidden = true;
  });
  window.addEventListener("beforeunload", (e) => {
    if (ui.tracker && !ui.tracker.demo) { e.preventDefault(); e.returnValue = ""; }
  });
}

// ---------- arranque ----------
// ---------- versión (súbela en cada publicación, junto a VERSION de sw.js) ----------
const APP_VERSION = "0.8";
const APP_DATE = "18 dic 2026";
const CHANGELOG = [
  ["0.8", "Número de versión visible y lista de novedades."],
  ["0.7", "Tarjetas que se abren en grande con fotos reales de la zona."],
  ["0.6", "Planes de un día con pasaporte propio y comercio local."],
  ["0.5", "Pasaportes por niveles y tarjetas que se dan la vuelta."],
  ["0.4", "Buscador, sellos por QR o GPS y publicación en GitHub Pages."]
];
function renderVersion() {
  $("#versionBadge").textContent = `v${APP_VERSION}`;
  $("#footerVersion").textContent = `Versión ${APP_VERSION} · ${APP_DATE} · prototipo en desarrollo`;
  $("#versionBadge").addEventListener("click", () => showGeneric({
    eyebrow: `VERSIÓN ${APP_VERSION} · ${APP_DATE.toUpperCase()}`,
    title: "Novedades",
    html: `<ul class="changelog">${CHANGELOG.map(([v, text]) => `<li${v === APP_VERSION ? ' class="current"' : ""}><b>v${v}</b> ${escapeHtml(text)}</li>`).join("")}</ul>
      <p style="color:var(--muted);font-size:13px">Si no ves la última versión, recarga la página una o dos veces.</p>`
  }));
  console.info(`Pasos v${APP_VERSION} (${APP_DATE})`);
}

function init() {
  renderVersion();
  if (!ROUTES.length) {
    showToast("No se encontraron los datos. Ejecuta: node tools/build-data.mjs", 8000);
  }
  renderStats();
  renderQuickTiles();
  PLAN_LIST = PLANS.map(resolvePlan);
  buildSearchIndex();
  fillMunicipalitySelects();
  renderFooter();
  initMap();
  bindEvents();
  handleReferral();
  renderRouteList();
  renderPlaceCategories();
  renderPlaces();
  renderBusinessFilters();
  renderBusinesses();
  renderRewards();
  renderPassport();
  rewards.onChange(() => { $("#pointsValue").textContent = formatNumber(rewards.getState().points); });
  setInterval(tickCoupons, 1000);
  loadHeaderWeather();
  handleHash();
  if ("serviceWorker" in navigator && location.protocol.startsWith("http")) {
    navigator.serviceWorker.register("sw.js").catch(() => { /* sin modo offline */ });
  }
}

init();
