// Genera data/pasos-data.js con rutas, lugares y comercios reales de La Palma.
// Fuentes: Cabildo de La Palma (opendatalapalma / ArcGIS), Red Insular de Senderos,
// OpenStreetMap (Overpass, ODbL), Reto CIMA y Open-Meteo (elevación).
// Uso: node tools/build-data.mjs   (añade --refresh para ignorar la caché)
import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const CACHE = path.join(ROOT, "tools", ".cache");
const OUT = path.join(ROOT, "data", "pasos-data.js");
const REFRESH = process.argv.includes("--refresh");
const BBOX = "28.44,-18.02,28.87,-17.70";
const ARCGIS = "https://services.arcgis.com/hkQNLKNeDVYBjvFE/arcgis/rest/services";
const UA = "PasosLaPalmaPrototype/0.2 (open data build script)";
const SENDEROS = "https://www.senderosdelapalma.es";
const BTT_URL = `${SENDEROS}/bicicletas/rutas-de-bicicleta-de-montana-la-palma/`;

// Catálogo oficial de la Red Insular de Senderos (senderosdelapalma.es, 80 senderos).
const OFFICIAL = `GR 130 Etapa 1|S/C de La Palma – Puntallana|10.7|Media|/senderos/lista-de-senderos/senderos-gran-recorrido/gr-130-etapa-1-sc-de-la-palma-puntallana-canarias-la-palma/
GR 130 Etapa 2|Puntallana – Barlovento|20.9|Media|/senderos/lista-de-senderos/senderos-gran-recorrido/gr-130-etapa-2-puntallana-barlovento/
GR 130 Etapa 3|Barlovento – Garafía|28.5|Alta|/senderos/lista-de-senderos/senderos-gran-recorrido/gr-130-etapa-3-barlovento-garafia
GR 130 Etapa 4|Garafía – Tijarafe|24.5|Alta|/senderos/lista-de-senderos/senderos-gran-recorrido/gr-130-etapa-4-garafia-tijarafe
GR 130 Etapa 5|Tijarafe – Los Llanos de Aridane|12.85|Media|/gr-130-etapa-5-tijarafe-los-llanos-de-aridane
GR 130 Etapa 6|Los Llanos de Aridane – Fuencaliente|21.8|Media|/senderos/lista-de-senderos/senderos-gran-recorrido/gr-130-etapa-6-los-llanos-de-aridane-fuencaliente
GR 130 Etapa 7|Fuencaliente – Villa de Mazo|15|Media|/senderos/lista-de-senderos/senderos-gran-recorrido/gr-130-etapa-7-fuencaliente-villa-de-mazo
GR 130 Etapa 8|Villa de Mazo – Santa Cruz de La Palma|11.4|Media|/senderos/lista-de-senderos/senderos-gran-recorrido/gr-130-etapa-8-villa-de-mazo-santa-cruz-de-la-palma
GR 131 Etapa 1|Puerto de Tazacorte – Roque de Los Muchachos|16.9|Extrema|/senderos/lista-de-senderos/senderos-gran-recorrido/gr-131-etapa-1-puerto-de-tazacorte-roque-de-los-muchachos-canarias-la-palma
GR 131 Etapa 2|Roque de Los Muchachos – Refugio de El Pilar|26.1|Media|/senderos/lista-de-senderos/senderos-gran-recorrido/gr-131-etapa-2-roque-de-los-muchachos-refugio-del-pilar-canarias-la-palma
GR 131 Etapa 3|Ruta de los Volcanes: Refugio de El Pilar – Fuencaliente|23.7|Alta|/senderos/lista-de-senderos/senderos-gran-recorrido/gr-131-etapa-3-refugio-de-el-pilar-fuencaliente
PR LP 01|Santa Cruz de La Palma – Puerto de Tazacorte|23.6|Media|/pr-lp-01-sc-palma-puerto-tazacorte
PR LP 02|La Tabladita – Santa Cruz de La Palma|8.52|Media|/senderos/lista-de-senderos/senderos-pequeno-recorrido/pr-lp-02-la-tabladita-santa-cruz-de-la-palma
PR LP 02.1|El Corchete|8.5|Alta|/senderos/lista-de-senderos/senderos-pequeno-recorrido/pr-lp-02-1-el-corchete
PR LP 02.2|Ruta de Los Molinos|5.75|Media|/senderos/lista-de-senderos/senderos-pequeno-recorrido/pr-lp-02-2-ruta-de-los-molinos
PR LP 02.3|Barranco de La Madera|11.16|Extrema|/senderos/lista-de-senderos/senderos-pequeno-recorrido/pr-lp-02-3-barranco-de-la-madera
PR LP 03|Pico de La Nieve – Santa Cruz de La Palma|13.47|Media|/senderos/lista-de-senderos/senderos-pequeno-recorrido/pr-lp-03-pico-de-la-nieve-santa-cruz-de-la-palma
PR LP 03.1|Montaña de Tagoja – Santa Cruz de La Palma|4.5|Baja|/senderos/lista-de-senderos/senderos-pequeno-recorrido/pr-lp-03-1-montana-de-tagoja-santa-cruz-de-la-palma
PR LP 03.2|Fuente de Olén – Casa del Monte|9.7|Media|/senderos/lista-de-senderos/senderos-pequeno-recorrido/pr-lp-03-2-fuente-de-olen-casa-del-monte
PR LP 04|Roque de Los Muchachos – San Juan de Puntallana|15.8|Media|/senderos/lista-de-senderos/senderos-pequeno-recorrido/pr-lp-04-carretera-del-roque-los-muchachos-san-juan-de-puntallana
PR LP 04.1|Cruce de Tenagua – PR LP 4|8.1|Baja|/senderos/lista-de-senderos/senderos-pequeno-recorrido/pr-lp-04-1-cruce-de-tenagua-pr-lp-4
PR LP 05|Fuente Vizcaína – La Galga|13.2|Extrema|/senderos/lista-de-senderos/senderos-pequeno-recorrido/pr-lp-05-fuente-vizcaina-la-galga
PR LP 05.1|Cubo de La Galga|12.4|Baja|/senderos/lista-de-senderos/senderos-pequeno-recorrido/pr-lp-05-1-cubo-de-la-galga
PR LP 06|Los Sauces – Los Tilos (Marcos y Cordero)|24.5|Media|/senderos/lista-de-senderos/senderos-pequeno-recorrido/pr-lp-06-los-sauces-los-tilos/
PR LP 07|Pico de La Cruz – Los Sauces|16.3|Media|/senderos/lista-de-senderos/senderos-pequeno-recorrido/pr-lp-07-pico-de-la-cruz-los-sauces/
PR LP 07.1|Las Cabezadas – Los Tilos|8.2|Media|/senderos/lista-de-senderos/senderos-pequeno-recorrido/pr-lp-07-1-las-cabezadas-los-tilos
PR LP 08|Pico de La Cruz – Barlovento|17.2|Media|/senderos/lista-de-senderos/senderos-pequeno-recorrido/pr-lp-08-pico-de-la-cruz-barlovento
PR LP 09|Los Andenes – Santo Domingo de Garafía|27.5|Media|/senderos/lista-de-senderos/senderos-pequeno-recorrido/pr-lp-09-los-andenes-santo-domingo-de-garafia
PR LP 09.1|Roque Faro – El Tablado – Roque Faro|18.4|Media|/senderos/lista-de-senderos/senderos-pequeno-recorrido/pr-lp-09-1-roque-del-faro
PR LP 09.2|La Caldera del Agua: La Zarza – Don Pedro – La Zarza|15.4|Media|/senderos/lista-de-senderos/senderos-pequeno-recorrido/pr-lp-09-2-la-zarza
PR LP 10|La Traviesa: La Mata – Mirador de Hoya Grande|31.3|Media|/senderos/lista-de-senderos/senderos-pequeno-recorrido/pr-lp-10-la-traviesa-la-mata-mirador-de-hoya-grande/
PR LP 11|Roque de Los Muchachos – Puntagorda|17.1|Media|/senderos/lista-de-senderos/senderos-pequeno-recorrido/pr-lp-11-roque-de-los-muchachos-puntagorda/
PR LP 11.1|Mercadillo del Agricultor de Puntagorda – Mirador de Los Dragos|||/senderos/lista-de-senderos/
PR LP 11.2|Puntagorda – Puerto de Puntagorda – Puntagorda|||/senderos/lista-de-senderos/
PR LP 12|Roque de Los Muchachos – Tijarafe|16.8|Extrema|/senderos/lista-de-senderos/senderos-pequeno-recorrido/pr-lp-12-roque-de-los-muchachos-tijarafe
PR LP 12.1|Lomo de Las Piedras Altas – Tinizara|8.2|Media|/senderos/lista-de-senderos/senderos-pequeno-recorrido/pr-lp-12-1-lomo-de-las-piedras-altas-tinizara
PR LP 12.2|Tijarafe|10.3|Media|/senderos/lista-de-senderos/senderos-pequeno-recorrido/pr-lp-12-2-tijarafe
PR LP 13|Los Llanos de Aridane – Caldera de Taburiente|27.1|Media|/senderos/lista-de-senderos/senderos-pequeno-recorrido/pr-lp-13-los-llanos-de-aridane-caldera-de-taburiente
PR LP 13.1|Mirador de La Cumbrecita – Zona de Acampada|13.5|Extrema|/senderos/lista-de-senderos/senderos-pequeno-recorrido/pr-lp-13-1-mirador-de-la-cumbrecita-zona-de-acampada-de-taburiente
PR LP 13.3|Centro de Visitantes – Pico Bejenado|16|Baja|/senderos/lista-de-senderos/senderos-pequeno-recorrido/pr-lp-13-3-centro-visitantes-parque-nacional-pico-bejenado-centro-visitantes-parque-nacional-canarias-la-palma
PR LP 14|Refugio de El Pilar – El Paso|9.4|Baja|/senderos/lista-de-senderos/senderos-pequeno-recorrido/pr-lp-14-refugio-de-el-pilar-el-paso/
PR LP 14.1|Lavas de San Juan|10.1|Media|/senderos/lista-de-senderos/senderos-pequeno-recorrido/pr-lp-14-1-lavas-de-san-juan/
PR LP 15|Tigalate – Jedey|20.3|Media|/senderos/lista-de-senderos/senderos-pequeno-recorrido/pr-lp-15-tigalate-jedey/
PR LP 16|Refugio de El Pilar – Playa del Hoyo|14.5|Media|/senderos/lista-de-senderos/senderos-pequeno-recorrido/pr-lp-16-refugio-de-el-pilar-playa-del-hoyo
PR LP 16.1|Cruce PR LP 16 – La Salemera|9.1|Baja|/senderos/lista-de-senderos/senderos-pequeno-recorrido/pr-lp-16-1-cruce-con-el-sendero-pr-lp-16-la-salemera
PR LP 17|Camino de La Faya: Refugio de El Pilar – Playa del Hoyo|14.4|Media|/senderos/lista-de-senderos/senderos-pequeno-recorrido/pr-lp-17-camino-de-la-faya-refugio-del-pilar-playa-del-hoyo
PR LP 18|Refugio de El Pilar – Los Guinchos|14.5|Media|/senderos/lista-de-senderos/senderos-pequeno-recorrido/pr-lp-18-refugio-de-el-pilar-los-guinchos
PR LP 18.1|Los Cancajos – Cruz de La Pavona|9.7|Baja|/senderos/lista-de-senderos/senderos-pequeno-recorrido/pr-lp-18-1-los-cancajos-cruz-de-la-pavona
PR LP 18.2|La Calafata – Pista del Carbonero|7.5|Baja|/senderos/lista-de-senderos/senderos-pequeno-recorrido/pr-lp-18-2-la-calafata-pista-del-carbonero
PR LP 19|Las Fuentes de Las Breñas: San Pedro – La Calafata|9|Baja|/senderos/lista-de-senderos/senderos-pequeno-recorrido/pr-lp-19-las-fuentes-de-las-brenas-san-pedro-la-calafata
PR LP 20|Briesta – Barlovento|36.1|Alta|/senderos/lista-de-senderos/senderos-pequeno-recorrido/pr-lp-20-briesta-barlovento
SL BB 131|Camino de La Ratona – Camino de La Faya|3|Media|/senderos/lista-de-senderos/senderos-locales/sl-bb-131-camino-de-la-ratona-camino-de-la-faya
SL BB 132|Área Recreativa de la Pared Vieja – Camino de La Faya|2|Media|/senderos/lista-de-senderos/senderos-locales/sl-bb-132-area-recreativa-de-la-pared-vieja-camino-de-la-faya
SL BL 40|Barlovento|7.5|Media|/senderos/lista-de-senderos/senderos-locales/sl-bl-40-barlovento
SL BL 41|Barlovento – Piscina de La Fajana|4.5|Media|/senderos/lista-de-senderos/senderos-locales/sl-bl-41-barlovento-piscina-de-la-fajana
SL EP 100|Tacande – Pista de Piedras Blancas|3.5|Media|/senderos/lista-de-senderos/senderos-locales/sl-ep-100-tacande-pista-de-piedras-blancas
SL EP 101|Tacande – Llanos del Jable|4.5|Media|/senderos/lista-de-senderos/senderos-locales/sl-ep-101-tacande-llanos-del-jable-canarias-la-palma
SL EP 103|Llanos del Jable – Lavas de San Juan|4|Media|/senderos/lista-de-senderos/senderos-locales/sl-ep-103-llanos-del-jable-lavas-de-san-juan
SL EP 104|Mirador de Los Llanos del Jable – Pista de La Barquita|3.5|Media|/senderos/lista-de-senderos/senderos-locales/sl-ep-104-mirador-de-los-llanos-del-jable-pista-de-la-barquita
SL EP 105|Lavas de San Juan – Pista de la Barquita|3|Media|/senderos/lista-de-senderos/senderos-locales/sl-ep-105-lavas-de-san-juan-pista-de-la-barquita
SL EP 107|San Nicolás – Hoyo de La Sima|4.5|Media|/senderos/lista-de-senderos/senderos-locales/sl-ep-107-san-nicolas-hoyo-de-la-sima
SL FU 110|Montaña de Los Faros – Pista general del Este|3.5|Baja|/senderos/lista-de-senderos/senderos-locales/sl-fu-110-montana-de-los-faros-pista-general-del-este
SL FU 111|Pie del Volcán Martín – Fuente de El Tión|1.5|Media|/senderos/lista-de-senderos/senderos-locales/sl-fu-111-pie-del-volcan-martin-fuente-de-el-tion
SL FU 112|Los Quemados – El Puertito|9|Media|/senderos/lista-de-senderos/senderos-locales/sl-fu-112-los-quemados-el-puertito
SL PL 20|PR LP 3.1 – PR LP 4|3.5|Media|/senderos/lista-de-senderos/senderos-locales/sl-pl-20-pr-lp-3-1-pr-lp-4
SL SC 14|Llano de Las Vacas – PR LP 4|2|Media|/senderos/lista-de-senderos/senderos-locales/sl-sc-14-llano-de-las-vacas-pr-lp-4
SL TJ 70|Montaña Bermeja – PR LP 10|2|Media|/senderos/lista-de-senderos/senderos-locales/sl-tj-70-montana-bermeja-pr-lp-10
SL TJ 71|El Jesús – Risco de las Pareditas|5.5|Media|/senderos/lista-de-senderos/senderos-locales/sl-tj-71-el-jesus-risco-de-las-pareditas
SL VG 51|El Bailadero – Santo Domingo|7|Media|/senderos/lista-de-senderos/senderos-locales/sl-vg-51-el-bailadero-santo-domingo
SL VG 55|Las Tricias – La Traviesa|5|Media|/senderos/lista-de-senderos/senderos-locales/sl-vg-55-las-tricias-la-traviesa
SL VM 122|Camino de La Ratona – Camino de La Faya|2|Media|/senderos/lista-de-senderos/senderos-locales/sl-vm-122-camino-de-la-ratona-camino-de-la-faya
SL VM 123|SL VM 126 – PR LP 16|3|Media|/senderos/lista-de-senderos/senderos-locales/sl-vm-123-sl-vm-126-pr-lp-16
SL VM 124|Camino de la Faya – PR LP 16|2|Media|/senderos/lista-de-senderos/senderos-locales/sl-vm-124-camino-de-la-faya-pr-lp-16
SL VM 125|Llano de Las Moscas – Lomo del Volcán de Hoyo Negro|3|Media|/senderos/lista-de-senderos/senderos-locales/sl-vm-125-llanos-de-las-moscas-lomo-del-volcan-de-hoyo-negro
SL VM 126|Cruz del Monte – Camino de La Faya|4|Media|/senderos/lista-de-senderos/senderos-locales/sl-vm-126-cruz-del-monte-camino-de-la-faya
SL PG 60|Topo del Drago – Molino de los Venteros|||/senderos/lista-de-senderos/senderos-locales/
SL PG 61|Mercadillo del Agricultor – Ermita de San Mauro|||/senderos/lista-de-senderos/senderos-locales/
SL PG 62|Camino de Gutiérrez|||/senderos/lista-de-senderos/senderos-locales/
SL PG 63|Camino de El Palito|||/senderos/lista-de-senderos/senderos-locales/
SL PG 64|Camino de las Fuentes|||/senderos/lista-de-senderos/senderos-locales/`
  .split("\n").map((line) => {
    const [code, name, km, difficulty, url] = line.split("|");
    return { code, name, km: km ? Number(km) : null, difficulty: difficulty || null, url: SENDEROS + url };
  });

