/* The mic test: tunes the listening to the microphone it runs on. A computer plays the 30-second test sound (a
   sweep through all pitches, then five known birds). The glasses record it twice, once as it is and once with the
   microphone's own processing on, find the sweep, measure which pitches got lost, and let BirdNET name the birds
   in each version. The version that names them best is kept for listening. The recordings stay in memory only. */
import { ear, stop, setTune, equalize, EQ_HZ, micSettings } from "./engine.js";
import { detector } from "./birdnet/detector.js";
import { v3 } from "./birdnet/v3-service.js";
import { catalog } from "./birdnet/species.js";
import { StreamConverter } from "./birdnet/resample.js";

const SR = 32000, LOOP = 30, TAKE = 35, SWEEP = 4, FROM = 200, TO = 14000;   // seconds and Hz, as in the test sound
const BIRDS_AT = 5, WINDOWS = 11, EVERY = 2;         // the birds sing from second 5: checks of 3 seconds, as when listening
const CAST = ["Cyanocitta cristata", "Haemorhous mexicanus", "Junco hyemalis", "Poecile atricapillus", "Spinus tristis"];
const N = 1024, HOP = 512;
const BANDS = [[1500, 2500], [2500, 3500], [3500, 5000], [5000, 7000], [7000, 9000], [9000, 12000]];   // the first is what the others are compared with

let state = "ready", take = 0, part = 0, why = "", result = null, run = null, level = 0, changed = () => {};
const say = (h, p, more = "") => `<div class="idle"><h1>${h}</h1>${more}<p>${p}</p></div>`;

/* ---------------- screen ---------------- */
export function tuneView() {
  if (state === "record") return say(`Recording ${take + 1} of 2`, "Stay near the sound. Swipe up now and then to keep the display on.", `<div id="heard"></div><div class="bar"><u id="far"></u></div>`);
  if (state === "work") return say("Measuring…", "This can take a few minutes.", `<div class="bar"><u style="width:${Math.round(part * 100)}%"></u></div>`);
  if (state === "result") return say(result.better ? "Tuned" : "Already best", `Named ${result.after} of 5 birds${result.better ? `, up from ${result.before}` : ""}. Tell Claude this code:`, "") + `<div class="idle"><h1>${result.code}</h1></div>`;
  return say("Mic test", why || "Play the test sound on your computer first. Then this listens for about a minute and tunes itself. The sound stays on your glasses.");
}
export const tuneBusy = () => state === "record" || state === "work";
export const tuneHint = () => (tuneBusy() ? "" : state === "result" ? "Pinch: again" : "Pinch: start");
/* The parts that move, without drawing the whole screen again. */
export function tunePaint() {
  const far = document.getElementById("far");
  if (!run || !far) return;
  far.style.width = Math.min(100, run.n / (TAKE * SR) * 100) + "%";
  const db = level > 0 ? 20 * Math.log10(level) : -90, k = Math.max(0, Math.min(16, Math.round((db + 70) / 4)));
  document.getElementById("heard").textContent = "■".repeat(k) + "□".repeat(16 - k); level *= .8;
}
export function tunePinch(redraw) { changed = redraw; if (!tuneBusy()) test(); }
export function tuneStop(text = "") {
  if (!run) return;
  const me = run; run = null; close(me);
  state = "ready"; why = text; changed();
}
function close(me) { me.lock?.release().catch(() => {}); me.stream?.getTracks().forEach(t => t.stop()); me.ctx?.close().catch(() => {}); }
document.addEventListener("visibilitychange", () => { if (document.hidden && state === "record") tuneStop("The display turned off. Pinch to start over."); });
addEventListener("pagehide", () => tuneStop());

