# Pasos — rutas y recompensas en La Palma

Prototipo web (PWA instalable) que une el senderismo y el ciclismo de La Palma con el comercio local:
completas rutas reales verificadas por GPS, compartes tu aventura en redes y canjeas puntos en bares,
restaurantes, bodegas y tiendas de la isla.

## Arrancar

- **En el ordenador**: ejecuta `start.bat` (servidor local en http://127.0.0.1:8765). El mapa no funciona
  abriendo `index.html` directamente (`file://`).
- **En el móvil**: ejecuta `ver-en-movil.bat`. Crea un enlace HTTPS temporal (`https://….trycloudflare.com`)
  con Cloudflare Tunnel; ábrelo en el móvil. Hace falta HTTPS para la cámara (QR) y el GPS. El enlace
  funciona mientras la ventana esté abierta y lo puede abrir cualquiera que lo tenga.

## Publicar en una web fija (gratis)

La web es estática (no necesita servidor propio). Opciones, de más fácil a más completa:

1. **Netlify Drop**: entra en https://app.netlify.com/drop y arrastra la carpeta del proyecto
   (puedes excluir `tools/`). Te da una dirección `https://algo.netlify.app` al momento.
2. **Cloudflare Pages**: `npx wrangler pages deploy . --project-name pasos-lapalma` (pide iniciar sesión).
3. **GitHub Pages**: sube la carpeta a un repositorio y activa Pages en *Settings → Pages*.

Tras publicar, genera los carteles QR desde la web publicada (Pasaporte → «Crea el cartel QR»): el QR
apunta a la dirección desde la que se genera.

## Funciones principales

- **Buscador global** (portada): rutas, lugares, comercios, municipios e ideas, sin acentos y por
  prefijo («pr lp 6», «cascada», «niños», «roque»). Enter busca en todas las rutas.
- **Ideas rápidas**: En familia, Paseos cortos, Imprescindibles, Volcanes, Bosques, Cascadas, Miradores,
  Playas, Estrellas, Bici de carretera, BTT, Cerca de mí.
- **Interfaz sencilla**: filtros avanzados y capas del mapa plegados; la ficha muestra lo esencial y
  el resto en «Más información». En móvil, barra inferior con botón central para escanear.
- **Rutas «En familia»**: a pie, ≤ 7 km, ≤ 350 m de subida, dificultad baja o media y sin avisos.
- **Pasaporte de sellos** (124 puntos: miradores, volcanes, cumbres, agua, estrellas… y socios):
  - **QR**: cartel con un enlace `#sello=<id>.<firma>`; se lee con la cámara del móvil o el lector de la app.
  - **GPS**: «Estoy aquí» o «Avísame al llegar» (también durante una ruta) si estás dentro del radio.
  - **Código impreso** (p. ej. `MIR-4B9U0`) para quien no pueda escanear.
  - Cada sello genera un **código de referencia** (`PAS-MIR1812-Q7K2D`) y suma puntos una sola vez.
- **Pasaportes por niveles**: Senderista principiante → explorador → Montañero → Leyenda, y Ciclista.
  5 rutas cada uno; al completarlo, puntos extra y un cupón regalo en un comercio.
- **Planes de un día** (7): rutas, lugares y comercios locales encadenados con horario realista (comida desde
  las 13:00, atardecer calculado según la fecha, desplazamientos en coche, bici o a pie). Los comercios se eligen
  de los datos reales cercanos a cada parada, con alternativas. Cada plan tiene su pasaporte: se sella cada
  parada por GPS (los comercios suman +10 pts y dan un código para enseñar en el local) y al completarlo hay premio.
  Se definen en `PLANS` dentro de `js/app.js`.
- **Tarjetas que giran** en listados, pasaportes y ficha de ruta: delante lo esencial, detrás tiempo actual,
  dificultad, descripción y cómo llegar.
- **Cupones con QR** para que el comercio los escanee al canjear.

## Estructura

| Ruta | Qué es |
| --- | --- |
| `index.html` | Página única: mapa, rutas, lugares, recompensas, comercios. |
| `css/styles.css` | Estilos (responsive, móvil primero en los modales). |
| `js/app.js` | Interfaz: mapa Leaflet, listado y ficha de rutas, perfil de elevación, tiempo, lugares, comercios. |
| `js/rewards.js` | Puntos, niveles, insignias, cupones y ofertas de socios (de ejemplo). Se guarda en `localStorage`. |
| `js/tracking.js` | Seguimiento GPS y verificación de ruta completada (80 % de puntos de control + final, control de velocidad). |
| `js/checkins.js` | Puntos de sello, firma del QR, códigos de referencia y detección por GPS. |
| `js/qr.js` | Generar (qrcode-generator) y leer (BarcodeDetector o jsQR) códigos QR; librerías bajo demanda. |
| `js/search.js` | Índice y puntuación del buscador global. |
| `js/share.js` | Tarjetas para Instagram/Facebook/X (historia 9:16, post 4:5, cuadrado) y enlaces de cada red. |
| `data/pasos-data.js` | Datos generados (no editar a mano). |
| `tools/build-data.mjs` | Script que descarga y procesa los datos. |
| `sw.js`, `manifest.webmanifest`, `icons/` | PWA: instalación y uso sin cobertura. |

## Datos y fuentes

Regenerar: `node tools/build-data.mjs` (usa caché en `tools/.cache`; `--refresh` para descargar de nuevo).

- **Senderos**: Red Insular de Senderos de La Palma (catálogo web y mapa oficial **edición 2026**: nombres,
  distancias, dificultad, «caminatas top»), trazados de OpenStreetMap y, para la GR 131 por etapas, del Cabildo.
- **BTT**: red oficial de 7 rutas desde El Pilar (datos abiertos del Cabildo).
- **Carretera**: puertos del Reto CIMA (OSM), ruta cicloturista del Cabildo y 3 rutas sugeridas generadas con OSRM.
- **Lugares**: miradores, miradores astronómicos, centros de visitantes, áreas recreativas y acampada (Cabildo),
  puntos de interés de la Red de Senderos y OSM (volcanes, cumbres, playas, cuevas, faros…).
- **Comercios**: OpenStreetMap + servicios señalados en la Red de Senderos.
- **Elevación**: Open Topo Data (SRTM 30 m) / Open-Meteo. **Tiempo**: Open-Meteo en vivo.

Avisos manuales (estado de senderos, rutas solo con guía) en `NOTES` y `GUIDED_ONLY` de `tools/build-data.mjs`:
revísalos periódicamente contra https://www.senderosdelapalma.es/senderos/estado-de-los-senderos/.

## Lo que es de prototipo (pendiente para producción)

- **Socios y ofertas son ejemplos**: ningún comercio ha firmado. Los comercios reales se muestran sin oferta.
- **Puntos, cupones e invitaciones viven en el dispositivo**: hace falta backend (cuentas, validación de
  rutas en servidor, canje con código de un solo uso que el comercio valida, panel para comercios).
- El formulario «Quiero ser socio» se guarda en local; no se envía a ningún sitio.
- **Firma de los QR en el navegador**: sirve para el prototipo, pero se puede falsificar. En producción
  el servidor debe emitir códigos que caduquen (rotativos), validar la posición y limitar reclamaciones.
- Las teselas de OpenStreetMap/OpenTopoMap tienen políticas de uso: en producción, usar un proveedor de
  mapas con plan propio (MapTiler, Stadia, Thunderforest…).

## Hacia la app móvil

La web ya es una PWA (se instala desde el navegador). El siguiente paso natural es empaquetarla con
Capacitor para publicarla en App Store / Google Play, añadiendo GPS en segundo plano (necesario para
seguir la ruta con la pantalla apagada) y compartir nativo a historias de Instagram.