// Mapa oficial «Red de Senderos» edición 2026 (Cabildo de La Palma, MapaSenderos-2026.pdf).
// Nombres completos de la edición 2026 (tienen prioridad sobre el catálogo web).
const NAMES_2026 = {
  "PR-2": "Camino del Lomo del Lance: La Tabladita – Santa Cruz de La Palma",
  "PR-2.1": "Camino de El Corchete: Pico de Las Ovejas – La Crucillada",
  "PR-2.3": "Barranco de La Madera: Santuario de Nuestra Señora de Las Nieves",
  "PR-3.1": "Montaña de Tagoja – Mirca",
  "PR-3.2": "Fuente de Olén – Casa del Monte",
  "PR-4": "Carretera Pico de la Nieve – San Juan de Puntallana",
  "PR-4.1": "PR LP 4 – Tenagua",
  "PR-5.1": "Cubo de La Galga – La Galga",
  "PR-6": "Sendero Marcos y Cordero: Los Sauces – Centro de Visitantes de la Reserva de la Biosfera",
  "PR-7.1": "Las Cabezadas – Laguna de Barlovento – Centro de Visitantes",
  "PR-9": "Roque de Los Muchachos – Santo Domingo de Garafía",
  "PR-9.1": "Roque del Faro – El Tablado – Roque del Faro",
  "PR-10": "La Traviesa: La Mata – Mirador de Hoya Grande o Torre del Time",
  "PR-12.2": "Tijarafe – Playa del Jurado – Tijarafe",
  "PR-13": "Los Llanos de Aridane – Zona de acampada de Taburiente – Los Llanos",
  "PR-13.3": "Centro de Visitantes – Pico Bejenado – Centro de Visitantes",
  "PR-14.1": "Lavas de San Juan: San Nicolás – Lavas de San Juan – San Nicolás",
  "PR-16.1": "PR LP 16 – La Salemera",
  "PR-18": "Refugio de El Pilar – Los Guinchos – Santa Cruz de La Palma",
  "PR-20": "La Traviesa del Norte: Briesta – Barlovento",
  "SL-71": "Las Pareditas – Fuente del Toro",
  "SL-132": "Área Recreativa La Pared Vieja – Camino de La Faya",
  "SL-41": "Barlovento – Piscinas de La Fajana",
  "SL-51": "El Bailadero – Santo Domingo de Garafía"
};
// Senderos que figuran en la edición 2026 del mapa oficial.
const NETWORK_2026 = new Set([
  ...[1, 2, 3, 4, 5, 6, 7, 8].map((n) => `GR130-${n}`), "GR131-1", "GR131-2", "GR131-3",
  ...["1", "2", "2.1", "2.2", "2.3", "3", "3.1", "3.2", "4", "4.1", "5", "5.1", "6", "7", "7.1", "8", "9", "9.1", "9.2", "10", "11", "12", "12.1", "12.2",
    "13", "13.3", "14", "14.1", "15", "16", "16.1", "17", "18", "18.1", "18.2", "19", "20"].map((n) => `PR-${n}`),
  ...[14, 20, 40, 41, 51, 55, 70, 71, 100, 101, 103, 104, 105, 107, 110, 111, 112, 122, 123, 124, 125, 126, 131, 132].map((n) => `SL-${n}`)
]);
// «Las caminatas top de La Palma» (mapa oficial 2026): tramo recomendado de cada sendero.
// type: circular | ida | ida-vuelta. hours: duración oficial.
const TOP_2026 = {
  "PR-5.1": [{ title: "Cubo de La Galga", km: 9, type: "circular", difficulty: "Baja", hours: 3.75 }],
  "PR-6": [{ title: "Casa del Monte – Marcos y Cordero – Los Tilos", km: 13.5, type: "ida", difficulty: "Alta", hours: 6.5 }],
  "PR-9.2": [{ title: "La Zarza – Cruz del Gallo – La Zarza", km: 7.5, type: "circular", difficulty: "Media", hours: 4 }],
  "GR130-3": [{ title: "Barlovento – Gallegos", km: 6.2, type: "ida", difficulty: "Media", hours: 2.5 }, { title: "El Tablado – Santo Domingo de Garafía", km: 13.6, type: "ida", difficulty: "Alta", hours: 6.5 }],
  "PR-11": [{ title: "Roque de Los Muchachos – Puntagorda", km: 17.1, type: "ida", difficulty: "Media", hours: 5 }],
  "GR131-3": [{ title: "Ruta de los Volcanes", km: 24.3, type: "ida", difficulty: "Alta", hours: 8.5 }],
  "GR131-2": [{ title: "La Crestería: Roque de Los Muchachos – Refugio del Pilar", km: 26.4, type: "ida", difficulty: "Alta", hours: 11 }],
  "GR131-1": [{ title: "Roque de Los Muchachos – Tazacorte", km: 18.1, type: "ida", difficulty: "Alta", hours: 9.5 }],
  "PR-13": [{ title: "Caldera de Taburiente: Los Brecitos – Barranco de Las Angustias", km: 13.4, type: "ida", difficulty: "Media", hours: 6 }],
  "PR-13.3": [{ title: "Pico Bejenado (Valencia – Pico Bejenado)", km: 7, type: "ida-vuelta", difficulty: "Media", hours: 6 }],
  "PR-3": [{ title: "Pico de la Nieve (Carretera LP-4 – Pico de la Nieve)", km: 5.2, type: "ida-vuelta", difficulty: "Baja", hours: 4 }],
  "PR-12.2": [{ title: "Al Porís de Candelaria (Tijarafe – Porís – Jurado – El Jesús)", km: 10, type: "ida", difficulty: "Media", hours: 4 }],
  "PR-16": [{ title: "PR LP 16 + 16.1: Refugio del Pilar – Playa de La Salemera", km: 15.4, type: "ida", difficulty: "Media", hours: 5 }],
  "PR-16.1": [{ title: "PR LP 16 + 16.1: Refugio del Pilar – Playa de La Salemera", km: 15.4, type: "ida", difficulty: "Media", hours: 5 }],
  "GR130-4": [{ title: "Las Tricias – Buracas", km: 6, type: "circular", difficulty: "Media", hours: 3.5 }],
  "OSM-18990326": [{ title: "Nuevo volcán de La Palma (solo con empresa autorizada)", km: 5.2, type: "circular", difficulty: "Baja", hours: 2.5 }]
};
// Rutas que no se pueden hacer por libre.
const GUIDED_ONLY = {
  "OSM-18990326": "Sendero al volcán Tajogaite: no incluido en la Red Insular. Solo con empresas autorizadas; prohibido hacerlo de forma independiente (mapa oficial 2026)."
};

