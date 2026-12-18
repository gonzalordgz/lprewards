// Seguimiento GPS de una ruta y verificación de que se ha completado.
// Regla: hay que pasar cerca de al menos el 80 % de los puntos de control del trazado
// y, en rutas lineales, llegar al final. Se descartan velocidades imposibles.
import { distance, samplesAlong } from "./utils.js";

const REQUIRED = 0.8;
const MAX_SPEED = { caminar: 4.5, btt: 20, carretera: 28 }; // m/s, por encima se considera vehículo
const RADIUS = { caminar: 70, btt: 100, carretera: 120 };

export class RouteTracker {
  constructor(route, { onUpdate, onComplete, onError, demo = false }) {
    this.route = route;
    this.demo = demo;
    this.onUpdate = onUpdate;
    this.onComplete = onComplete;
    this.onError = onError;
    const count = Math.min(120, Math.max(12, Math.round(route.km * 1000 / 250)));
    this.checkpoints = samplesAlong(route, count).map((p) => ({ p, hit: false }));
    this.radius = RADIUS[route.activity];
    this.path = [];
    this.moved = 0;
    this.startedAt = Date.now();
    this.suspicious = 0;
    this.finished = false;
    this.watchId = null;
    this.timer = null;
  }

  start() {
    if (this.demo) return this.simulate();
    if (!("geolocation" in navigator)) {
      this.onError?.("Tu navegador no permite usar la ubicación.");
      return;
    }
    this.watchId = navigator.geolocation.watchPosition(
      (pos) => this.handle([pos.coords.latitude, pos.coords.longitude], pos.coords.accuracy, pos.timestamp),
      (err) => this.onError?.(err.code === 1 ? "Necesitamos permiso de ubicación para verificar la ruta." : "No se pudo obtener tu ubicación. Prueba al aire libre."),
      { enableHighAccuracy: true, maximumAge: 5000, timeout: 30000 }
    );
    this.timer = setInterval(() => this.emit(), 1000);
  }

  // Modo demostración: recorre el trazado a velocidad acelerada.
  simulate() {
    const pts = samplesAlong(this.route, 160);
    let i = 0;
    this.timer = setInterval(() => {
      if (i >= pts.length) return;
      const jitter = () => (Math.random() - .5) * 0.0002;
      this.handle([pts[i][0] + jitter(), pts[i][1] + jitter()], 10, null, true);
      i++;
    }, 90);
  }

  handle(point, accuracy, timestamp, simulated = false) {
    if (this.finished) return;
    if (accuracy > 150) return; // lecturas poco fiables
    const last = this.path[this.path.length - 1];
    if (last && !simulated) {
      const d = distance(last.p, point);
      const dt = ((timestamp || Date.now()) - last.t) / 1000;
      if (dt > 0 && d / dt > MAX_SPEED[this.route.activity]) this.suspicious++;
      this.moved += d;
    } else if (last) {
      this.moved += distance(last.p, point);
    }
    this.path.push({ p: point, t: timestamp || Date.now() });
    this.checkpoints.forEach((c) => { if (!c.hit && distance(c.p, point) <= this.radius) c.hit = true; });
    this.emit(point);
    if (this.isComplete()) this.finish(true);
  }

  progress() {
    return this.checkpoints.filter((c) => c.hit).length / this.checkpoints.length;
  }

  isComplete() {
    const endReached = this.route.circular || this.checkpoints[this.checkpoints.length - 1].hit;
    return this.progress() >= REQUIRED && endReached;
  }

  elapsed() { return (Date.now() - this.startedAt) / 1000; }

  emit(point) {
    this.onUpdate?.({ progress: this.progress(), moved: this.moved, elapsed: this.elapsed(), point, path: this.path.map((x) => x.p), checkpoints: this.checkpoints });
  }

  finish(success) {
    if (this.finished) return;
    this.finished = true;
    this.stop();
    if (success) {
      const tooFast = this.suspicious > Math.max(5, this.path.length * 0.15);
      this.onComplete?.({ verified: !tooFast, demo: this.demo, durationSec: Math.round(this.elapsed()), movedMeters: this.moved, tooFast });
    }
  }

  stop() {
    if (this.watchId != null) navigator.geolocation.clearWatch(this.watchId);
    clearInterval(this.timer);
    this.watchId = null;
  }
}
