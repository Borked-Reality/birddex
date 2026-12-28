/* Birddex's rules: XP, levels, daily quests, streaks and badges. No drawing here.
   The collection keeps the shape and storage key it has always had, so old catches stay. */
import { now, read, write } from "./engine/parts.js";
import { saveClip } from "./engine/clips.js";

const DEX = "birddex.v1", GAME = "birddex-game", AGAIN_S = 600;
export const XP = [50, 100, 200, 400], XP_AGAIN = 10;                  // by rarity: common, uncommon, rare, very rare
const TITLES = ["Hatchling", "Fledgling", "Nestling Scout", "Branch Hopper", "Feather Finder", "Song Seeker", "Wing Watcher", "Flock Friend", "Sky Ranger", "Dawn Chorister", "Canopy Keeper", "Hawk Eye", "Owl Whisperer", "Migration Master", "Birddex Legend"];

/* { sci: { name, rar, n, num, first, last, by, pic, best, clip } } */
export const dex = read(DEX, {});
const fresh = { xp: 0, streak: 0, lastDay: "", day: "", quests: [], birds: [], badges: {}, most: 0 };
export const game = { ...fresh, ...read(GAME, null) };
// Birds caught before there was a game still count
if (!read(GAME, null)) game.xp = Object.values(dex).reduce((a, b) => a + (XP[b.rar] ?? 50) + ((b.n || 1) - 1) * XP_AGAIN, 0);

const dayKey = (d = new Date()) => `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`;
const save = () => {
  // Full: the oldest call pictures go first, until it fits
  const pics = Object.values(dex).filter(b => b.pic).sort((a, b) => a.last - b.last);
  while (!(write(DEX, dex) && write(GAME, game))) {
    if (!pics.length) return false;
    for (const b of pics.splice(0, 20)) delete b.pic;
  }
  return true;
};

/* Level 2 takes 100 XP, and each level after that 50 more than the one before. */
export function level(xp = game.xp) {
  let n = 1, need = 100, left = xp;
  while (left >= need) { left -= need; n++; need += 50; }
  return { n, left, need, title: TITLES[Math.min(TITLES.length - 1, Math.floor((n - 1) / 2))] };
}

/* ---------------- daily quests: three a day, the same all day ---------------- */
const KINDS = {
  hear: q => `Hear ${q.goal} different birds`,
  again: q => `Hear ${/^[aeiou]/i.test(q.name) && !/^eu/i.test(q.name) ? "an" : "a"} ${q.name}`,
  fresh: () => "Catch a new bird",
  uncommon: () => "Hear an uncommon or rarer bird",
  listen: q => `Listen for ${q.goal} minutes`,
};
export const questText = q => KINDS[q.kind](q);
/* `local`: this week's likely birds here. New quests come with a new day. */
export function newDay(local) {
  const key = dayKey();
  if (game.day === key) {
    // The first start of the day may not have known the local birds yet
    const q = game.quests.find(q => q.kind === "again" && !q.name);
    if (q && pickBird(q, local)) save();
    return;
  }
  // From noon, so days of 23 or 25 hours count as days
  const d = new Date(); d.setHours(12, 0, 0, 0); d.setDate(d.getDate() - 1);
  const yesterday = dayKey(d);
  if (game.lastDay !== yesterday && game.lastDay !== key) game.streak = 0;
  const seed = [...key].reduce((a, c) => a * 31 + c.charCodeAt(0) >>> 0, 7);
  game.day = key; game.birds = [];
  game.quests = [{ kind: "hear", goal: 2 + seed % 3, xp: 60 }, { kind: "again", goal: 1, xp: 40 }, [{ kind: "fresh", goal: 1, xp: 50 }, local.length ? { kind: "uncommon", goal: 1, xp: 80 } : { kind: "fresh", goal: 1, xp: 50 }, { kind: "listen", goal: 5, xp: 40 }][seed % 3]].map(q => ({ ...q, got: 0 }));
  pickBird(game.quests[1], local);
  save();
}
function pickBird(q, local) {
  // Without a location: a bird caught before
  const easy = local.length ? local.slice(0, 12) : Object.entries(dex).slice(0, 12).map(([sci, b]) => ({ sci, name: b.name }));
  if (!easy.length) return false;
  const { sci, name } = easy[new Date().getDate() % easy.length];
  Object.assign(q, { sci, name, got: game.birds.includes(sci) ? 1 : 0 });
  return true;
}