// Avisos verificados a mano (fichas oficiales / normativa). Revisar periódicamente.
const NOTES = {
  "GR130-1": { status: "Parcialmente abierto", warning: "Cierre temporal de un tramo en Barranco Seco; revisa el aviso oficial antes de salir." },
  "PR-6": { status: "Parcialmente abierto", warning: "Abierto solo entre Los Tilos y el mirador del Espigón Atravesado; la ficha oficial lo califica como peligroso. Túneles: lleva frontal y chubasquero." },
  "GR131-3": { warning: "Ruta exigente y expuesta al sol y al viento; lleva agua abundante y consulta el tiempo." },
  "GR131-1": { warning: "Más de 2.400 m de desnivel positivo. Solo para montañeros experimentados." },
  "PR-11": { warning: "La nieve puede dificultar o impedir el paso en las zonas altas en invierno." },
  "PR-12": { warning: "La nieve puede dificultar o impedir el paso en las zonas altas en invierno." },
  "PR-4": { warning: "La nieve puede dificultar o impedir el paso en las zonas altas en invierno." },
  "PR-13.1": { warning: "El acceso en coche al mirador de La Cumbrecita requiere reserva previa (Parque Nacional). Acampar en Taburiente requiere autorización." },
  "PR-13": { warning: "Atraviesa el Barranco de Las Angustias: evítalo con lluvia o caudal. Acampar en Taburiente requiere autorización." },
  "PR-5.1": { warning: "Evita el recorrido con lluvias fuertes." },
  "OSM-18990326": { warning: "El entorno del volcán Tajogaite (2021) tiene accesos regulados; respeta la señalización y los cierres." }
};