/* ---------------- recording ---------------- */
async function record(me, processing) {
  me.n = 0; me.pcm = new Float32Array(TAKE * SR);
  me.ctx = new AudioContext(); me.ctx.resume();
  const stream = me.stream = await (ear.source ? ear.source(processing) : navigator.mediaDevices.getUserMedia({ audio: micSettings(processing) }));
  if (run !== me) return close(me);
  me.lock = await navigator.wakeLock?.request("screen").catch(() => null);
  await me.ctx.audioWorklet.addModule(new URL("./birdnet/audio-processor.js", import.meta.url));
  if (run !== me) return close(me);
  const node = new AudioWorkletNode(me.ctx, "audio-processor"), to32 = new StreamConverter(me.ctx.sampleRate, SR);
  me.ctx.createMediaStreamSource(stream).connect(node); node.connect(me.ctx.destination);
  await new Promise((full, fail) => {
    stream.getAudioTracks()[0].onended = () => fail(new Error("The microphone stopped."));
    setTimeout(() => me.n || fail(new Error("No sound is coming from the microphone.")), 8000);
    node.port.onmessage = e => {
      if (run !== me) return full();
      for (const x of to32.process(e.data)) { level = Math.max(level, Math.abs(x)); if (me.n < me.pcm.length) me.pcm[me.n++] = x; }
      if (me.n === me.pcm.length) full();
    };
  });
  close(me);
  return me.pcm;
}

/* ---------------- measuring ---------------- */
/* Power of each pitch over time: frames of N samples, HOP apart. */
function spectrum(x) {
  const bins = N / 2, frames = Math.floor((x.length - N) / HOP) + 1, out = new Float32Array(frames * bins), re = new Float32Array(N), im = new Float32Array(N);
  for (let f = 0; f < frames; f++) {
    for (let i = 0, j = 0; i < N; i++) {             // in bit-reversed order
      re[j] = x[f * HOP + i] * (.5 - .5 * Math.cos(2 * Math.PI * i / N)); im[j] = 0;
      let b = N >> 1; while (j & b) { j ^= b; b >>= 1; } j |= b;
    }
    for (let len = 2; len <= N; len <<= 1) for (let k = 0, h = len >> 1; k < h; k++) {
      const c = Math.cos(2 * Math.PI * k / len), s = -Math.sin(2 * Math.PI * k / len);
      for (let a = k; a < N; a += len) { const b = a + h, p = re[b] * c - im[b] * s, q = re[b] * s + im[b] * c; re[b] = re[a] - p; im[b] = im[a] - q; re[a] += p; im[a] += q; }
    }
    for (let i = 0; i < bins; i++) out[f * bins + i] = re[i] * re[i] + im[i] * im[i];
  }
  return { out, frames, bins };
}
const K = SWEEP / Math.log(TO / FROM), pitch = t => FROM * Math.exp(t / K), when = hz => K * Math.log(hz / FROM);
/* Where the sweep starts, in frames, and how clearly it was heard (0 to 1). */
function findSweep({ out, frames, bins }) {
  const from = Math.ceil(when(500) * SR / HOP), to = Math.floor(when(5000) * SR / HOP), sum = new Float32Array(frames);
  for (let f = 0; f < frames; f++) for (let i = 10; i < bins; i++) sum[f] += out[f * bins + i];
  let best = { at: 0, clear: 0 };
  for (let s = 0; s + SWEEP * SR / HOP < frames; s++) {
    let hit = 0;
    for (let k = from; k < to; k++) {
      const b = Math.round(pitch((k * HOP + N / 2) / SR) * N / SR), r = (s + k) * bins;
      hit += (out[r + b - 1] + out[r + b] + out[r + b + 1]) / (sum[s + k] + 1e-12);
    }
    if (hit / (to - from) > best.clear) best = { at: s, clear: hit / (to - from) };
  }
  return best;
}
/* For each band: how much weaker it came through than the first (dB), and how far it stood above the quiet part. */
function losses({ out, bins }, at) {
  const row = BANDS.map(([lo, hi]) => {
    const a = Math.floor(lo * N / SR), b = Math.ceil(hi * N / SR), power = (t0, t1) => {
      let p = 0, n = 0;
      for (let f = at + Math.ceil(t0 * SR / HOP); f < at + t1 * SR / HOP; f++, n++) for (let i = a; i < b; i++) p += out[f * bins + i];
      return p / n + 1e-12;
    };
    const loud = power(when(lo) + .03, when(hi) - .03), quiet = power(SWEEP + .4, SWEEP + .9);
    return { level: 10 * Math.log10(loud), over: 10 * Math.log10(loud / quiet) };
  });
  return row.map(r => ({ lost: row[0].level - r.level, over: r.over }));
}
/* The birds' part of the test sound; it may run over the end of the recording into the start of the next loop. */
function birds(x, at) {
  const y = new Float32Array(((WINDOWS - 1) * EVERY + 3) * SR), a = at * HOP + BIRDS_AT * SR;
  for (let i = 0; i < y.length; i++) y[i] = x[a + i < x.length ? a + i : a + i - LOOP * SR];
  return y;
}
async function boosted(x, gains) {
  const c = new OfflineAudioContext(1, x.length, SR), s = c.createBufferSource();
  s.buffer = c.createBuffer(1, x.length, SR); s.buffer.copyToChannel(x, 0);
  equalize(c, s, gains).connect(c.destination); s.start();
  return (await c.startRendering()).getChannelData(0);
}
/* How well the birds are recognized: each bird's best score, and how many would be named. */
async function judge(me, x, progress) {
  const index = CAST.map(sci => catalog.sci.indexOf(sci)), all = [];
  for (let w = 0; w < WINDOWS && run === me; w++) {
    all.push(await v3.scoreWindow(x.slice(w * EVERY * SR, (w * EVERY + 3) * SR), { gen: "tune", priority: 0 }));
    progress();
  }
  const best = index.map(i => Math.max(...all.map(s => s[i]))), named = index.filter((i, k) => best[k] >= .5 || all.filter(s => s[i] >= .25).length >= 3).length;
  return { named, points: named + best.reduce((a, b) => a + b, 0) };
}