/* ---------------- badges ---------------- */
const caught = re => Object.values(dex).some(b => re.test(b.name)), count = () => Object.keys(dex).length;
export const BADGES = [
  ["first", "First feather", "Catch a bird", () => count() >= 1], ["five", "Handful", "Catch 5 species", () => count() >= 5], ["ten", "Flock", "Catch 10 species", () => count() >= 10],
  ["quarter", "Aviary", "Catch 25 species", () => count() >= 25], ["fifty", "Big year", "Catch 50 species", () => count() >= 50], ["hundred", "Century", "Catch 100 species", () => count() >= 100],
  ["rare", "Rare find", "Catch a rare bird", () => Object.values(dex).some(b => b.rar >= 2)], ["owl", "Night watch", "Catch an owl", () => caught(/\bowl\b/i)], ["raptor", "Talons", "Catch a hawk, eagle or falcon", () => caught(/\bhawk\b(?!-owl)|goshawk|buzzard|eagle|falcon|kestrel|osprey|merlin/i)],
  ["wood", "Knock knock", "Catch a woodpecker", () => caught(/woodpecker|flicker|sapsucker/i)], ["dawn", "Early bird", "Hear one before 7 AM", () => game.dawn], ["chorus", "Chorus", "Hear 5 birds in one day", () => game.birds.length >= 5],
  ["week", "Regular", "7 days in a row", () => game.streak >= 7], ["level", "High flyer", "Reach level 10", () => level().n >= 10],
].map(([id, name, how, test]) => ({ id, name, how, test }));

/* ---------------- things that happen ---------------- */
/* Each returns what to celebrate, in order: { kind: "catch" | "quest" | "badge" | "level", ... } */
let toldFull = false;
function settle(events, before) {
  for (const q of game.quests) if (!q.done && q.got >= q.goal) { q.done = true; game.xp += q.xp; events.push({ kind: "quest", text: questText(q), xp: q.xp }); }
  for (const b of BADGES) if (!game.badges[b.id] && b.test()) { game.badges[b.id] = now(); game.xp += 25; events.push({ kind: "badge", text: b.name, how: b.how, xp: 25 }); }
  if (level().n > before) events.push({ kind: "level", ...level() });
  if (!save() && !toldFull) { toldFull = true; events.push({ kind: "full" }); }
  return events;
}
/* A recording that couldn't be kept, or is gone. */
export function noClip(sci) { delete dex[sci]?.clip; save(); }
/* A bird was named. `first`: for the first time since listening started. */
export function hear(w, first) {
  const t = now(), before = level().n, events = [], old = dex[w.sci], isNew = !old;
  let changed = first;
  const b = old || (dex[w.sci] = { name: w.name, n: 0, num: Object.keys(dex).length + 1, first: t, last: 0, best: 0 });
  if (w.rar >= 0) b.rar = w.rar; else b.rar ??= -1;
  b.by = w.by || b.by;
  const again = !isNew && t - b.last > AGAIN_S;
  b.last = t;
  // Birds from before there were recordings get one the next time they sing
  if (w.clip && (w.best > (b.best || 0) || !b.clip)) {
    Object.assign(b, { best: Math.max(b.best || 0, w.best), pic: w.pic, clip: 1 }); changed = true;
    saveClip(w.sci, w.clip).then(ok => { if (!ok) noClip(w.sci); });
  }
  if (isNew) { b.n = 1; const xp = XP[b.rar] ?? 50; game.xp += xp; events.push({ kind: "catch", sci: w.sci, xp }); quest("fresh"); }
  else if (again) { b.n++; game.xp += XP_AGAIN; events.push({ kind: "again", text: w.name, xp: XP_AGAIN }); }
  if (!game.birds.includes(w.sci)) {
    changed = true; game.birds.push(w.sci); quest("hear");
    if (b.rar >= 1) quest("uncommon");
    for (const q of game.quests) if (q.sci === w.sci) q.got = 1;
  }
  if (new Date().getHours() < 7) game.dawn = true;
  if (game.lastDay !== dayKey()) { changed = true; game.lastDay = dayKey(); game.streak++; game.most = Math.max(game.most, game.streak); }
  return changed || events.length ? settle(events, before) : [];
}
export function listened(minutes) { const before = level().n; quest("listen", minutes); return settle([], before); }
function quest(kind, by = 1) { for (const q of game.quests) if (q.kind === kind && !q.done) q.got = Math.min(q.goal, q.got + by); }
