/* Buttons for trying an app on a desktop or phone. They show only when the page isn't 600x600 like the
   display, so never on the glasses. Birds caught this way are kept on that device alone. */
import { ear, start, stop } from "./engine.js";
import { Scope } from "./scope.js";

const SOUND = "https://birdnet-team.github.io/BirdBox-Live/models/sample/BirdNET_soundscape_32kHz.flac";   // BirdNET's one-minute test recording
const CAST = [["Turdus migratorius", "American Robin"], ["Baeolophus bicolor", "Tufted Titmouse"], ["Megaceryle alcyon", "Belted Kingfisher"], ["Strix varia", "Barred Owl"], ["Passerina cyanea", "Indigo Bunting"], ["Dryocopus pileatus", "Pileated Woodpecker"], ["Setophaga ruticilla", "American Redstart"], ["Bubo scandiacus", "Snowy Owl"]];
const press = key => dispatchEvent(new KeyboardEvent("keydown", { key }));
const room = () => Math.abs(innerWidth - 600) > 80 || Math.abs(innerHeight - 600) > 80;   // the glasses are 600x600
let panel = null, turn = 0, sure = 0;
const tell = t => { panel.querySelector("p").textContent = t; };

/* A made-up song, so a pretend bird has something to play and a picture. */
function song(n) {
  const rate = 32000, x = new Float32Array(rate * 3);
  for (let k = 0; k < 8; k++) {
    const from = Math.floor((.2 + k * .33) * rate), len = rate * .2, hz = 2600 + (n * 7 + k * 5) % 9 * 450;
    for (let i = 0, a = 0; i < len; i++) { a += 6.283 * (hz + 900 * Math.sin(i / len * (6 + n % 5))) / rate; x[from + i] = .5 * Math.sin(a) * Math.sin(3.1416 * i / len); }
  }
  const s = new Scope(512, 200, rate);
  for (let i = 0; i < x.length; i += 1024) s.push(x.slice(i, i + 1024));
  return { pic: s.snap(0, 3), hz: 4000, over: 30, clip: { rate, pcm: Int16Array.from(x, v => v * 32767) } };
}
/* Pretend a bird was heard. `rar`: 0 common to 3 very rare. */
function pretend(rar) {
  const [sci, name] = CAST[turn++ % CAST.length], conf = .7 + turn % 3 * .1;
  const w = { sci, name, rar, geo: null, by: "", conf, best: conf, last: Date.now() / 1000, ...song(turn) }, first = !ear.heard.has(sci);
  ear.heard.delete(sci); ear.heard.set(sci, w);
  ear.onbird(w, first); ear.onchange();
}
async function recording() {
  const ctx = new AudioContext(), to = ctx.createMediaStreamDestination(), src = ctx.createBufferSource();
  src.buffer = await ctx.decodeAudioData(await (await fetch(SOUND)).arrayBuffer());
  src.loop = true; src.connect(to); src.start();
  to.stream.getTracks()[0].addEventListener("ended", () => ctx.close());
  return to.stream;
}
function wipe() {
  if (Date.now() - sure > 3000) { sure = Date.now(); return tell("Tap again to erase the birds on this device."); }
  stop();
  for (const k of ["birdar-list", "birddex.v1", "birddex-game"]) localStorage.removeItem(k);
  indexedDB.deleteDatabase("bird-clips");
  location.reload();
}
const DO = {
  "◀": () => press("ArrowLeft"), "▲": () => press("ArrowUp"), "▼": () => press("ArrowDown"), "▶": () => press("ArrowRight"), Pinch: () => press("Enter"),
  "Middle pinch": () => (history.state ? history.back() : tell("On the glasses, this closes the app from here.")),
  "Use test recording": () => { stop(); ear.source = recording; start(); tell("Listening to a one-minute bird recording instead of the microphone."); },
  "Use microphone": () => { stop(); ear.source = null; start(); tell("Listening to this device's microphone."); },
  Common: () => pretend(0), Uncommon: () => pretend(1), Rare: () => pretend(2), "Very rare": () => pretend(3),
  "Erase birds": wipe,
};
const buttons = names => names.map(n => `<button>${n}</button>`).join("");
function show() {
  document.documentElement.classList.toggle("trying", room());
  if (panel || !room()) return;
  document.querySelector("meta[name=viewport]").content = "width=620";   // a phone zooms out to fit
  panel = document.createElement("aside");
  panel.innerHTML = `<style>
    .trying body{overflow:auto;display:flex;flex-wrap:wrap;justify-content:center;gap:16px}.trying #hud{margin:0;outline:2px solid #333}
    aside{display:none;width:600px;max-width:100%;padding:12px 24px 40px;color:#ccc;font:600 20px/1.3 Figtree,system-ui,sans-serif}.trying aside{display:block}
    aside h2{font-size:20px;margin:14px 0 6px;color:#fff}aside div{display:flex;flex-wrap:wrap;gap:10px}
    aside button{font:inherit;color:#fff;background:#222;border:2px solid #555;border-radius:12px;padding:14px 18px;min-width:64px;touch-action:manipulation}aside button:active{background:#555}
    </style><h2>Test buttons (hidden on the glasses)</h2><div>${buttons(["◀", "▲", "▼", "▶", "Pinch", "Middle pinch"])}</div>
    <h2>Sound</h2><div>${buttons(["Use test recording", "Use microphone"])}</div>
    <h2>Pretend a bird sings</h2><div>${buttons(["Common", "Uncommon", "Rare", "Very rare"])}</div>
    <h2>Start over</h2><div>${buttons(["Erase birds"])}</div><p>Arrow keys, Enter and Esc work too. Birds caught here stay on this device.</p>`;
  panel.addEventListener("click", e => { const b = e.target.closest("button"); if (b) { b.blur(); DO[b.textContent](); } });
  document.body.append(panel);
}
addEventListener("resize", show);
show();