// Textos breves para las rutas más conocidas.
const HIGHLIGHTS = {
  "GR131-3": "La ruta más icónica de la isla: recorre la dorsal de Cumbre Vieja entre conos volcánicos, malpaíses y pinar canario hasta Fuencaliente.",
  "GR131-2": "Camino de cumbres sobre el borde de la Caldera de Taburiente, con vistas al mar de nubes y a Tenerife, La Gomera y El Hierro.",
  "GR131-1": "Del nivel del mar al techo de la isla (2.426 m) por la cresta occidental de la Caldera.",
  "PR-5.1": "Paseo por una de las laurisilvas mejor conservadas de Canarias, dentro de la Reserva de la Biosfera, hasta los miradores de Somada Alta.",
  "PR-6": "Nacientes de Marcos y Cordero: canal, túneles y cascadas en el corazón del bosque de Los Tilos.",
  "PR-13": "Desde Los Llanos al interior de la Caldera de Taburiente por el Barranco de Las Angustias y la Cascada de Colores.",
  "PR-13.1": "Bajada desde La Cumbrecita al corazón del Parque Nacional de la Caldera de Taburiente.",
  "PR-13.3": "Ascenso al Pico Bejenado, uno de los mejores balcones sobre la Caldera.",
  "PR-14.1": "Recorrido por las coladas de la erupción de San Juan (1949) en Cumbre Vieja.",
  "PR-11": "Descenso desde el Roque de Los Muchachos entre pinar y cumbres hacia los almendros de Puntagorda.",
  "PR-3": "Desde el Pico de La Nieve, sobre la Caldera, hasta la capital por montes de Santa Cruz.",
  "OSM-18990326": "Recorrido junto al cono del volcán Tajogaite, protagonista de la erupción de 2021.",
  "GR130-1": "Primera etapa del Camino Real de la Costa: barrancos, caseríos y vistas al Atlántico entre la capital y Puntallana.",
  "PR-2.2": "Ruta etnográfica por los antiguos molinos de gofio de la zona de Mirca.",
  "PR-2.3": "Barranco de La Madera: galerías, canales y paredes verticales sobre la capital. Solo con experiencia.",
  "BTT-3": "La gran vuelta BTT a Cumbre Vieja por la Pista Oeste y la Pista del Cabrito.",
  "CIMA SC05-1": "Uno de los puertos más largos de Europa: de la costa de Santa Cruz al Roque de Los Muchachos, más de 2.300 m de ascenso continuo.",
  "CIMA SC05-2": "La cara norte del Roque desde Garafía, entre pinares y almendros, con vistas al Atlántico.",
  "CIMA SC10-1": "Desde el Puerto de Tazacorte hasta el mirador de La Cumbrecita, en el borde de la Caldera.",
  "CIMA SC10-2": "Desde la capital, por la cumbre y El Paso, hasta el mirador de La Cumbrecita.",
  "CIMA SC01-1": "Subida al Refugio de El Pilar desde la costa este, entre pinar canario.",
  "CIMA SC01-2": "Variante por Los Llanitos hacia el Refugio de El Pilar.",
  "VUELTA": "La vuelta completa a la isla por carretera: barrancos del norte, costa oeste y volcanes del sur.",
  "NORTE": "Carretera del noreste entre barrancos y laurisilva, con parada en Los Tilos.",
  "TIME": "Subida al mirador de El Time con vistas a todo el Valle de Aridane.",
  "CICLO-SUR": "Ruta cicloturista del Cabildo por el sur de la isla, con avituallamientos señalados."
};

const MUNICIPALITY_NAMES = ["Barlovento", "Breña Alta", "Breña Baja", "El Paso", "Fuencaliente de La Palma", "Garafía", "Los Llanos de Aridane", "Puntagorda", "Puntallana", "San Andrés y Sauces", "Santa Cruz de La Palma", "Tazacorte", "Tijarafe", "Villa de Mazo"];

// ---------- utilidades ----------
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const R = 6371000;
const rad = (d) => d * Math.PI / 180;
function haversine([la1, lo1], [la2, lo2]) {
  const a = Math.sin(rad(la2 - la1) / 2) ** 2 + Math.cos(rad(la1)) * Math.cos(rad(la2)) * Math.sin(rad(lo2 - lo1) / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(a));
}
const lineLength = (line) => line.reduce((sum, p, i) => i ? sum + haversine(line[i - 1], p) : 0, 0);
const round5 = (v) => Math.round(v * 1e5) / 1e5;

function simplify(points, tolerance) {
  if (points.length < 3) return points;
  const lat0 = rad(points[0][0]);
  const xy = points.map(([la, lo]) => [rad(lo) * Math.cos(lat0) * R, rad(la) * R]);
  const keep = new Uint8Array(points.length);
  keep[0] = keep[points.length - 1] = 1;
  const stack = [[0, points.length - 1]];
  while (stack.length) {
    const [a, b] = stack.pop();
    let max = 0, index = -1;
    const [ax, ay] = xy[a], [bx, by] = xy[b];
    const dx = bx - ax, dy = by - ay, len2 = dx * dx + dy * dy;
    for (let i = a + 1; i < b; i++) {
      const [px, py] = xy[i];
      let t = len2 ? ((px - ax) * dx + (py - ay) * dy) / len2 : 0;
      t = Math.max(0, Math.min(1, t));
      const d = Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
      if (d > max) { max = d; index = i; }
    }
    if (max > tolerance) { keep[index] = 1; stack.push([a, index], [index, b]); }
  }
  return points.filter((_, i) => keep[i]);
}

// Une tramos (ways) en cadenas continuas respetando el orden de los miembros.
function stitch(lines, gap = 25) {
  const chains = [];
  for (const raw of lines) {
    if (raw.length < 2) continue;
    const line = raw.slice();
    const chain = chains[chains.length - 1];
    if (chain) {
      const end = chain[chain.length - 1];
      const start = chain[0];
      if (haversine(end, line[0]) < gap) { chain.push(...line.slice(1)); continue; }
      if (haversine(end, line[line.length - 1]) < gap) { chain.push(...line.reverse().slice(1)); continue; }
      if (chains.length && chain.length && haversine(start, line[line.length - 1]) < gap) { chain.unshift(...line.slice(0, -1)); continue; }
      if (haversine(start, line[0]) < gap) { chain.unshift(...line.reverse().slice(0, -1)); continue; }
    }
    chains.push(line);
  }
  // Segunda pasada: une cadenas sueltas que se tocan.
  let merged = true;
  while (merged && chains.length > 1) {
    merged = false;
    outer: for (let i = 0; i < chains.length; i++) {
      for (let j = 0; j < chains.length; j++) {
        if (i === j) continue;
        const a = chains[i], b = chains[j];
        const ops = [
          [a[a.length - 1], b[0], () => a.concat(b.slice(1))],
          [a[a.length - 1], b[b.length - 1], () => a.concat(b.slice().reverse().slice(1))],
          [a[0], b[0], () => a.slice().reverse().concat(b.slice(1))]
        ];
        for (const [p, q, join] of ops) {
          if (haversine(p, q) < gap) {
            chains[i] = join();
            chains.splice(j, 1);
            merged = true;
            break outer;
          }
        }
      }
    }
  }
  return chains.sort((a, b) => lineLength(b) - lineLength(a));
}

// Ordena las cadenas para el perfil: empieza por la más larga y encadena por cercanía.
function orderChains(chains) {
  if (chains.length < 2) return chains;
  const rest = chains.slice(1);
  const ordered = [chains[0]];
  while (rest.length) {
    const tail = ordered[ordered.length - 1].at(-1);
    let best = 0, bestD = Infinity, reverse = false;
    rest.forEach((c, i) => {
      const d0 = haversine(tail, c[0]), d1 = haversine(tail, c.at(-1));
      if (d0 < bestD) { bestD = d0; best = i; reverse = false; }
      if (d1 < bestD) { bestD = d1; best = i; reverse = true; }
    });
    const next = rest.splice(best, 1)[0];
    ordered.push(reverse ? next.slice().reverse() : next);
  }
  return ordered;
}

