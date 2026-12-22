/* Prototipo de huella espectral temporal, opera localmente en el navegador. */
const STEP_MS = 150;
const CAPTURE_SECONDS = 10;
const MATCH_SECONDS = 3.1;
const MATCH_FRAMES = Math.round(MATCH_SECONDS * 1000 / STEP_MS);
const THRESHOLD = 0.50; // Similitud experimental, NO probabilidad estadistica.
class HuellaAudio {
  constructor() { this.ctx = null; this.stream = null; this.timer = null; this.analizador = null; }
  async iniciar(onFrame) {
    if (this.ctx) await this.detener();
    this.stream = await navigator.mediaDevices.getUserMedia({
      audio: {
        echoCancellation: false, noiseSuppression: false, autoGainControl: false
      }
    });
    try {
      this.ctx = new (window.AudioContext || window.webkitAudioContext)();
      await this.ctx.resume();
      const source = this.ctx.createMediaStreamSource(this.stream);
      this.analizador = this.ctx.createAnalyser();
      this.analizador.fftSize = 4096;
      this.analizador.smoothingTimeConstant = 0;
      source.connect(this.analizador);
      const freq = new Float32Array(this.analizador.frequencyBinCount);
      const time = new Float32Array(this.analizador.fftSize);
      const take = () => {
        if (!this.analizador) return;
        this.analizador.getFloatFrequencyData(freq);
        this.analizador.getFloatTimeDomainData(time);
        let sum = 0;
        for (let i = 0; i < time.length; i++) sum += time[i] * time[i];
        const rms = Math.sqrt(sum / time.length);
        // Registrar el perfil de energia en 20 bandas logaritmicas.
        const bands = []; const low = 190, high = 4000, N = 20;
        const hzBin = this.ctx.sampleRate / this.analizador.fftSize;
        let maxDB = -Infinity;
        for (let b = 0; b < N; b++) {
          const a = low * Math.pow(high / low, b / N);
          const z = low * Math.pow(high / low, (b + 1) / N);
          const first = Math.max(1, Math.floor(a / hzBin));
          const last = Math.min(freq.length - 1, Math.ceil(z / hzBin));
          let power = 0, n = 0;
          for (let i = first; i <= last; i++) {
            const db = freq[i];
            if (Number.isFinite(db)) {
              power += Math.pow(10, db / 10); n++; if (db > maxDB) maxDB = db;
            }
          }
          bands.push(n ? Math.log(1e-12 + power / n) : Math.log(1e-12));
        }
        const mean = bands.reduce((a, b) => a + b, 0) / N;
        const v = bands.map(x => x - mean);
        const norm = Math.hypot(...v);
        const active = rms > 0.003 && maxDB > -85 && norm > 0.3; onFrame(active ? v.map(x => Math.round(100 * x / norm) / 100) : null, rms, maxDB);
      };
      this.timer = setInterval(take, STEP_MS);
    } catch (err) { await this.detener(); throw err; }
  }
  async detener() {
    if (this.timer !== null) clearInterval(this.timer);
    this.timer = null;
    if (this.stream) this.stream.getTracks().forEach(t => t.stop());
    this.stream = null; this.analizador = null;
    if (this.ctx) { try { await this.ctx.close(); } catch (e) { } }
    this.ctx = null;
  }
}
function huellaValida(obj) {
  return obj && obj.version === 1 && obj.stepMs === STEP_MS &&
    Array.isArray(obj.frames) && obj.frames.length >= MATCH_FRAMES &&
    obj.frames.length <= 150 && obj.frames.every(v => v === null || (Array.isArray(v) && v.length === 20 &&
      v.every(x => typeof x === 'number' && Number.isFinite(x) && Math.abs(x) < 10)));
}
// Media de cosenos entre vectores+similitud de evolucion en el tiempo.
function comparar(ref, current) {
  const L = current.length;
  if (ref.length < L) return 0;
  let best = 0;
  for (let offset = 0; offset <= ref.length - L; offset++) {
    const valid = [];
    for (let i = 0; i < L; i++) if (ref[offset + i] && current[i]) valid.push(i);
    if (valid.length < L * 0.72) continue;
    const aMean = new Array(20).fill(0), bMean = new Array(20).fill(0);
    for (const i of valid) for (let b = 0; b < 20; b++) {
      aMean[b] += ref[offset + i][b] / valid.length;
      bMean[b] += current[i][b] / valid.length;
    }
    let raw = 0, centered = 0, an = 0, bn = 0;
    for (const i of valid) for (let b = 0; b < 20; b++) {
      const a = ref[offset + i][b], c = current[i][b];
      raw += a * c;
      centered += (a - aMean[b]) * (c - bMean[b]);
      an += (a - aMean[b]) ** 2; bn += (c - bMean[b]) ** 2;
    }
    const rawSim = raw / valid.length;
    const dynSim = an > 1e-6 && bn > 1e-6 ? centered / Math.sqrt(an * bn) : 0;
    const score = Math.max(0, 0.35 * rawSim + 0.65 * dynSim);
    if (score > best) best = score;
  }
  return Math.min(1, best);
}
