/* The ears of the bird apps: the glasses' microphone, the sound picture, BirdNET and this place's birds.
   An app sets `ear.onchange` (redraw) and `ear.onbird` (a bird was named), calls start() from a pinch, and
   reads the rest from `ear`. Sound never leaves the glasses. */
import { detector } from "./birdnet/detector.js";
import { v3 } from "./birdnet/v3-service.js";
import { catalog } from "./birdnet/species.js";
import { Scope } from "./scope.js";

const PLACE = "bird-place", LOCALS = "bird-local", SCORES = "bird-geo", TRYING = "bird-trying", SENS = "bird-sens", TUNE = "bird-tune";
const LOCAL = 0.03;                                  // the location score from which a bird counts as local
const memory = () => Math.max(10, 3.5 / detector.rate);   // how many seconds back matches add up: always room for three
/* How sure to be. `one`: a single match this good names a bird (adjusted for how common the bird is here).
   `many`: or three matches this good in a short while, unless the bird is unusual here.
   Measured on a one-minute recording made quieter, noisier and voice-filtered: "Normal" named 22 of 30
   birds against 17 for BirdNET Live's own rule, with no wrong ones. */
export const LEVELS = [{ name: "Careful", one: .7, many: .4 }, { name: "Normal", one: .5, many: .25 }, { name: "Eager", one: .35, many: .15 }];

const read = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } };
const write = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch { return false; } };
const forget = k => { try { localStorage.removeItem(k); } catch { /* blocked */ } };
const credit = c => (c ? [c.author, c.license].filter(Boolean).join(", ").slice(0, 80) : "");
const logit = p => { p = Math.min(1 - 1e-6, Math.max(1e-6, p)); return Math.log(p / (1 - p)); };

export const ear = {
  state: "off",                                      // "off", "ask", "load" or "on"
  load: { text: "", part: 0, detail: "" },
  trouble: null,                                     // [title, text] when something went wrong
  local: read(LOCALS, []),                           // this week's likely birds, most likely first: { sci, name, rar, geo, by }
  heard: new Map(),                                  // this session's named birds: sci -> { sci, name, rar, geo, by, conf, best, last, hz, over, pic, clip }
  guess: null,                                       // the best match not sure enough yet: { sci, name, conf, last }
  marks: [],                                         // where birds are in the picture: { from, to, name }
  scope: null,
  level: Math.min(2, Math.max(0, read(SENS, 1))),
  facts: { rate: 0, filter: null, top: 0, ms: 0, checks: 0, every: 2, awake: "" },
  source: null,                                      // where sound comes from instead of the microphone (tryout.js)
  onchange() {}, onbird() {},
};
if (read(TRYING, 0)) {
  forget(TRYING);
  ear.trouble = ["Closed last time", "It stopped while starting bird recognition, so your glasses may be short on memory. Pinch to try again."];
}
export function setLevel(n) { ear.level = Math.min(2, Math.max(0, n)); write(SENS, ear.level); ear.onchange(); }

/* ---------------- tuned to the microphone (tune.js) ---------------- */
/* `processing`: the microphone's own noise removal. `gains`: how much to boost each pitch of EQ_HZ, in steps of 3 dB. */
export const EQ_HZ = [3000, 4200, 6000, 8000, 10500];
let tune = read(TUNE, { processing: false, gains: [0, 0, 0, 0, 0] });
export function setTune(t) { tune = t; write(TUNE, t); }
export const micSettings = on => ({ channelCount: 1, echoCancellation: on, noiseSuppression: on, autoGainControl: on });
/* Adds the boosts after `node`; answers the last node. */
export function equalize(ctx, node, gains) {
  EQ_HZ.forEach((hz, i) => {
    if (!gains[i]) return;
    const f = ctx.createBiquadFilter();
    f.type = "peaking"; f.frequency.value = hz; f.Q.value = 2; f.gain.value = gains[i] * 3;
    node.connect(f); node = f;
  });
  return node;
}

const WHY = {
  NotFoundError: ["Microphone is off for this app", "In the Meta AI app, turn on Developer Mode with a verified developer account. Then reopen this app."],
  NotAllowedError: ["Microphone not allowed", "Allow it under Permissions in the app menu, then pinch to try again."],
  NotReadableError: ["Microphone is busy", "End your call or recording, then pinch to try again."],
};
let deafUntil = 0;
/* Don't listen for this many seconds: a recording is playing. Sound and picture both stand still meanwhile. */
export const hold = s => { deafUntil = performance.now() + s * 1000; };
let run = null, recent = [], birds = null;           // birds: every bird the models know, with its score for this place
const show = (state, load) => { ear.state = state; if (load) ear.load = load; ear.onchange(); };

