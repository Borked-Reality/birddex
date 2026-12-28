/* The big moment when a new bird is caught: a shadow shakes to a drum roll, bursts open with a fanfare, and the
   call you caught plays. Rarer birds get more of everything. It is all CSS animation (app.css, "A catch"), so the
   glasses don't have to redraw from here. Times in seconds; app.css uses the same ones through --open. */
import { hold } from "./engine/engine.js";
import { esc, pic } from "./engine/parts.js";
import { play, stopClip } from "./engine/clips.js";

const OPEN = 1.3, CALL = 3.1;                        // the shadow bursts open; the recording starts
const COLORS = ["#ffcb05", "#ff4b4b", "#4db2ff", "#ffffff"];
export const catchMs = rar => 8000 + Math.max(0, rar) * 700;

const burst = (n, delay, reach) => Array.from({ length: n }, (_, i) => {
  const a = i / n * 6.28 + delay, d = reach * (.55 + (i * 53 % 90) / 200);
  return `<i style="--x:${Math.round(Math.cos(a) * d)}px;--y:${Math.round(Math.sin(a) * d)}px;--c:${COLORS[i % 4]};--d:${delay}s"></i>`;
}).join("");
const rain = n => Array.from({ length: n }, (_, i) => `<i class="rain" style="left:${(i * 37) % 100}%;--c:${COLORS[i % 2 * 3]};--d:${(OPEN + .5 + (i * 29 % 40) / 20).toFixed(2)}s"></i>`).join("");

export function catchHtml(e, b, size, rarity) {
  const r = Math.max(0, b.rar);
  return `<div class="party catch ${b.rar >= 0 ? "r" + r : ""}" style="--open:${OPEN}s"><div class="rays"></div><div class="ring"></div>${r ? `<div class="ring two"></div>` : ""}
    ${burst(18 + r * 4, OPEN, 330)}${r ? burst(8 + r * 4, OPEN + .6, 260) : ""}${r > 1 ? rain(r * 8) : ""}
    <div class="flag">${["New bird!", "Nice catch!", "Rare bird!", "Super rare!"][r]}</div>
    <div class="egg"><div class="p">${pic(e.sci, b.name, 200)}</div><div class="who">${Birds.svg(b.name, 200, false)}<b>?</b></div></div>
    <h1 class="clip1 ${size}">${esc(b.name)}</h1>
    <p class="r">${b.rar >= 0 ? `<span class="stars">${[0, 1, 2, 3].map(i => `<b class="${i <= r ? "lit" : ""}" style="--d:${OPEN + .5 + i * .16}s">★</b>`).join("")}</span> ${esc(rarity)}` : `No. ${String(b.num).padStart(3, "0")}`}</p>
    <div class="gain" data-xp="${e.xp}">+${e.xp} XP</div></div>`;
}

/* ---------------- sound and counting ---------------- */
let me = null;
export function endPomp() {
  if (!me) return;
  const old = me; me = null;
  old.timers.forEach(clearTimeout);
  old.ctx?.close().catch(() => {});
  stopClip();
}
/* Call once the catch is on screen. */
export function startPomp(e, b) {
  endPomp();
  const mine = me = { timers: [], ctx: null }, later = (s, f) => mine.timers.push(setTimeout(f, s * 1000)), r = Math.max(0, b.rar);
  // The XP counts up
  if (!matchMedia("(prefers-reduced-motion:reduce)").matches) for (let i = 0; i <= 12; i++) later(OPEN + 1 + i * .05, () => { const g = document.querySelector(".catch .gain"); if (g) g.textContent = `+${Math.round(e.xp * i / 12)} XP`; });
  later(OPEN, () => navigator.vibrate?.([80, 40, 80, 40, 160]));
  try {
    const ctx = mine.ctx = new AudioContext();
    ctx.resume().then(() => { if (me === mine) { hold(CALL); fanfare(ctx, r); } }).catch(() => {});
  } catch { /* no sound */ }
  // Then the call you just caught
  if (b.clip) later(CALL, () => play(e.sci));
}
function fanfare(ctx, r) {
  const out = ctx.createDynamicsCompressor(), vol = ctx.createGain(), t0 = ctx.currentTime + .03;
  vol.gain.value = .5; vol.connect(out); out.connect(ctx.destination);
  const tone = (at, hz, len, loud, type = "triangle", to = hz) => {
    const o = ctx.createOscillator(), g = ctx.createGain(), t = t0 + at;
    o.type = type; o.frequency.setValueAtTime(hz, t); if (to !== hz) o.frequency.exponentialRampToValueAtTime(to, t + len);
    g.gain.setValueAtTime(.0001, t); g.gain.exponentialRampToValueAtTime(loud, t + .012); g.gain.exponentialRampToValueAtTime(.0001, t + len);
    o.connect(g); g.connect(vol); o.start(t); o.stop(t + len + .02);
  };
  const note = n => 523.25 * 2 ** (n / 12);          // half steps from C5
  // Drum roll, faster and louder until it opens
  for (let t = 0, gap = .17; t < OPEN - .06; t += gap, gap = Math.max(.05, gap * .87)) tone(t, 170, .09, .12 + t * .22, "triangle", 70);
  tone(OPEN, 130, .5, .7, "sine", 40);
  // Rising run, then a chord; rarer birds climb higher and end with sparkles
  const run = [0, 4, 7, 12, 16, 19, 24].slice(0, 4 + r);
  run.forEach((n, i) => { tone(OPEN + i * .085, note(n), .22, .3, "square"); tone(OPEN + i * .085, note(n - 12), .22, .25); });
  const end = OPEN + run.length * .085;
  for (const n of [0, 4, 7, 12]) tone(end, note(n), .9, .22, "sawtooth");
  for (let i = 0; i < r * 4; i++) tone(end + .25 + i * .06, note(24 + [0, 4, 7, 12][i % 4]), .16, .1, "sine");
}