function resample(chains, count) {
  const flat = [];
  let total = 0;
  chains.forEach((chain) => chain.forEach((p, i) => {
    if (flat.length && i > 0) total += haversine(flat[flat.length - 1].p, p);
    flat.push({ p, d: total });
  }));
  const step = total / (count - 1);
  const out = [];
  let j = 0;
  for (let k = 0; k < count; k++) {
    const target = k * step;
    while (j < flat.length - 2 && flat[j + 1].d < target) j++;
    const a = flat[j], b = flat[Math.min(j + 1, flat.length - 1)];
    const t = b.d > a.d ? Math.min(1, Math.max(0, (target - a.d) / (b.d - a.d))) : 0;
    out.push({ p: [a.p[0] + (b.p[0] - a.p[0]) * t, a.p[1] + (b.p[1] - a.p[1]) * t], d: target });
  }
  return { samples: out, total };
}

async function cached(name, loader) {
  const file = path.join(CACHE, name);
  if (!REFRESH) {
    try { return JSON.parse(await fs.readFile(file, "utf8")); } catch { /* sin caché */ }
  }
  const data = await loader();
  await fs.mkdir(CACHE, { recursive: true });
  await fs.writeFile(file, JSON.stringify(data));
  return data;
}

async function fetchJson(url, options = {}, attempts = 5) {
  for (let attempt = 1; attempt <= attempts; attempt++) {
    try {
      const response = await fetch(url, { ...options, headers: { "User-Agent": UA, Accept: "application/json", ...(options.headers || {}) } });
      const text = await response.text();
      if (!response.ok) throw new Error(`HTTP ${response.status}: ${text.slice(0, 120)}`);
      return JSON.parse(text);
    } catch (error) {
      if (attempt === attempts) throw error;
      console.warn(`  reintento ${attempt} (${error.message.slice(0, 80)})`);
      await sleep(4000 * attempt);
    }
  }
}

const OVERPASS = ["https://overpass-api.de/api/interpreter", "https://overpass.private.coffee/api/interpreter", "https://maps.mail.ru/osm/tools/overpass/api/interpreter"];
async function overpass(query) {
  for (let round = 0; round < 4; round++) {
    for (const endpoint of OVERPASS) {
      try {
        return await fetchJson(endpoint, {
          method: "POST",
          headers: { "Content-Type": "application/x-www-form-urlencoded" },
          body: "data=" + encodeURIComponent(`[out:json][timeout:180];${query}`)
        }, 1);
      } catch (error) {
        console.warn(`  Overpass ${new URL(endpoint).host}: ${error.message.slice(0, 60).replace(/\s+/g, " ")}`);
      }
    }
    await sleep(15000 * (round + 1));
  }
  throw new Error("Overpass no disponible");
}

const arcgis = (service, layer, where = "1=1") =>
  fetchJson(`${ARCGIS}/${service}/FeatureServer/${layer}/query?where=${encodeURIComponent(where)}&outFields=*&outSR=4326&f=geojson`);

// Elevación: Open Topo Data (SRTM 30 m, 1 petición/s) con Open-Meteo como respaldo. Se cachea por ruta.
let elevationCache = null;
async function elevations(points, cacheKey) {
  const file = path.join(CACHE, "elevations.json");
  if (!elevationCache) {
    try { elevationCache = JSON.parse(await fs.readFile(file, "utf8")); } catch { elevationCache = {}; }
  }
  const signature = `${cacheKey}:${points[0].map((v) => v.toFixed(4))}:${points.at(-1).map((v) => v.toFixed(4))}`;
  if (elevationCache[signature]) return elevationCache[signature];
  const coords = points.map((p) => `${p[0].toFixed(5)},${p[1].toFixed(5)}`).join("|");
  let result = null;
  for (let attempt = 0; attempt < 3 && !result; attempt++) {
    try {
      await sleep(1100);
      const data = await fetchJson(`https://api.opentopodata.org/v1/srtm30m?locations=${coords}`, {}, 1);
      if (data.status === "OK") result = data.results.map((r) => r.elevation ?? 0);
    } catch (error) {
      console.warn(`  opentopodata: ${error.message.slice(0, 60)}`);
      await sleep(3000);
    }
  }
  if (!result) {
    const url = `https://api.open-meteo.com/v1/elevation?latitude=${points.map((p) => p[0].toFixed(5)).join(",")}&longitude=${points.map((p) => p[1].toFixed(5)).join(",")}`;
    for (let attempt = 0; attempt < 4 && !result; attempt++) {
      try { result = (await fetchJson(url, {}, 1)).elevation; } catch { await sleep(61000); }
    }
  }
  if (!result) throw new Error("Sin datos de elevación");
  elevationCache[signature] = result;
  await fs.mkdir(CACHE, { recursive: true });
  await fs.writeFile(file, JSON.stringify(elevationCache));
  return result;
}

