// Generar y leer códigos QR. Las librerías se cargan solo cuando hacen falta.
const QR_LIB = "https://cdnjs.cloudflare.com/ajax/libs/qrcode-generator/1.4.4/qrcode.min.js";
const SCAN_LIB = "https://cdn.jsdelivr.net/npm/jsqr@1.4.0/dist/jsQR.js";
const loading = {};

function loadScript(src) {
  if (!loading[src]) {
    loading[src] = new Promise((resolve, reject) => {
      const script = Object.assign(document.createElement("script"), { src, async: true, crossOrigin: "anonymous" });
      script.onload = resolve;
      script.onerror = () => { delete loading[src]; reject(new Error("No se pudo cargar la librería QR")); };
      document.head.append(script);
    });
  }
  return loading[src];
}

export async function qrMatrix(text) {
  await loadScript(QR_LIB);
  const qr = window.qrcode(0, "M");
  qr.addData(text);
  qr.make();
  const n = qr.getModuleCount();
  return { n, dark: (r, c) => qr.isDark(r, c) };
}

// Dibuja el QR en un contexto 2D, en la caja (x, y, size).
export function paintQR(ctx, { n, dark }, x, y, size, { margin = 2, color = "#1f3b2e", background = "#fff" } = {}) {
  const cell = size / (n + margin * 2);
  ctx.fillStyle = background;
  ctx.fillRect(x, y, size, size);
  ctx.fillStyle = color;
  for (let r = 0; r < n; r++) {
    for (let c = 0; c < n; c++) {
      if (dark(r, c)) ctx.fillRect(Math.floor(x + (c + margin) * cell), Math.floor(y + (r + margin) * cell), Math.ceil(cell), Math.ceil(cell));
    }
  }
}

export async function drawQR(canvas, text, size = 240) {
  const matrix = await qrMatrix(text);
  canvas.width = canvas.height = size;
  paintQR(canvas.getContext("2d"), matrix, 0, 0, size);
  return canvas;
}

// ---------- lectura ----------
async function makeDetector() {
  if ("BarcodeDetector" in window) {
    try {
      const formats = await window.BarcodeDetector.getSupportedFormats?.();
      if (!formats || formats.includes("qr_code")) {
        const detector = new window.BarcodeDetector({ formats: ["qr_code"] });
        return async (source) => (await detector.detect(source))[0]?.rawValue || null;
      }
    } catch { /* usar jsQR */ }
  }
  await loadScript(SCAN_LIB);
  const canvas = document.createElement("canvas");
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  return async (source) => {
    const w = source.videoWidth || source.naturalWidth || source.width;
    const h = source.videoHeight || source.naturalHeight || source.height;
    if (!w || !h) return null;
    const scale = Math.min(1, 800 / Math.max(w, h));
    canvas.width = Math.round(w * scale);
    canvas.height = Math.round(h * scale);
    ctx.drawImage(source, 0, 0, canvas.width, canvas.height);
    const image = ctx.getImageData(0, 0, canvas.width, canvas.height);
    return window.jsQR(image.data, image.width, image.height, { inversionAttempts: "attemptBoth" })?.data || null;
  };
}

export class QRScanner {
  constructor(video, onResult) {
    this.video = video;
    this.onResult = onResult;
    this.stream = null;
    this.active = false;
  }

  async start() {
    if (!navigator.mediaDevices?.getUserMedia) throw new Error("Este navegador no permite usar la cámara aquí");
    this.detect = await makeDetector();
    this.stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: "environment" } }, audio: false });
    this.video.srcObject = this.stream;
    this.video.setAttribute("playsinline", "");
    await this.video.play();
    this.active = true;
    this.loop();
  }

  async loop() {
    if (!this.active) return;
    try {
      const value = this.video.readyState >= 2 ? await this.detect(this.video) : null;
      if (value && this.active) {
        this.stop();
        this.onResult(value);
        return;
      }
    } catch { /* fotograma ilegible: seguir */ }
    setTimeout(() => this.loop(), 220);
  }

  stop() {
    this.active = false;
    this.stream?.getTracks().forEach((t) => t.stop());
    this.stream = null;
    this.video.srcObject = null;
  }
}

export async function decodeImageFile(file) {
  const detect = await makeDetector();
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    return await detect(img);
  } finally {
    URL.revokeObjectURL(url);
  }
}
