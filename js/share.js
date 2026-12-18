// Tarjetas para redes sociales (canvas) y enlaces para compartir.
import { formatKm, formatM, formatDuration, normalize } from "./utils.js";
import { estimateHours, routePoints, isCompleted } from "./rewards.js";

export const FORMATS = {
  story: { w: 1080, h: 1920, label: "Historia 9:16" },
  post: { w: 1080, h: 1350, label: "Post 4:5" },
  square: { w: 1080, h: 1080, label: "Cuadrado 1:1" }
};

const ACTIVITY_TAG = { caminar: "#senderismo", carretera: "#ciclismo", btt: "#mtb" };
const ACTIVITY_LABEL = { caminar: "Senderismo", carretera: "Bici de carretera", btt: "BTT" };

export function hashtags(route) {
  const place = route.municipality ? "#" + normalize(route.municipality).replace(/[^a-z]/g, "") : "";
  const extra = route.activity === "caminar" ? "#senderosdelapalma #hiking" : route.activity === "btt" ? "#bttlapalma #mountainbike" : "#cyclinglife #lapalmacycling";
  return `#LaPalma #IslaBonita #IslasCanarias ${ACTIVITY_TAG[route.activity]} ${extra} ${place} #PasosLaPalma`.replace(/\s+/g, " ").trim();
}

export function caption(route, completed) {
  const stats = `${formatKm(route.km)} · ${formatM(route.up)} de desnivel`;
  const opener = completed
    ? `✅ ¡Ruta completada! ${route.code ? route.code + " · " : ""}${route.name}`
    : `📍 Mi próxima aventura en La Palma: ${route.code ? route.code + " · " : ""}${route.name}`;
  return `${opener}\n${stats}\n${completed ? "Y ahora, a celebrarlo en un comercio local 🍷☕" : "¿Te vienes?"}\n\n${hashtags(route)}`;
}

export function shareLink(route, referralCode) {
  const url = new URL(location.href);
  url.search = "";
  if (referralCode) url.searchParams.set("ref", referralCode);
  url.hash = `ruta=${route.id}`;
  return url.href;
}

export function networkUrl(network, { text, url }) {
  const t = encodeURIComponent(text), u = encodeURIComponent(url);
  switch (network) {
    case "whatsapp": return `https://wa.me/?text=${encodeURIComponent(`${text}\n${url}`)}`;
    case "facebook": return `https://www.facebook.com/sharer/sharer.php?u=${u}`;
    case "x": return `https://x.com/intent/post?text=${t}&url=${u}`;
    case "telegram": return `https://t.me/share/url?url=${u}&text=${t}`;
    case "threads": return `https://www.threads.net/intent/post?text=${encodeURIComponent(`${text}\n${url}`)}`;
    case "linkedin": return `https://www.linkedin.com/sharing/share-offsite/?url=${u}`;
    case "email": return `mailto:?subject=${encodeURIComponent("Ruta en La Palma")}&body=${encodeURIComponent(`${text}\n\n${url}`)}`;
    default: return url;
  }
}

