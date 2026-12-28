/* Small things both apps draw with. Expects birds.js (window.Birds) and a 600x600 #hud. */
import { ear } from "./engine.js";
export const $ = id => document.getElementById(id);
export const esc = s => String(s ?? "").replace(/[&<>"']/g, c => "&#" + c.charCodeAt(0) + ";");
export const now = () => Math.floor(Date.now() / 1000);
export const read = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } };
export const write = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch { return false; } };
export const ago = t => { const s = Math.max(0, now() - t); return s < 8 ? "now" : s < 60 ? s - s % 10 + "s ago" : s < 3600 ? Math.floor(s / 60) + "m ago" : s < 86400 ? Math.floor(s / 3600) + "h ago" : Math.floor(s / 86400) + "d ago"; };
export const day = t => new Date(t * 1000).toLocaleDateString([], { month: "short", day: "numeric", year: "numeric" });
export const khz = hz => (hz / 1000).toFixed(1) + " kHz";
/* The drawing shows until the photo loads, and stays if there is none. */
export const pic = (sci, name, size, found = true) => Birds.svg(name, size, found) + `<img class="${found ? "" : "lost"}" src="${esc(Birds.photo(sci))}" alt="" onerror="this.remove()">`;
/* The picture of a call, with a line moving through it while its recording plays (3 seconds, as in clips.js). */
export const call = (src, on) => `<div class="call"><img src="${src}" alt="The call you heard">${on ? "<i></i>" : ""}</div>`;
export const say = (art, h, p) => `<div class="idle">${art}<h1>${esc(h)}</h1><p>${esc(p)}</p></div>`;
export const progress = () => `<div class="idle load"><h1>${esc(ear.load.text)}…</h1><div class="bar"><u style="width:${Math.round(ear.load.part * 100)}%"></u></div><p>${esc(ear.load.detail) || "&nbsp;"}</p></div>`;

/* Blank mode: the display stays empty until a bird sings, then shows it for a few seconds. A bird that keeps
   singing pops up once, and again after two quiet minutes. */
const POP_MS = 6000, AGAIN_S = 120;
let pop = null, popEnd = 0, sang = {}, since = 0;
export function goBlank() { pop = null; sang = {}; since = Date.now(); }
export function popUp(w) { const t = now(); if (t - (sang[w.sci] || 0) > AGAIN_S) { pop = { ...w }; popEnd = 0; } sang[w.sci] = t; }
export function blank(sub) {
  if (pop && !popEnd) popEnd = Date.now() + POP_MS;  // counts from when it shows: a celebration may be in front
  const w = Date.now() < popEnd && pop;
  if (w) return `<div class="pop"><div class="p">${pic(w.sci, w.name, 260)}</div><h1>${esc(w.name)}</h1><p>${esc(sub(w))}</p></div>`;
  return Date.now() - since < 4000 ? `<div class="idle"><p>Blank until a bird sings. Pinch to come back.</p></div>` : "";
}

/* The live picture on a canvas with id "scope", about 20 times a second, with a bracket and name where birds were.
   `block`: draw the sound in squares of this many pixels. */
const small = document.createElement("canvas");
export function drawScope(color, axis, font = "600 18px Figtree", block = 0) {
  const c = $("scope"), s = ear.scope;
  if (!c || !s) return;
  const g = c.getContext("2d"), W = c.width, H = c.height, top = 26, left = axis ? 34 : 0;
  g.fillStyle = "#000"; g.fillRect(0, 0, W, H);
  if (block) {
    const w = small.width = Math.round((W - left) / block), h = small.height = Math.round((H - top) / block), p = small.getContext("2d");
    p.globalCompositeOperation = "lighter";          // twice, because thin calls lose light when made smaller
    for (let i = 0; i < 2; i++) s.draw(p, 0, 0, w, h, Math.ceil(s.view / w));
    g.imageSmoothingEnabled = false; g.drawImage(small, left, top, w * block, h * block); g.imageSmoothingEnabled = true;
  } else s.draw(g, left, top, W - left, H - top);
  g.font = font + ",sans-serif"; g.textBaseline = "alphabetic";
  if (axis) {
    g.fillStyle = "#8fb3b8"; g.strokeStyle = "rgba(143,179,184,.3)"; g.lineWidth = 1;
    for (const k of [2, 4, 6, 8]) { const y = Math.round(H - (k - 1) / 9 * (H - top)) + .5; g.fillText(k, 6, y + 6); g.beginPath(); g.moveTo(left - 6, y); g.lineTo(W, y); g.stroke(); }
  }
  let free = -9;
  for (const m of ear.marks) {
    const a = left + Math.max(0, s.place(m.from)) * (W - left), b = left + Math.min(1, s.place(m.to)) * (W - left);
    if (b - a < 8) continue;
    g.fillStyle = color; g.fillRect(a, top - 4, b - a, 3); g.fillRect(a, top - 4, 2, 10); g.fillRect(b - 2, top - 4, 2, 10);
    const w = g.measureText(m.name).width, x = Math.min(Math.max(a, left), W - w);
    if (x > free) { g.fillText(m.name, x, top - 9); free = x + w + 12; }
  }
}
/* What the microphone and the recognition are doing, as rows. */
export function facts() {
  const f = ear.facts, line = (a, b) => `<div>${a}<span>${b}</span></div>`;
  if (!f.rate) return "<p>Pinch on the main screen to listen first.</p>";
  return line("Microphone", ear.state === "off" ? "Off" : `On, ${Math.round(f.rate / 1000)} kHz`) + line("Its noise filter", f.filter == null ? "Unknown" : f.filter ? "On" : "Off") +
    line("Highest sound heard", f.top ? khz(f.top) : "None yet") + line("Each check takes", f.checks ? `${(f.ms / 1000).toFixed(1)} s, every ${f.every.toFixed(f.every % 1 ? 1 : 0)} s` : "Not started") +
    line("Display kept on", f.awake || "Not asked yet");
}