/* ---------------- naming birds ---------------- */
/* Each check gives every bird a score for the last 3 seconds of sound. */
detector.onScores = (scores, start, ms) => {
  const me = run, f = ear.facts;
  if (!me) return;
  if (!f.checks++) forget(TRYING);
  f.ms = ms; f.every = 1 / detector.rate;
  const from = me.offset + start, to = from + 3, t = Date.now() / 1000, rule = LEVELS[ear.level], geo = detector.geo;
  const usual = geo ? logit(Math.min(.9, geo.neutral)) : 0;
  birds = birds || detector.species().filter(b => detector.isBird(b.index) && (!geo || b.geoscore != null));
  recent.push({ start, scores });
  recent = recent.filter(r => start - r.start <= memory());
  let guess = null;
  for (const b of birds) {
    const s = scores[b.index] * catalog.factor[b.index];
    if (s < .1) continue;
    // 0 for birds that are common here, down to -4 for ones nobody expects
    const odds = geo ? Math.max(-4, Math.min(0, logit(b.geoscore) - usual)) : 0;
    const known = ear.heard.get(b.scientificName);
    const sure = logit(s) + odds * .5 >= logit(rule.one) || (s >= rule.many && odds > -1.5 && recent.filter(r => r.scores[b.index] * catalog.factor[b.index] >= rule.many).length >= 3);
    if (!sure && !(known && s >= rule.many)) { if (!guess || s > guess.conf) guess = { sci: b.scientificName, name: b.commonNameI18n, conf: s, last: t }; continue; }
    const w = known || { sci: b.scientificName, name: b.commonNameI18n, rar: Birds.rarity(b.geoscore), geo: b.geoscore, by: credit(b.photoCredit), best: 0, hz: 0, over: 0 };
    w.conf = s; w.last = t; w.clip = null;           // `clip` is there only in the moment of a new best match
    if (s > w.best) {
      w.best = s;
      // Very late answers can come after the sound is gone; keep the earlier picture then
      const top = me.scope.strongest(from, to);
      if (top.hz) { w.pic = me.scope.snap(from, to); w.clip = detector.clip(start); Object.assign(w, top); }
    }
    ear.heard.delete(w.sci); ear.heard.set(w.sci, w);
    const m = ear.marks.findLast?.(x => x.name === w.name) || null;
    if (m && from <= m.to + .5) m.to = to; else ear.marks.push({ from, to, name: w.name });
    ear.onbird(w, !known);
  }
  if (guess) ear.guess = guess; else if (ear.guess && t - ear.guess.last > 6) ear.guess = null;
  ear.marks = ear.marks.filter(m => me.scope.place(m.to) > 0);
  ear.onchange();
};
v3.onStart = () => { if (run) write(TRYING, 1); };                 // left behind if starting the model closes the app
v3.onDead = () => { detector.loading = null; stop(["Not enough memory", "Your glasses couldn't keep bird recognition running. Pinch to try again."]); };

/* ---------------- place ---------------- */
/* Which birds are likely here this week. The location model runs once per place and week, then leaves
   memory before the bird model loads. Without a location every US and Canada bird counts the same. */
async function locate(me) {
  let p = null;
  try {
    p = await new Promise((ok, no) => {
      setTimeout(no, 25000);                         // also when the question is left unanswered
      navigator.geolocation.getCurrentPosition(g => ok([+g.coords.latitude.toFixed(1), +g.coords.longitude.toFixed(1)]), no, { timeout: 20000, maximumAge: 36e5 });
    });
    write(PLACE, p);
  } catch { p = read(PLACE, null); }
  if (!p || run !== me) return;
  const d = new Date(), key = [...p, d.getMonth(), Math.min(3, Math.floor((d.getDate() - 1) / 7))].join(), had = read(SCORES, null);
  if (had?.key === key && ear.local.length) { detector.geo = { scores: Float32Array.from(had.s, x => x ?? NaN), neutral: had.neutral }; return; }
  await detector.setLocation(p[0], p[1]);
  detector.dropGeo();
  write(SCORES, { key, neutral: detector.geo.neutral, s: Array.from(detector.geo.scores, x => (Number.isNaN(x) ? null : +x.toFixed(4))) });
  ear.local = detector.species().filter(s => detector.isBird(s.index) && s.geoscore >= LOCAL).sort((a, b) => b.geoscore - a.geoscore)
    .map(s => ({ sci: s.scientificName, name: s.commonNameI18n, rar: Birds.rarity(s.geoscore), geo: +s.geoscore.toFixed(2), by: credit(s.photoCredit) }));
  write(LOCALS, ear.local);
}