function wrapText(ctx, text, maxWidth) {
  const words = text.split(/\s+/);
  const lines = [];
  let line = "";
  for (const word of words) {
    const next = line ? `${line} ${word}` : word;
    if (ctx.measureText(next).width > maxWidth && line) { lines.push(line); line = word; } else line = next;
  }
  if (line) lines.push(line);
  return lines;
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

// Dibuja el trazado de la ruta encajado en un rectángulo.
function drawTrack(ctx, route, box, { color = "#f3df9a", width = 10, glow = true } = {}) {
  const pts = route.track.flat();
  const lat0 = pts.reduce((s, p) => s + p[0], 0) / pts.length;
  const k = Math.cos(lat0 * Math.PI / 180);
  const xs = pts.map((p) => p[1] * k), ys = pts.map((p) => -p[0]);
  const minX = Math.min(...xs), maxX = Math.max(...xs), minY = Math.min(...ys), maxY = Math.max(...ys);
  const scale = Math.min(box.w / (maxX - minX || 1e-6), box.h / (maxY - minY || 1e-6));
  const offX = box.x + (box.w - (maxX - minX) * scale) / 2, offY = box.y + (box.h - (maxY - minY) * scale) / 2;
  const project = ([la, lo]) => [offX + (lo * k - minX) * scale, offY + (-la - minY) * scale];
  ctx.save();
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  const stroke = (w, style) => {
    ctx.strokeStyle = style;
    ctx.lineWidth = w;
    route.track.forEach((chain) => {
      ctx.beginPath();
      chain.forEach((p, i) => { const [x, y] = project(p); i ? ctx.lineTo(x, y) : ctx.moveTo(x, y); });
      ctx.stroke();
    });
  };
  if (glow) stroke(width + 14, "rgba(0,0,0,.25)");
  stroke(width, color);
  const [sx, sy] = project(route.start), [ex, ey] = project(route.end);
  ctx.fillStyle = "#ffffff";
  ctx.beginPath(); ctx.arc(sx, sy, width * 1.4, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = "#c2553a";
  ctx.beginPath(); ctx.arc(ex, ey, width * 1.4, 0, Math.PI * 2); ctx.fill();
  ctx.restore();
}

function drawProfile(ctx, route, box) {
  const p = route.profile;
  const min = Math.min(...p), max = Math.max(...p);
  ctx.save();
  ctx.beginPath();
  p.forEach((e, i) => {
    const x = box.x + box.w * i / (p.length - 1);
    const y = box.y + box.h - (e - min) / (max - min || 1) * box.h;
    i ? ctx.lineTo(x, y) : ctx.moveTo(x, y);
  });
  ctx.lineTo(box.x + box.w, box.y + box.h);
  ctx.lineTo(box.x, box.y + box.h);
  ctx.closePath();
  ctx.fillStyle = "rgba(243,223,154,.28)";
  ctx.fill();
  ctx.restore();
}

export function drawCard(canvas, route, { format = "post", photo = null, theme = "photo", stats = true } = {}) {
  const { w, h } = FORMATS[format];
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d");
  const completed = isCompleted(route.id);
  const pad = 80;

  // Fondo
  const bg = ctx.createLinearGradient(0, 0, w, h);
  bg.addColorStop(0, "#1f3b2e");
  bg.addColorStop(1, "#4b6b4f");
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, w, h);

  if (photo && theme === "photo") {
    const scale = Math.max(w / photo.width, h / photo.height);
    ctx.drawImage(photo, (w - photo.width * scale) / 2, (h - photo.height * scale) / 2, photo.width * scale, photo.height * scale);
    const shade = ctx.createLinearGradient(0, 0, 0, h);
    shade.addColorStop(0, "rgba(15,28,21,.55)");
    shade.addColorStop(.3, "rgba(15,28,21,.05)");
    shade.addColorStop(.55, "rgba(15,28,21,.15)");
    shade.addColorStop(1, "rgba(15,28,21,.9)");
    ctx.fillStyle = shade;
    ctx.fillRect(0, 0, w, h);
  } else {
    // Textura de curvas de nivel
    ctx.strokeStyle = "rgba(230,240,210,.07)";
    ctx.lineWidth = 3;
    for (let i = 0; i < 18; i++) {
      ctx.beginPath();
      ctx.ellipse(w * .7, h * .38, 120 + i * 70, 80 + i * 52, -.4, 0, Math.PI * 2);
      ctx.stroke();
    }
    drawProfile(ctx, route, { x: 0, y: h * .52, w, h: h * .18 });
  }

  // Trazado de la ruta
  const trackBox = photo && theme === "photo"
    ? { x: w - pad - 300, y: pad + 90, w: 300, h: 300 }
    : { x: pad + 40, y: format === "story" ? 330 : 210, w: w - pad * 2 - 80, h: format === "story" ? 760 : format === "post" ? 470 : 330 };
  if (photo && theme === "photo") {
    ctx.fillStyle = "rgba(15,28,21,.45)";
    roundRect(ctx, trackBox.x - 24, trackBox.y - 24, trackBox.w + 48, trackBox.h + 48, 34);
    ctx.fill();
  }
  drawTrack(ctx, route, trackBox, { width: photo && theme === "photo" ? 7 : 11 });

  // Marca
  ctx.fillStyle = "#f4e7b4";
  ctx.font = "800 54px Manrope, sans-serif";
  ctx.fillText("pasos.", pad, pad + 40);
  ctx.font = "600 26px 'DM Sans', sans-serif";
  ctx.fillStyle = "rgba(255,255,255,.85)";
  ctx.fillText("LA PALMA · ISLAS CANARIAS", pad, pad + 84);

  if (completed) {
    ctx.save();
    ctx.translate(w - pad - 120, photo && theme === "photo" ? pad + 470 : pad + 40);
    ctx.rotate(.12);
    ctx.strokeStyle = "#f4e7b4";
    ctx.setLineDash([10, 8]);
    ctx.lineWidth = 4;
    ctx.beginPath(); ctx.arc(0, 0, 92, 0, Math.PI * 2); ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillStyle = "#f4e7b4";
    ctx.textAlign = "center";
    ctx.font = "800 30px Manrope, sans-serif";
    ctx.fillText("RUTA", 0, -10);
    ctx.fillText("COMPLETADA", 0, 26);
    ctx.font = "600 22px 'DM Sans', sans-serif";
    ctx.fillText("✓ verificada GPS", 0, 58);
    ctx.restore();
  }

  // Bloque inferior
  let y = h - pad;
  ctx.textAlign = "left";
  ctx.fillStyle = "rgba(255,255,255,.8)";
  ctx.font = "600 28px 'DM Sans', sans-serif";
  ctx.fillText("Descubre la isla paso a paso · #PasosLaPalma", pad, y);
  y -= 60;

  if (stats) {
    const items = [
      [formatKm(route.km), "distancia"],
      [formatM(route.up), "desnivel +"],
      [formatDuration(estimateHours(route)), "tiempo est."],
      [`+${routePoints(route)}`, "puntos"]
    ];
    const colW = (w - pad * 2) / items.length;
    items.forEach(([value, label], i) => {
      const x = pad + colW * i;
      ctx.fillStyle = "#ffffff";
      ctx.font = "800 46px Manrope, sans-serif";
      ctx.fillText(value, x, y - 34);
      ctx.fillStyle = "rgba(228,237,207,.85)";
      ctx.font = "500 24px 'DM Sans', sans-serif";
      ctx.fillText(label.toUpperCase(), x, y);
    });
    y -= 110;
    ctx.strokeStyle = "rgba(255,255,255,.25)";
    ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(pad, y + 18); ctx.lineTo(w - pad, y + 18); ctx.stroke();
    y -= 30;
  }

  ctx.font = "800 70px Manrope, sans-serif";
  const titleLines = wrapText(ctx, route.name, w - pad * 2).slice(0, 3);
  ctx.fillStyle = "#ffffff";
  titleLines.reverse().forEach((line) => { ctx.fillText(line, pad, y); y -= 80; });
  ctx.fillStyle = "#f4e7b4";
  ctx.font = "700 30px 'DM Sans', sans-serif";
  ctx.fillText(`${ACTIVITY_LABEL[route.activity].toUpperCase()}${route.code ? " · " + route.code.toUpperCase() : ""}`, pad, y + 20);
  return canvas;
}

export function canvasToFile(canvas, name) {
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => blob ? resolve(new File([blob], name, { type: "image/png" })) : reject(new Error("No se pudo generar la imagen")), "image/png");
  });
}
