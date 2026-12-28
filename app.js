/* Birddex: catch the birds you hear, on Meta Ray-Ban Display glasses.
   Screens, left to right: check - badges - quests - live - dex; pinch in the dex opens a bird. Down from live: blank. */
import { ear, start, stop } from "./engine/engine.js";
import { $, esc, now, ago, call, day, pic, say, progress, drawScope, facts, blank, goBlank, popUp } from "./engine/parts.js";
import { play, playing, stopClip } from "./engine/clips.js";
import { tuneBusy, tuneView, tuneHint, tunePaint, tunePinch, tuneStop } from "./engine/tune.js";
import { catchHtml, catchMs, startPomp, endPomp } from "./pomp.js";
import { dex, game, level, newDay, questText, BADGES, hear, listened, noClip } from "./game.js";

const ORDER = ["check", "badges", "quests", "live", "dex"], SHOW_MS = { quest: 4000, badge: 4500, level: 5000, full: 5000 };
let screen = "live", at = 0, note = "", noteEnd = 0, parties = [], party = null, partyEnd = 0, minute = 0;
const tier = r => (r >= 0 ? "r" + Math.min(3, r) : "");
const size = name => (name.length > 26 ? "longer" : name.length > 19 ? "long" : "");
const RARE = r => Birds.RARITY[r] || "";

/* ---------------- game ---------------- */
function celebrate(events) {
  for (const e of events) if (e.kind === "again") { note = `${e.text} +${e.xp} XP`; noteEnd = Date.now() + 5000; } else parties.push(e);
}
ear.onbird = (w, first) => {
  newDay(ear.local);
  const e = hear(w, first);
  if (e.length) navigator.vibrate?.(60);
  celebrate(e);
  if (!e.some(x => x.kind === "catch")) popUp(w);   // a new bird gets the whole show instead
};
ear.onchange = () => draw();
setInterval(() => { if (ear.state === "on" && ++minute % 60 === 0) celebrate(listened(1)); }, 1000);
/* Caught birds in the order they were caught, then the local ones still out there. */
let wall = [], wallKey = "";
function all() {
  const key = Object.keys(dex).length + "/" + ear.local.length + ear.local[0]?.sci;
  if (key !== wallKey) { const picked = wall[at]?.sci; wallKey = key; wall = [...Object.entries(dex).sort((a, b) => a[1].num - b[1].num).map(([sci, b]) => ({ sci, ...b, got: true })), ...ear.local.filter(b => !dex[b.sci])]; const i = wall.findIndex(b => b.sci === picked); if (i >= 0) at = i; }   // the picked bird stays picked
  return wall;
}
const tally = () => (ear.local.length ? `${ear.local.filter(b => dex[b.sci]).length} of ${ear.local.length} local birds` : `${Object.keys(dex).length} caught`);

