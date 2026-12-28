/* The recordings: the three seconds of each bird's best match, kept in the browser's storage on the glasses
   (IndexedDB, because localStorage is too small for sound) and played back from the bird's page. */
import { hold } from "./engine.js";

let opened = null;
const store = mode => (opened ||= new Promise((ok, no) => {
  const r = indexedDB.open("bird-clips", 1);
  r.onupgradeneeded = () => r.result.createObjectStore("clips");
  r.onsuccess = () => ok(r.result);
  r.onerror = () => { opened = null; no(r.error); };
})).then(db => db.transaction("clips", mode).objectStore("clips"));
const done = r => new Promise((ok, no) => { r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); r.transaction.onabort = () => no(r.transaction.error); });

/* `clip`: { rate, pcm }, 16 bits a sample. Answers whether it was kept. */
export async function saveClip(sci, clip) {
  try { await done((await store("readwrite")).put(clip, sci)); return true; } catch (e) { console.info("recording not kept:", e); return false; }
}

/* ---------------- playing ---------------- */
let now = null;                                      // what is playing: { sci, ctx }
export const playing = sci => now?.sci === sci;
/* Call from a pinch. `changed` runs when playing ends. Answers false if there is no recording. */
export async function play(sci, changed) {
  stopClip();
  const me = now = { sci, changed, ctx: new AudioContext() };   // made at once, while the pinch still counts
  me.ctx.resume();
  try {
    const clip = await done((await store("readonly")).get(sci));
    if (now !== me) return true;
    if (!clip) { stopClip(); return false; }
    const buf = me.ctx.createBuffer(1, clip.pcm.length, clip.rate), out = buf.getChannelData(0), src = me.ctx.createBufferSource();
    // Take out rumble below about 200 Hz, then bring faint calls up to a good volume with soft ends
    const k = Math.exp(-2 * Math.PI * 200 / clip.rate), soft = clip.rate * .03;
    let low = clip.pcm[0], peak = 1;
    for (let i = 0; i < out.length; i++) { low = k * low + (1 - k) * clip.pcm[i]; out[i] = clip.pcm[i] - low; peak = Math.max(peak, Math.abs(out[i])); }
    for (let i = 0; i < out.length; i++) out[i] *= .8 / peak * Math.min(1, i / soft, (out.length - i) / soft);
    src.buffer = buf; src.connect(me.ctx.destination);
    src.onended = () => now === me && stopClip();
    hold(buf.duration + 1);                          // the microphone would hear it and name the bird again
    src.start();
    return true;
  } catch (e) {
    console.error("playing:", e);
    if (now === me) stopClip();
    return false;
  }
}
export function stopClip() {
  if (!now) return;
  const me = now; now = null;
  me.ctx.close().catch(() => {});
  hold(.5);                                          // the end of it may still be on its way through the speakers
  me.changed?.();
}
document.addEventListener("visibilitychange", () => { if (document.hidden) stopClip(); });
