/* The live sound picture: time runs left to right, pitch bottom to top, louder is brighter.
   Each column covers about 11 ms, so quick trills stay visible. What is steady at a pitch (wind,
   traffic, hum) is taken off; what rises above it is what lights up. */
const N = 1024, HOP = 512;                          // samples per look, and between looks
export const LOW = 1000, HIGH = 10000;              // Hz: most birdsong
// Black (see-through on the glasses) to teal to green to yellow to white
const STOPS = [[0, 0, 0], [10, 84, 92], [50, 205, 140], [255, 225, 90], [255, 255, 255]];
const SHADES = new Uint32Array(256).map((_, i) => {
  const x = i / 255 * 4, k = Math.min(3, Math.floor(x)), [r, g, b] = STOPS[k].map((v, j) => Math.round(v + (STOPS[k + 1][j] - v) * (x - k)));
  return (255 << 24 | b << 16 | g << 8 | r) >>> 0;
});
const WIN = Float32Array.from({ length: N }, (_, i) => .5 - .5 * Math.cos(2 * Math.PI * i / N));
const COS = Float32Array.from({ length: N / 2 }, (_, i) => Math.cos(2 * Math.PI * i / N)), SIN = Float32Array.from({ length: N / 2 }, (_, i) => -Math.sin(2 * Math.PI * i / N));
const FLIP = Uint16Array.from({ length: N }, (_, i) => { let r = 0; for (let b = 1; b < N; b <<= 1) r = r << 1 | (i & b ? 1 : 0); return r; });
const re = new Float32Array(N), im = new Float32Array(N);
/* Loudness of each pitch in the N samples of `x` from `at`, in dB, into `out`. */
function look(x, at, out) {
  for (let i = 0; i < N; i++) { re[FLIP[i]] = x[at + i] * WIN[i]; im[i] = 0; }
  for (let len = 2; len <= N; len <<= 1) for (let i = 0, h = len >> 1, st = N / len; i < N; i += len) for (let k = 0; k < h; k++) {
    const c = COS[k * st], s = SIN[k * st], a = i + k, b = a + h, p = re[b] * c - im[b] * s, q = re[b] * s + im[b] * c;
    re[b] = re[a] - p; im[b] = im[a] - q; re[a] += p; im[a] += q;
  }
  for (let i = 0; i < N / 2; i++) out[i] = 10 * Math.log10(re[i] * re[i] + im[i] * im[i] + 1e-9);
}

export class Scope {
  /* Shows `view` columns and `height` pitches; sound comes at `rate` samples a second. Four times as much is
     kept, because on slow glasses a bird is named after its call has left the screen. */
  constructor(view, height, rate) {
    const width = view * 4;
    Object.assign(this, { view, width, height, rate, count: 0, rest: new Float32Array(0), usual: null, top: 20 });
    this.ring = document.createElement("canvas"); this.ring.width = width; this.ring.height = height;   // the newest column overwrites the oldest
    this.g = this.ring.getContext("2d", { willReadFrequently: false });
    this.db = new Float32Array(N / 2);
    this.low = Math.floor(LOW * N / rate); this.high = Math.min(N / 2 - 2, Math.ceil(HIGH * N / rate));
    this.peaks = new Float32Array(width * 2);       // for each column: the pitch (Hz) that stands out most, and by how many dB
  }
  get secondsPerColumn() { return HOP / this.rate; }

  /* Sound as it comes. */
  push(pcm) {
    const x = new Float32Array(this.rest.length + pcm.length);
    x.set(this.rest); x.set(pcm, this.rest.length);
    const n = Math.max(0, Math.floor((x.length - N) / HOP) + 1);
    if (n) {
      const img = this.g.createImageData(n, this.height), px = new Uint32Array(img.data.buffer);
      for (let c = 0; c < n; c++) this._column(x, c * HOP, px, c, n);
      const at = this.count % this.width;
      this.g.putImageData(img, at, 0);
      if (at + n > this.width) this.g.putImageData(img, at - this.width, 0);
      this.count += n;
    }
    this.rest = x.slice(n * HOP);
  }
  _column(x, at, px, c, n) {
    const { db, low, high, height: H } = this, warm = this.count + c < 60;
    look(x, at, db);
    if (!this.usual) this.usual = Float32Array.from(db);
    const u = this.usual;
    let best = 0, where = 0;
    for (let i = low; i <= high + 1; i++) {
      // Follows the background: down quickly, up slowly, so calls don't become part of it
      const d = db[i] - u[i];
      u[i] += d * (warm ? .15 : d < 0 ? .03 : .006);
      db[i] = d - 9;
      if (i <= high && db[i] > best) { best = db[i]; where = i; }
    }
    this.top = Math.max(16, best, this.top * .9985);
    const col = (this.count + c) % this.width;
    this.peaks[col * 2] = where * this.rate / N; this.peaks[col * 2 + 1] = best;
    for (let r = 0; r < H; r++) {
      const p = low + (high - low) * (H - 1 - r) / (H - 1), i = Math.floor(p), f = p - i, v = (db[i] * (1 - f) + db[i + 1] * f) / this.top;
      px[r * n + c] = SHADES[v <= 0 ? 0 : v >= 1 ? 255 : Math.floor(Math.pow(v, .8) * 255)];
    }
  }

  /* Draw the picture on `g`, newest on the right. */
  draw(g, x, y, w, h, step = 1) {
    this._part(g, Math.floor(this.count / step) * step - this.view, this.view, x, y, w, h);
  }
  /* `n` columns from column `from`; what is no longer kept, or not there yet, stays empty. */
  _part(g, from, n, x, y, w, h) {
    const k = w / n, a = Math.max(from, 0, this.count - this.width), b = Math.min(from + n, this.count);
    for (let c = a; c < b;) {
      const i = c % this.width, m = Math.min(b - c, this.width - i);
      g.drawImage(this.ring, i, 0, m, this.height, x + (c - from) * k, y, m * k, h);
      c += m;
    }
  }
  /* Where a time (seconds since the first sound) is in the picture, 0 (left) to 1 (right). */
  place(t) { return 1 + (t / this.secondsPerColumn - this.count) / this.view; }
  /* The strongest pitch between two times: { hz, over: dB above the background }. */
  strongest(from, to) {
    let hz = 0, over = 0;
    const a = Math.max(0, this.count - this.width, Math.floor(from / this.secondsPerColumn)), b = Math.min(this.count, Math.ceil(to / this.secondsPerColumn));
    for (let c = a; c < b; c++) { const i = c % this.width * 2; if (this.peaks[i + 1] > over) { over = this.peaks[i + 1]; hz = this.peaks[i]; } }
    return { hz, over };
  }
  /* A picture of the sound between two times, small enough to keep with the bird. */
  snap(from, to) {
    const c = document.createElement("canvas"); c.width = 256; c.height = 90;
    const g = c.getContext("2d"), a = Math.round(from / this.secondsPerColumn), n = Math.max(1, Math.round(to / this.secondsPerColumn) - a);
    g.fillStyle = "#000"; g.fillRect(0, 0, 256, 90);
    this._part(g, a, n, 0, 0, 256, 90);
    return c.toDataURL("image/webp", .7);
  }
}