/* ---------------- screens ---------------- */
const scope = `<canvas id="scope" width="512" height="132"></canvas>`;
const bits = Array.from({ length: 22 }, (_, i) => { const a = i / 22 * 6.28, d = 170 + (i * 53) % 90; return `<i style="--x:${Math.round(Math.cos(a) * d)}px;--y:${Math.round(Math.sin(a) * d)}px;--c:${["#ffcb05", "#ff4b4b", "#4db2ff", "#ffffff"][i % 4]}"></i>`; }).join("");
const PARTY = {
  catch: e => catchHtml(e, dex[e.sci], size(dex[e.sci].name), RARE(dex[e.sci].rar)),
  quest: e => `<div class="party">${bits}<div class="flag">Quest done</div><h1>${esc(e.text)}</h1><div class="gain">+${e.xp} XP</div></div>`,
  badge: e => `<div class="party">${bits}<div class="medal">★</div><h1>${esc(e.text)}</h1><p>${esc(e.how)}</p><div class="gain">+${e.xp} XP</div></div>`,
  level: e => `<div class="party">${bits}<div class="medal">${e.n}</div><h1>Level up!</h1><p>You're now: ${esc(e.title)}</p></div>`,
  full: () => say(Birds.svg("Owl", 150), "Storage is full", "New catches may not be saved."),
};
function live() {
  if (ear.state === "ask") return say(Birds.svg("Owl", 150), "Allow the microphone", "Birddex listens for birds. The sound stays on your glasses.");
  if (ear.state === "load") return scope + progress();
  if (ear.state === "off") return ear.trouble ? say(Birds.svg("Owl", 150), ...ear.trouble) : say(Birds.svg("Robin", 170), Object.keys(dex).length ? "Ready to catch?" : "Catch your first bird", "Pinch to listen for birds.");
  const birds = [...ear.heard.values()].reverse(), g = ear.guess;
  return `${scope}<div class="birds">${birds.slice(0, 3).map(w => `<div class="card ${tier(w.rar)}"><div class="p">${pic(w.sci, w.name, 80)}</div><div><b class="clip1">${esc(w.name)}</b><small>${esc(RARE(w.rar) || "Caught")}</small></div><span>${ago(w.last).replace(" ago", "")}</span></div>`).join("") ||
    `<div class="idle wait"><h1>Listening…</h1><p>${g ? `Could be a ${esc(g.name)}` : tally()}</p></div>`}</div>`;
}
const quests = () => `<div class="head"><h1>Today</h1><span>${game.streak ? `${game.streak} day streak` : "Hear a bird to start a streak"}</span></div>${game.quests.map(q => `<div class="quest ${q.done ? "done" : ""}"><div><span class="clip2">${esc(q.kind === "again" && !q.name ? "Catch a bird first" : questText(q))}</span><em>${q.done ? "Done" : `+${q.xp} XP`}</em></div><div class="bar"><u style="width:${q.got / q.goal * 100}%"></u></div></div>`).join("")}<p class="maybe">${esc(level().title)}, ${tally()}</p>`;
const badges = () => `<div class="head"><h1>Badges</h1><span>${Object.keys(game.badges).length} of ${BADGES.length}</span></div><div class="badges">${BADGES.map(b => `<div class="${game.badges[b.id] ? "got" : ""}"><b class="clip1">${esc(b.name)}</b><span class="clip2">${esc(b.how)}</span></div>`).join("")}</div>`;
const PER = 6;
function grid() {
  const list = all(), p = Math.floor(at / PER) * PER;
  if (!list.length) return say(Birds.svg("Owl", 150), "No birds yet", "Start listening to load the birds near you.");
  return `<div class="head"><h1>Birddex</h1><span>${tally()}</span></div><div class="grid">${list.slice(p, p + PER).map((b, i) => `<div class="cell ${b.got ? tier(b.rar) : "not"} ${p + i === at ? "pick" : ""}"><div class="p">${pic(b.sci, b.name, 100, !!b.got)}</div><span class="clip2">${esc(b.name)}</span></div>`).join("")}</div>`;
}
function bird() {
  const b = { ...all()[at], ...dex[all()[at].sci] }, line = (a, x) => `<div>${a}<span>${esc(x)}</span></div>`, rar = RARE(b.rar) || "Unknown";
  return `<div class="${tier(b.rar)}"><div class="big"><div class="p">${pic(b.sci, b.name, 160, !!b.got)}</div>${b.pic ? call(b.pic, playing(b.sci)) : `<div class="none">${b.got ? "No sound picture" : "Not caught yet"}</div>`}</div>
    <h1 class="clip1 ${size(b.name)}" style="margin-top:12px">${esc(b.name)}</h1><div class="facts">${line("Rarity", rar)}${b.got ? line("Number", b.num) + line("Times heard", b.n || 1) + line("Caught", day(b.first)) : line("Worth", `${[50, 100, 200, 400][b.rar] || 50} XP`)}</div>${b.by ? `<p class="credit clip1">Photo: ${esc(b.by)}</p>` : ""}</div>`;
}
const check = () => `<div class="head"><h1>Sound check</h1></div>${ear.scope && ear.state !== "off" ? scope : ""}<div class="facts">${facts()}</div>`;

const quiet = () => blank(w => { const r = RARE(w.rar), n = dex[w.sci]?.n || 1; return `${r ? r + ", " : ""}heard ${n} time${n > 1 ? "s" : ""}`; });

const HINTS = {
  live: () => ["◀ Quests", ear.state === "off" ? "Pinch: listen" : "Pinch: stop", ear.state === "on" ? "▼ Blank" : "", "Birddex ▶"], quests: () => ["◀ Badges", "", "Live ▶"], badges: () => ["◀ Sound check", "", "Quests ▶"], check: () => ["", "Pinch: mic test", "Badges ▶"], mic: () => [tuneBusy() ? "" : "◀ Back", tuneHint()], blank: () => [],
  dex: () => [all().length ? "Pinch: open" : "", all().length ? `${at + 1} of ${all().length}` : ""], bird: () => ["▲ Back", hasClip() ? (playing(all()[at].sci) ? "Pinch: stop" : "Pinch: play") : "", "◀ ▶ Next"],
};
const hasClip = () => !!dex[all()[at]?.sci]?.clip;
let drawn = "", shown = null;
function draw() {
  if (Date.now() > noteEnd) note = "";
  if (party && Date.now() > partyEnd) party = null;
  if (!party && parties.length && !leaving) { party = parties.shift(); partyEnd = Date.now() + (party.kind === "catch" ? catchMs(dex[party.sci].rar) : SHOW_MS[party.kind]); }
  at = Math.max(0, Math.min(at, all().length - 1));
  if (party && !covered) { covered = true; history.pushState({ screen, at }, ""); }
  if (!party && covered && !leaving) back();
  if (screen === "blank" && ear.state === "off" && !party && !leaving) go("live");   // listening stopped: say why
  $("hud").classList.toggle("blank", screen === "blank" && !party);
  const l = level(), views = { live, quests, badges, check, dex: grid, bird, blank: quiet, mic: tuneView };
  $("clock").textContent = new Date().toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
  $("hud").classList.toggle("hears", ear.state !== "off");
  $("state").textContent = note || (ear.state === "off" || ear.state === "ask" ? (game.streak ? `${game.streak} day streak` : "") : "● Mic on");
  $("level").innerHTML = `<b>Lv ${l.n}</b><div class="xp"><u style="transform:scaleX(${l.left / l.need})"></u></div>${l.left} / ${l.need} XP`;
  $("level").hidden = false;
  const html = party ? PARTY[party.kind](party) : views[screen]();
  if (html !== drawn) { $("view").innerHTML = html; drawn = html; drawScope("#ffcb05"); }
  if (party !== shown) { shown = party; if (party?.kind === "catch") startPomp(party, dex[party.sci]); else endPomp(); }
  $("hints").innerHTML = (party ? ["", "", "Pinch: next"] : HINTS[screen]()).map(h => `<span>${h}</span>`).join("");
}