async function test() {
  stop();                                            // one use of the microphone at a time
  const me = run = {}, takes = [];
  why = ""; state = "record";
  try {
    for (take = 0; take < 2; take++) { changed(); takes.push(await record(me, !!take)); if (run !== me) return; }
    state = "work"; part = 0; changed();
    const heard = takes.map(x => { const s = spectrum(x), f = findSweep(s); return { ...f, loss: losses(s, f.at) }; });
    if (heard[0].clear < .12 && heard[1].clear < .12) return tuneStop("The test sound wasn't heard clearly. Turn it up or go closer, then pinch to start over.");
    await detector.load();
    if (run !== me) return;
    let t0 = performance.now(), done = 0;
    const step = () => { part = ++done / (WINDOWS * 4); changed(); }, tries = [];
    for (const p of [0, 1]) {
      if (heard[p].clear < .12) { done += WINDOWS * 2; continue; }
      const x = birds(takes[p], heard[p].at);
      tries.push({ p, gains: [0, 0, 0, 0, 0], ...await judge(me, x, step) });
      // Bring back what was lost, in steps of 3 dB, but only where there is more than noise to bring back
      const gains = heard[p].loss.slice(1).map(b => (b.over < 8 ? 0 : Math.max(0, Math.min(4, Math.round(b.lost / 3)))));
      if (gains.some(Boolean)) tries.push({ p, gains, ...await judge(me, await boosted(x, gains), step) }); else done += WINDOWS;
      if (run !== me) return;
    }
    const seconds = (performance.now() - t0) / 1000 / (tries.length * WINDOWS);
    // A change has to be clearly better, or the plain microphone stays
    const plain = tries.find(t => !t.p && !t.gains.some(Boolean)), top = tries.reduce((a, b) => (b.points > a.points ? b : a)), win = plain && top.points < plain.points + .4 ? plain : top;
    setTune({ processing: !!win.p, gains: win.gains });
    // First group: processing, gains. Second: birds named with the plain microphone and now, tenths of a second a check.
    // Third: how much was lost at 3.5-5, 5-7, 7-9 and 9-12 kHz with the plain microphone, in steps of 5 dB.
    const h = heard[plain ? 0 : 1];
    result = { better: win !== plain, before: plain?.named ?? 0, after: win.named, tries, heard,
      code: [win.p + win.gains.join(""), `${plain?.named ?? 9}${win.named}${String(Math.min(99, Math.round(seconds * 10))).padStart(2, "0")}`, h.loss.slice(2).map(b => (b.over < 8 ? 9 : Math.max(0, Math.min(8, Math.round(b.lost / 5))))).join("")].join("-") };
    console.info("mic test", JSON.stringify(result));
    run = null; state = "result"; changed();
  } catch (e) {
    if (run !== me) return;
    console.error("mic test:", e);
    tuneStop(`${e.name === "NotAllowedError" ? "Allow the microphone under Permissions in the app menu." : e.message} Pinch to start over.`);
  }
}