/* ---------------- listening ---------------- */
detector.birdsOnly = true;
detector.onStatus = s => {
  if (run && s.state === "loading") show("load", { text: "Getting bird songs", part: s.total ? s.loaded / s.total : 0, detail: `${Math.round(s.loaded / 1e6)} of ${Math.round(s.total / 1e6)} MB, only once` });
};
/* Ask the glasses to keep the display on while listening. They may refuse: Meta documents no way to do it. */
async function stayAwake(me) {
  if (!navigator.wakeLock) { ear.facts.awake = "Not offered"; return; }
  try {
    const lock = await navigator.wakeLock.request("screen");
    if (run !== me) return lock.release();
    me.lock = lock; ear.facts.awake = "Yes";
    lock.addEventListener("release", () => { if (run === me) ear.facts.awake = "Taken back"; });
  } catch { ear.facts.awake = "Refused"; }
}

export async function start() {
  if (run) return;
  const me = run = {};
  Object.assign(ear, { trouble: null, heard: new Map(), marks: [], guess: null, scope: null }); recent = []; birds = null;
  show("ask");
  try {
    const ctx = me.ctx = new AudioContext();
    ctx.resume();
    const stream = me.stream = await (ear.source ? ear.source() : navigator.mediaDevices.getUserMedia({ audio: micSettings(tune.processing) }));
    if (run !== me) return close(me);
    const track = stream.getAudioTracks()[0], set = track.getSettings?.() || {};
    track.onended = () => run === me && stop(["Microphone stopped", "Pinch to listen again."]);
    Object.assign(ear.facts, { rate: ctx.sampleRate, filter: set.noiseSuppression ?? null, top: 0, ms: 0, checks: 0 });
    stayAwake(me);
    await ctx.audioWorklet.addModule(new URL("./birdnet/audio-processor.js", import.meta.url));
    if (run !== me) return close(me);
    const src = ctx.createMediaStreamSource(stream), node = new AudioWorkletNode(ctx, "audio-processor");
    equalize(ctx, src, tune.gains).connect(node); node.connect(ctx.destination);   // silent, but keeps the worklet running
    // The picture moves as soon as the microphone is open, while the models still load
    me.scope = ear.scope = new Scope(512, 200, ctx.sampleRate);
    let sound = 0;                                   // seconds of sound so far
    node.port.onmessage = e => {
      if (run !== me || performance.now() < deafUntil) return;
      me.scope.push(e.data);
      sound += e.data.length / ctx.sampleRate;
      const { hz, over } = me.scope.strongest(sound - .1, sound);
      if (sound > 2 && over > 9) ear.facts.top = Math.max(ear.facts.top, hz);
      detector.push(e.data);
    };
    show("load", { text: "Finding your local birds", part: 0, detail: "" });
    await locate(me).catch(e => console.error("location:", e));
    if (run !== me) return;
    show("load", { text: "Getting bird songs", part: 0, detail: "" });
    await detector.load();
    if (run !== me) return;
    me.offset = sound;                               // the detector counts from here, the picture from the start
    detector.rate = 0.5;                             // a check every 2 seconds; it slows itself down if the glasses can't keep up
    detector.start(ctx.sampleRate);
    show("on");
  } catch (e) {
    if (run !== me) return close(me);
    console.error(e);
    stop(WHY[e?.name] || ["Couldn't start listening", (navigator.onLine ? String(e?.message || e).slice(0, 120) : "No signal. The first start needs internet.") + " Pinch to try again."]);
  }
}
function close(me) { me.lock?.release().catch(() => {}); me.stream?.getTracks().forEach(t => t.stop()); me.ctx?.close().catch(() => {}); }
export function stop(why) {
  if (!run) return;
  const me = run; run = null;
  close(me); detector.stop(); forget(TRYING);
  ear.trouble = why || null; ear.guess = null;
  show("off");
}
// Meta's rule: the microphone is only on while the page is showing
document.addEventListener("visibilitychange", () => { if (document.hidden) stop(["Paused", "Listening stops when the display turns off. Pinch to go on."]); });
addEventListener("pagehide", () => { stop(); forget(TRYING); });