function listen(sci) {
  if (playing(sci)) return stopClip();
  play(sci, draw).then(ok => { if (!ok) { noClip(sci); note = "No recording"; noteEnd = Date.now() + 5000; draw(); } });
}

/* ---------------- moving between screens ----------------
   On the glasses a middle pinch is Back: it steps the browser's history and never arrives as a key. So the live
   screen is the first history entry, the screens beside it share the second, and a bird is the third. With no
   entry left, Back leaves the app. */
const depth = s => (s === "live" ? 0 : s === "bird" || s === "mic" ? 2 : 1);
let leaving = false, covered = false;                // on the way back; a celebration has its own entry, so Back only closes it
function back(n = -1) { leaving = true; history.go(n); }
function go(to) {
  const d = depth(to) - depth(screen);
  if (d < 0) return back(d);                   // the screen changes when popstate arrives
  screen = to;
  history[d ? "pushState" : "replaceState"]({ screen, at }, "");
}
addEventListener("popstate", e => { leaving = false; stopClip(); tuneStop(); if (covered) { covered = false; party = null; } screen = e.state?.screen || "live"; draw(); });
history.replaceState(null, "");

/* ---------------- wristband: swipes are arrow keys, index pinch is Enter. Escape is only for a desktop keyboard. ---------------- */
function key(k) {
  if (leaving) return true;
  if (party) {                                       // a pinch moves on; nothing else gets lost behind it
    if (k !== "Enter" && k !== "Escape") return false;
    party = null;
  } else if (screen === "blank") {                   // anything brings the display back
    go("live");
  } else if (screen === "mic") {
    if (k === "Enter") tunePinch(draw);
    else if ((k === "ArrowLeft" && !tuneBusy()) || k === "Escape") go("check");
  } else if (screen === "bird") {
    if (k === "Escape" || k === "ArrowUp") go("dex");
    else if (k === "ArrowRight") at++, stopClip();
    else if (k === "ArrowLeft") at--, stopClip();
    else if (k === "Enter" && hasClip()) listen(all()[at].sci);
    else return false;
  } else if (screen === "dex") {
    if (k === "Escape" || (k === "ArrowLeft" && at === 0) || (k === "ArrowUp" && at < 3)) go("live");
    else if (k === "ArrowLeft") at--;
    else if (k === "ArrowRight") at++;
    else if (k === "ArrowUp") at -= 3;
    else if (k === "ArrowDown") at += 3;
    else if (k === "Enter" && all().length) go("bird");
    else return false;
  } else {
    const i = ORDER.indexOf(screen);
    if (k === "ArrowLeft" && i > 0) go(ORDER[i - 1]);
    else if (k === "ArrowRight") go(ORDER[i + 1]);
    else if (k === "ArrowDown" && screen === "live" && ear.state === "on") goBlank(), go("blank");
    else if (k === "Enter" && screen === "live") ear.state === "off" ? start() : stop();
    else if (k === "Enter" && screen === "check") go("mic");
    else if (k === "Escape" && screen !== "live") go("live");
    else return false;                               // Back on the live screen exits the app
  }
  draw();
  return true;
}
addEventListener("keydown", e => { if (key(e.key)) e.preventDefault(); });
setInterval(() => { if (!document.hidden) { newDay(ear.local); draw(); } }, 1000);
setInterval(() => { if (!document.hidden) tunePaint(); }, 50);
setInterval(() => { if (!document.hidden && ear.state !== "off" && !party) drawScope("#ffcb05"); }, 50);
newDay(ear.local); draw();