// ---------- municipios ----------
function ringsFromRelation(rel) {
  const outer = rel.members.filter((m) => m.type === "way" && m.role !== "inner" && m.geometry).map((m) => m.geometry.map((g) => [g.lat, g.lon]));
  return stitch(outer, 5);
}
function pointInRing([la, lo], ring) {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [yi, xi] = ring[i], [yj, xj] = ring[j];
    if ((yi > la) !== (yj > la) && lo < (xj - xi) * (la - yi) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

// ---------- programa ----------
async function main() {
  console.log("1/7 Municipios (OSM)…");
  const adminRaw = await cached("admin.json", () => overpass(`rel(${BBOX})[boundary=administrative][admin_level=8];out geom;`));
  const municipalities = adminRaw.elements
    .filter((r) => MUNICIPALITY_NAMES.some((n) => n.toLowerCase() === (r.tags.name || "").toLowerCase()) || /La Palma|Mazo|Sauces|Aridane|Breña|Garaf|Tijarafe|Puntagorda|Puntallana|Barlovento|Tazacorte|El Paso|Fuencaliente/.test(r.tags.name || ""))
    .map((r) => ({ name: r.tags.name, rings: ringsFromRelation(r) }));
  console.log(`   ${municipalities.length} municipios: ${municipalities.map((m) => m.name).join(", ")}`);
  const municipalityOf = (p) => {
    const hit = municipalities.find((m) => m.rings.some((ring) => pointInRing(p, ring)));
    if (hit) return hit.name;
    let best = null, bestD = Infinity;
    municipalities.forEach((m) => m.rings.forEach((ring) => ring.forEach((q, i) => {
      if (i % 5) return;
      const d = haversine(p, q);
      if (d < bestD) { bestD = d; best = m.name; }
    })));
    return best;
  };

  console.log("2/7 Senderos y rutas ciclistas (OSM)…");
  const routesRaw = await cached("routes.json", () => overpass(`rel(${BBOX})[route~"^(hiking|foot|bicycle)$"];out geom;`));
  console.log(`   ${routesRaw.elements.length} relaciones`);

  console.log("3/7 Datos del Cabildo de La Palma…");
  const gr131 = await cached("gr131.json", () => arcgis("senderos", 2, "ID IN ('GR1311','GR1312','GR1313')"));
  const btt = await cached("btt.json", () => arcgis("Rutas_Bicicleta", 0));
  const cicloRutas = await cached("ciclo.json", () => arcgis("Ruta_cicloturismo", 1));
  const cicloAvit = await cached("ciclo-avit.json", () => arcgis("Ruta_cicloturismo", 0));
  const miradores = await cached("miradores.json", () => arcgis("Miradores", 0));
  const astro = await cached("astro.json", () => arcgis("Miradores_astronomicos", 0));
  const visitantes = await cached("visitantes.json", () => arcgis("Instalaciones_Naturaleza", 5));
  const recreativas = await cached("recreativas.json", () => arcgis("Instalaciones_Naturaleza", 6));
  const acampada = await cached("acampada.json", () => arcgis("Instalaciones_Naturaleza", 4));
  const trailPoi = await cached("trail-poi.json", async () => {
    const all = [];
    for (let offset = 0; ; offset += 1000) {
      const page = await fetchJson(`${ARCGIS}/senderos/FeatureServer/1/query?where=1%3D1&outFields=*&outSR=4326&f=geojson&resultOffset=${offset}&resultRecordCount=1000`);
      all.push(...page.features);
      if (page.features.length < 1000) break;
    }
    return { features: all };
  });

  // ---- construir rutas ----
  const official = new Map(OFFICIAL.map((o) => [officialKey(o.code), o]));
  const routes = [];

  function officialKey(code) {
    let m = code.match(/^GR (13[01]) Etapa (\d+)/);
    if (m) return `GR${m[1]}-${m[2]}`;
    m = code.match(/^PR LP (\d+)(?:\.(\d+))?/);
    if (m) return `PR-${parseInt(m[1], 10)}${m[2] ? "." + parseInt(m[2], 10) : ""}`;
    m = code.match(/^SL \w+ (\d+)/);
    if (m) return `SL-${parseInt(m[1], 10)}`;
    return code;
  }
  function osmKey(tags, id) {
    const ref = (tags.ref || "").trim();
    let m;
    if (ref === "GR 130" && (m = (tags.name || "").match(/Etapa (\d+)/))) return `GR130-${m[1]}`;
    if (ref === "GR 130.1") return "GR130V1";
    if ((m = ref.match(/^PR[- ]LP (\d+)(?:\.(\d+))?$/))) return `PR-${parseInt(m[1], 10)}${m[2] ? "." + parseInt(m[2], 10) : ""}`;
    if ((m = ref.match(/^SL[- ][A-Z]{2} (\d+)$/))) return `SL-${parseInt(m[1], 10)}`;
    if (ref.startsWith("CIMA")) return ref;
    return `OSM-${id}`;
  }
  function prettyCode(key) {
    let m;
    if ((m = key.match(/^GR(13[01])-(\d+)$/))) return `GR ${m[1]} · Etapa ${m[2]}`;
    if (key === "GR130V1") return "GR 130.1";
    if ((m = key.match(/^PR-(\d+)(?:\.(\d+))?$/))) return `PR LP ${m[1].padStart(2, "0")}${m[2] ? "." + m[2] : ""}`;
    if ((m = key.match(/^SL-(\d+)$/))) return `SL ${m[1]}`;
    return "";
  }

  async function addRoute(def) {
    const tolerance = def.activity === "caminar" ? 6 : 12;
    const chains = stitch(def.lines).map((c) => simplify(c, tolerance)).filter((c) => c.length > 1 && lineLength(c) > 40);
    if (!chains.length) { console.warn(`   ! sin geometría: ${def.name}`); return; }
    let ordered = def.ordered ? chains : orderChains(chains);
    const measured = ordered.reduce((s, c) => s + lineLength(c), 0);
    // Una muestra cada ~100 m (mín. 100, máx. 600) para no subestimar el desnivel.
    const count = Math.max(100, Math.min(600, Math.round(measured / 100)));
    const { samples } = resample(ordered, count);
    const pts = samples.map((s) => s.p);
    let ele = [];
    for (let i = 0; i < pts.length; i += 100) ele.push(...await elevations(pts.slice(i, i + 100), `${def.id}#${count}#${i}`));
    // Rutas de descenso: el trazado debe empezar arriba.
    if (def.downhill && ele[0] < ele.at(-1)) {
      ordered = ordered.slice().reverse().map((c) => c.slice().reverse());
      ele = ele.slice().reverse();
    }
    // Suavizado ligero para no inflar el desnivel con el ruido del MDT.
    const smoothFull = ele.map((_, i) => {
      const w = ele.slice(Math.max(0, i - 1), i + 2);
      return w.reduce((a, b) => a + b, 0) / w.length;
    });
    let up = 0, down = 0;
    for (let i = 1; i < smoothFull.length; i++) {
      const d = smoothFull[i] - smoothFull[i - 1];
      if (d > 0) up += d; else down -= d;
    }
    // Perfil para la interfaz: 120 puntos.
    const smooth = Array.from({ length: 120 }, (_, k) => smoothFull[Math.round(k * (smoothFull.length - 1) / 119)]);
    const start = ordered[0][0];
    const end = ordered.at(-1).at(-1);
    const km = def.km || Math.round(measured / 100) / 10;
    const finalUp = def.up || Math.round(up / 10) * 10;
    routes.push({
      id: def.id,
      code: def.code || "",
      name: def.name,
      activity: def.activity,
      network: def.network,
      km,
      up: finalUp,
      down: Math.round(down / 10) * 10,
      maxEle: Math.round(Math.max(...ele)),
      minEle: Math.round(Math.min(...ele)),
      difficulty: def.difficulty || estimateDifficulty(def.activity, km, finalUp),
      difficultyEstimated: !def.difficulty,
      circular: haversine(start, end) < 400,
      municipality: municipalityOf(start),
      endMunicipality: municipalityOf(end),
      start: start.map(round5),
      end: end.map(round5),
      profile: smooth.map((e) => Math.round(e)),
      source: def.source,
      sourceLabel: def.sourceLabel,
      gpx: def.gpx || null,
      status: def.status || null,
      warning: def.warning || null,
      highlight: def.highlight || null,
      tops: def.tops || undefined,
      guided: def.guided || undefined,
      network2026: def.network2026,
      origin: def.origin,
      track: ordered.map((c) => c.map(([la, lo]) => [round5(la), round5(lo)]))
    });
  }

  function estimateDifficulty(activity, km, up) {
    // Esfuerzo equivalente (km planos) con umbrales por actividad.
    const effort = activity === "caminar" ? km + up / 100 : activity === "btt" ? km / 2 + up / 100 : km / 5 + up / 100;
    const [easy, mid, hard] = activity === "carretera" ? [8, 16, 30] : [10, 22, 35];
    if (effort < easy) return "Baja";
    if (effort < mid) return "Media";
    if (effort < hard) return "Alta";
    return "Extrema";
  }

  const relationLines = (rel) => rel.members
    .filter((m) => m.type === "way" && m.geometry && ["", "main", "forward", "backward"].includes(m.role || ""))
    .map((m) => m.geometry.filter(Boolean).map((g) => [g.lat, g.lon]));

  const SKIP = new Set([3353827, 49155]); // E7 duplicado y GR 131 (se usa el trazado oficial por etapas)
  const usedKeys = new Set();
  console.log("4/7 Procesando senderos + perfiles de elevación (Open-Meteo)…");
  for (const rel of routesRaw.elements) {
    if (SKIP.has(rel.id)) continue;
    const tags = rel.tags || {};
    const isBike = tags.route === "bicycle";
    const key = osmKey(tags, rel.id);
    if (usedKeys.has(key)) { console.warn(`   duplicado ${key}`); continue; }
    usedKeys.add(key);
    const off = official.get(key);
    const note = NOTES[key] || {};
    if (isBike) {
      const [, label, ends] = (tags.name || "").match(/^\[(.+?)\]\s*(.*)$/) || [];
      await addRoute({
        id: key.toLowerCase().replace(/\s+/g, "-"),
        code: label || tags.ref,
        name: (ends || tags.name).replace(" * ", " desde ").replace(" / ", " por "),
        activity: "carretera",
        network: "CIMA",
        km: Number(tags.distance) || null,
        up: Number(tags.ascent) || null,
        lines: relationLines(rel),
        source: tags.website || "https://www.retocima.es/",
        sourceLabel: "Ficha Reto CIMA",
        highlight: HIGHLIGHTS[key],
        origin: "OpenStreetMap · Reto CIMA",
        warning: key.startsWith("CIMA SC05") ? "Carretera de alta montaña: viento, frío y posibles cierres por nieve en invierno. Lleva luces y abrigo." : "Comparte carretera con vehículos: luces, casco y ropa visible."
      });
      continue;
    }
    const code = off ? off.code.replace(/^GR (\d+) Etapa (\d+)/, "GR $1 · Etapa $2") : prettyCode(key);
    const name = NAMES_2026[key] || (off ? off.name : (tags.name || "").replace(/^Wanderweg\s*/i, "") || (tags.from && tags.to ? `${tags.from} – ${tags.to}` : code));
    const official2026 = NETWORK_2026.has(key);
    const isNetworkCode = /^(GR|PR|SL)/.test(key);
    if (isNetworkCode && !official2026 && !note.warning) {
      note.warning = "No figura en el mapa oficial 2026 de la Red Insular de Senderos: puede estar sin mantenimiento o desclasificado. Consulta su estado antes de ir.";
    }
    await addRoute({
      id: key.toLowerCase().replace(/[^a-z0-9.]+/g, "-").replace(/\./g, "-"),
      code,
      name: name === code ? name : name,
      activity: "caminar",
      network: key.startsWith("GR") ? "GR" : key.startsWith("PR") ? "PR" : key.startsWith("SL") ? "SL" : "Local",
      km: off?.km || null,
      difficulty: off?.difficulty || null,
      lines: relationLines(rel),
      source: off?.url || `https://www.openstreetmap.org/relation/${rel.id}`,
      sourceLabel: off ? "Ficha oficial y estado" : "Ver en OpenStreetMap",
      status: GUIDED_ONLY[key] ? "Solo con empresa autorizada" : note.status,
      warning: GUIDED_ONLY[key] || note.warning,
      guided: Boolean(GUIDED_ONLY[key]),
      tops: TOP_2026[key],
      network2026: isNetworkCode ? official2026 : undefined,
      highlight: HIGHLIGHTS[key],
      origin: off ? "Red Insular de Senderos · trazado OpenStreetMap" : "OpenStreetMap"
    });
    process.stdout.write(".");
  }
  console.log();

  // GR 131 por etapas (trazado oficial del Cabildo).
  for (const f of gr131.features) {
    const stage = f.properties.ID.slice(-1);
    const key = `GR131-${stage}`;
    const off = official.get(key);
    const g = f.geometry;
    const lines = (g.type === "LineString" ? [g.coordinates] : g.coordinates).map((l) => l.map(([lo, la]) => [la, lo]));
    await addRoute({
      id: `gr131-${stage}`, code: `GR 131 · Etapa ${stage}`, name: off.name, activity: "caminar", network: "GR",
      km: off.km, difficulty: off.difficulty, lines, source: off.url, sourceLabel: "Ficha oficial y estado",
      gpx: `${SENDEROS}/wp-content/uploads/gpx/GR131${stage}.zip`,
      warning: NOTES[key]?.warning, highlight: HIGHLIGHTS[key], tops: TOP_2026[key], network2026: true,
      origin: "Red Insular de Senderos (Cabildo de La Palma)"
    });
  }

  console.log("5/7 Rutas BTT oficiales y cicloturismo…");
  const bttDiff = { "Muy dificil": "Extrema", "Dificil": "Alta", "Medio": "Media", "Fácil": "Baja" };
  for (const f of btt.features) {
    const p = f.properties;
    const [, n, title] = p.Rutas.match(/Ruta (\d+):\s*(.*)/);
    const g = f.geometry;
    const lines = (g.type === "LineString" ? [g.coordinates] : g.coordinates).map((l) => l.map(([lo, la]) => [la, lo]));
    await addRoute({
      id: `btt-${n}`, code: `BTT ${n}`, name: title, activity: "btt", network: p.Tipo.replace(/^Ruta /i, "").replace(/^\w/, (c) => c.toUpperCase()),
      km: Math.round(p.Longitud__ / 100) / 10, difficulty: bttDiff[p.Dificultad] || null, lines, downhill: /descenso/i.test(p.Tipo),
      source: BTT_URL, sourceLabel: "Red BTT oficial", highlight: HIGHLIGHTS[`BTT-${n}`],
      origin: "Red de rutas BTT del Cabildo de La Palma",
      warning: n === "6" || n === "5" ? "Atraviesa la vertiente oeste de Cumbre Vieja, afectada por la erupción de 2021: comprueba accesos y cierres." : "Pistas compartidas con senderistas: modera la velocidad y cede el paso."
    });
  }
  {
    const order = ["Santa Cruz de la Palma - San Pedro", "San Pedro-Mazo", "Mazo-Fuencaliente", "Fuencaliente - Las Manchas", "Las Manchas - El Paso"];
    const lines = order.flatMap((name) => cicloRutas.features.filter((f) => f.properties.DENOMINACI === name).flatMap((f) => {
      const g = f.geometry;
      return (g.type === "LineString" ? [g.coordinates] : g.coordinates).map((l) => l.map(([lo, la]) => [la, lo]));
    }));
    await addRoute({
      id: "ciclo-sur", code: "Cicloturismo", name: "Santa Cruz – Fuencaliente – El Paso", activity: "carretera", network: "Cabildo",
      lines, source: "https://www.opendatalapalma.es/", sourceLabel: "Datos abiertos del Cabildo",
      highlight: HIGHLIGHTS["CICLO-SUR"], origin: "Ruta cicloturista del Cabildo de La Palma",
      warning: "Comparte carretera con vehículos: luces, casco y ropa visible."
    });
  }

  console.log("6/7 Rutas sugeridas por carretera (OSRM)…");
  const suggestions = [
    { id: "vuelta-isla", key: "VUELTA", name: "Vuelta a La Palma", code: "Gran Fondo", way: [[28.6833, -17.7650], [28.5733, -17.7787], [28.4917, -17.8450], [28.6020, -17.9010], [28.6567, -17.9180], [28.7317, -17.9550], [28.7790, -17.9560], [28.8160, -17.9070], [28.8330, -17.8330], [28.8260, -17.8020], [28.7970, -17.7710], [28.7430, -17.7510], [28.6833, -17.7650]] },
    { id: "norte-tilos", key: "NORTE", name: "Santa Cruz – Los Tilos – Barlovento", code: "Ruta Pasos", way: [[28.6833, -17.7650], [28.7430, -17.7510], [28.7880, -17.7790], [28.7970, -17.7710], [28.8260, -17.8020]] },
    { id: "subida-time", key: "TIME", name: "Los Llanos – Mirador de El Time", code: "Ruta Pasos", way: [[28.6580, -17.9160], [28.6640, -17.9420], [28.6750, -17.9480], [28.6900, -17.9450]] }
  ];
  for (const s of suggestions) {
    const data = await cached(`osrm-${s.id}.json`, () => fetchJson(`https://router.project-osrm.org/route/v1/driving/${s.way.map(([la, lo]) => `${lo},${la}`).join(";")}?overview=full&geometries=geojson`));
    if (data.code !== "Ok") { console.warn(`   ! OSRM ${s.id}`); continue; }
    await addRoute({
      id: s.id, code: s.code, name: s.name, activity: "carretera", network: "Sugerida",
      lines: [data.routes[0].geometry.coordinates.map(([lo, la]) => [la, lo])], ordered: true,
      source: "https://www.openstreetmap.org/", sourceLabel: "Trazado sobre OpenStreetMap",
      highlight: HIGHLIGHTS[s.key], origin: "Propuesta de Pasos generada sobre la red de carreteras (OSM)",
      warning: "Trazado sugerido: revisa tráfico, túneles y obras antes de salir."
    });
  }

  console.log("7/7 Lugares y comercios…");
  const places = [];
  const pushPlace = (place) => {
    if (!place.name || !place.lat) return;
    const dup = places.find((p) => p.cat === place.cat && haversine([p.lat, p.lon], [place.lat, place.lon]) < 250 &&
      norm(p.name).slice(0, 10) === norm(place.name).slice(0, 10));
    if (dup) return;
    places.push({ ...place, lat: round5(place.lat), lon: round5(place.lon), municipality: municipalityOf([place.lat, place.lon]) });
  };
  const norm = (s) => s.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/^(mirador|mirador de|mirador del)\s+/, "");
  const pt = (f) => ({ lat: f.geometry.coordinates[1], lon: f.geometry.coordinates[0] });
  const tidy = (s) => String(s || "").replace(/\s+/g, " ").trim();

  miradores.features.forEach((f) => pushPlace({ cat: "mirador", name: tidy(f.properties.Name), ...pt(f), src: "Cabildo" }));
  astro.features.forEach((f) => pushPlace({ cat: "astro", name: `Mirador astronómico ${tidy(f.properties.Nombre)}`, desc: tidy(f.properties.Informacion).slice(0, 220), url: f.properties.web, ...pt(f), src: "Cabildo · Stars Island" }));
  visitantes.features.forEach((f) => pushPlace({ cat: "info", name: tidy(f.properties.nombre || f.properties.Nombre), desc: tidy(f.properties.descripci), url: f.properties.web, ...pt(f), src: "Cabildo" }));
  recreativas.features.forEach((f) => pushPlace({ cat: "recreativa", name: tidy(f.properties.nombre || f.properties.Nombre), desc: tidy(f.properties.descripci), ...pt(f), src: "Cabildo" }));
  acampada.features.forEach((f) => pushPlace({ cat: "acampada", name: tidy(f.properties.nombre || f.properties.Nombre), desc: tidy(f.properties.descripci), ...pt(f), src: "Cabildo" }));
  cicloAvit.features.forEach((f) => pushPlace({ cat: "avituallamiento", name: `Avituallamiento ciclista · ${tidy(f.properties.Nombre)}`, ...pt(f), src: "Cabildo" }));

  const trailCats = { Geol_Crater: "volcan", Geol_Montaña: "cumbre", Geol_Cueva: "cueva", Fuente_Natural: "agua", Arqueologico: "arqueologia", Otros_Refugio: "refugio", Otros_Area_Recr: "recreativa" };
  const businesses = [];
  trailPoi.features.forEach((f) => {
    const p = f.properties;
    if (!f.geometry) return;
    const name = tidy(p.DESCRIP);
    if (!name) return;
    if (p.SUBTIPO === "Viveres_Bar_Rest" || p.SUBTIPO === "Viveres_Tienda") {
      const lower = name.toLowerCase();
      const kind = p.SUBTIPO === "Viveres_Tienda" ? "tienda" : /^(bar|kiosko|kiosco|tasca|bodegón|pub)\b/.test(lower) ? "bar" : /^(caf[eé]|cafeter[ií]a)\b/.test(lower) ? "cafe" : /(panader|dulcer|pasteler)/.test(lower) ? "dulceria" : "restaurante";
      businesses.push({ name, kind, ...pt(f), onTrail: p.ID.split("-")[1], src: "Red de Senderos" });
      return;
    }
    if (trailCats[p.SUBTIPO]) pushPlace({ cat: trailCats[p.SUBTIPO], name, ...pt(f), src: "Red de Senderos" });
  });

  const poiRaw = await cached("poi.json", () => overpass(`(
    node(${BBOX})[natural~"^(peak|volcano)$"][name];
    nwr(${BBOX})[natural~"^(waterfall|cave_entrance|beach|tree|arch)$"][name];
    nwr(${BBOX})[leisure=swimming_area][name];
    nwr(${BBOX})[tourism~"^(viewpoint|attraction|museum)$"][name];
    nwr(${BBOX})[man_made~"^(lighthouse|observatory|telescope)$"][name];
    nwr(${BBOX})[historic~"^(archaeological_site|windmill)$"][name];
    nwr(${BBOX})[landuse=salt_pond][name];
  );out center tags;`));
  poiRaw.elements.forEach((e) => {
    const t = e.tags || {};
    const lat = e.lat ?? e.center?.lat, lon = e.lon ?? e.center?.lon;
    let cat = null;
    if (t.natural === "peak") cat = Number(t.ele) >= 1000 || /roque|pico/i.test(t.name) ? "cumbre" : null;
    else if (t.natural === "volcano") cat = "volcan";
    else if (t.natural === "waterfall") cat = "agua";
    else if (t.natural === "cave_entrance") cat = "cueva";
    else if (t.natural === "beach") cat = "playa";
    else if (t.leisure === "swimming_area") cat = "playa";
    else if (t.natural === "tree" || t.natural === "arch") cat = "naturaleza";
    else if (t.tourism === "viewpoint") cat = "mirador";
    else if (t.tourism === "museum") cat = "cultura";
    else if (t.tourism === "attraction") cat = "naturaleza";
    else if (t.man_made === "lighthouse") cat = "faro";
    else if (t.man_made === "observatory" || t.man_made === "telescope") cat = t.man_made === "observatory" ? "astro" : null;
    else if (t.historic === "archaeological_site") cat = "arqueologia";
    else if (t.historic === "windmill") cat = "cultura";
    else if (t.landuse === "salt_pond") cat = "naturaleza";
    if (!cat || lat == null) return;
    pushPlace({ cat, name: tidy(t.name), ele: t.ele ? Math.round(Number(t.ele)) : undefined, desc: tidy(t.description || "").slice(0, 200) || undefined, url: t.website || (t.wikipedia ? `https://${t.wikipedia.split(":")[0]}.wikipedia.org/wiki/${encodeURIComponent(t.wikipedia.split(":").slice(1).join(":"))}` : undefined), lat, lon, src: "OpenStreetMap" });
  });

  const bizRaw = await cached("business.json", () => overpass(`(
    nwr(${BBOX})[amenity~"^(restaurant|cafe|bar|pub|ice_cream)$"][name];
    nwr(${BBOX})[shop~"^(bakery|pastry|wine|deli|farm|bicycle|outdoor|sports|confectionery|cheese|craft|gift)$"][name];
    nwr(${BBOX})[craft=winery][name];
    nwr(${BBOX})[tourism=wine_cellar][name];
  );out center tags;`));
  const bizKind = (t) => t.amenity === "cafe" ? "cafe" : t.amenity === "restaurant" ? "restaurante" : ["bar", "pub"].includes(t.amenity) ? "bar" : t.amenity === "ice_cream" ? "heladeria" :
    t.craft === "winery" || t.shop === "wine" || t.tourism === "wine_cellar" ? "bodega" : ["bakery", "pastry", "confectionery"].includes(t.shop) ? "dulceria" :
      ["bicycle"].includes(t.shop) ? "bici" : ["outdoor", "sports"].includes(t.shop) ? "montana" : "tienda";
  bizRaw.elements.forEach((e) => {
    const t = e.tags || {};
    const lat = e.lat ?? e.center?.lat, lon = e.lon ?? e.center?.lon;
    if (lat == null) return;
    if (/^(McDonald|Burger King|KFC|Telepizza|Domino|Starbucks|Subway)/i.test(t.name)) return;
    businesses.push({ name: tidy(t.name), kind: bizKind(t), cuisine: t.cuisine ? t.cuisine.split(";")[0].replace(/_/g, " ") : undefined, lat, lon, web: t.website || t["contact:website"] || undefined, phone: t.phone || t["contact:phone"] || undefined, hours: t.opening_hours || undefined, osm: `${e.type}/${e.id}`, src: "OpenStreetMap" });
  });
  // Deduplicar comercios del Cabildo que ya están en OSM.
  const bizOut = [];
  businesses.forEach((b) => {
    const dup = bizOut.find((o) => haversine([o.lat, o.lon], [b.lat, b.lon]) < 120 && norm(o.name).replace(/^(bar|restaurante|cafeteria|kiosko|cafe)\s+/, "").slice(0, 8) === norm(b.name).replace(/^(bar|restaurante|cafeteria|kiosko|cafe)\s+/, "").slice(0, 8));
    if (dup) { if (b.onTrail) dup.onTrail = b.onTrail; return; }
    bizOut.push({ ...b, lat: round5(b.lat), lon: round5(b.lon), municipality: municipalityOf([b.lat, b.lon]) });
  });

  routes.sort((a, b) => a.activity.localeCompare(b.activity) || (a.code || a.name).localeCompare(b.code || b.name, "es", { numeric: true }));
  const placesSorted = places.filter((p) => p.municipality).sort((a, b) => a.name.localeCompare(b.name, "es"));
  const data = {
    generatedAt: new Date().toISOString().slice(0, 10),
    sources: [
      { name: "Red Insular de Senderos de La Palma", url: `${SENDEROS}/senderos/lista-de-senderos/` },
      { name: "Datos abiertos del Cabildo de La Palma", url: "https://www.opendatalapalma.es/" },
      { name: "OpenStreetMap (ODbL)", url: "https://www.openstreetmap.org/copyright" },
      { name: "Reto CIMA", url: "https://www.retocima.es/" },
      { name: "Open-Meteo (elevación)", url: "https://open-meteo.com/" }
    ],
    routes,
    places: placesSorted,
    businesses: bizOut.filter((b) => b.municipality).sort((a, b) => a.name.localeCompare(b.name, "es"))
  };
  await fs.mkdir(path.dirname(OUT), { recursive: true });
  await fs.writeFile(OUT, `// Generado por tools/build-data.mjs el ${data.generatedAt}. No editar a mano.\nwindow.PASOS_DATA = ${JSON.stringify(data)};\n`);
  const stat = await fs.stat(OUT);
  const count = (a) => routes.filter((r) => r.activity === a).length;
  console.log(`Listo: ${count("caminar")} senderos, ${count("carretera")} rutas de carretera, ${count("btt")} BTT, ${data.places.length} lugares, ${data.businesses.length} comercios → ${path.relative(ROOT, OUT)} (${Math.round(stat.size / 1024)} KB)`);
  const missing = OFFICIAL.filter((o) => !routes.some((r) => r.id === officialKey(o.code).toLowerCase().replace(/[^a-z0-9.]+/g, "-").replace(/\./g, "-") || r.id === officialKey(o.code).toLowerCase()));
  if (missing.length) console.log(`Senderos oficiales sin trazado en OSM: ${missing.map((o) => o.code).join(", ")}`);
}

main().catch((error) => { console.error(error); process.exit(1); });
