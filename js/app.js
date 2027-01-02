import { store, get, all, set, sync, start, tryKey, signIn, signOut } from "./store.js";
import { esc, iso, addDays, monday, weekDays, fromIso, uid, findUrl, safeUrl, amountText } from "./util.js";
import { deal, avoids } from "./planner.js";
import { shiftOn, shopDays, QUICK } from "./rota.js";
import { eventsOn, comingUp, suits } from "./days.js";
import { pickTrips, split } from "./trips.js";
import { build, isTicked, parts, AISLES } from "./shopping.js";
import { fetchTelly, searchShows, onDay } from "./telly.js";
import { settle, week as viewing, pickFor, themes, cooks, freeNight } from "./viewing.js";
import { signedIn, startSignIn, finishSignIn, access, forget } from "./trakt-auth.js";
import { VERSION } from "./config.js";

const $ = s => document.querySelector(s), view = $("#view"), sheet = $("#sheet");
const today = () => iso(new Date());
const ui = { week: 0, find: "", kind: "all", serves: {}, pane: {}, cooked: {}, extra: "" };
let undo = null, toastTimer = 0, lock = null, stale = false;

/* ---------- the data, as the screens want it ---------- */
const book = () => store.book || { recipes: [], links: {}, household: {} };
const people = () => book().household?.people || 2;
// A count saved before the household's usual number last changed gives way to the new one.
const servesOf = key => { const e = store.shared[key]; return e?.v?.serves && e.t >= (book().household?.peopleSince || 0) ? e.v.serves : people(); };
const avoidList = () => book().household?.avoid || [];
const recipes = () => book().recipes.filter(r => !get("hide/" + r.id));
const recipe = id => book().recipes.find(r => r.id === id);
const isDinner = r => get("dinner/" + r.id) ?? r.kind.includes("dinner");
const isFav = r => !!get("fav/" + r.id);
const dates = () => book().household?.dates || [], events = d => eventsOn(d, dates());
const rota = () => book().household?.rota, shift = d => shiftOn(rota(), d);
const bad = r => avoids(r, avoidList());
const weekStart = (n = ui.week) => addDays(monday(today()), n * 7);
// Planner and shopping roll: seven days from today, then the seven after.
const planDays = (n = ui.week) => weekDays(addDays(today(), n * 7));
const byMonday = (days, make) => { const got = new Map(); return new Map(days.map(d => { const m = monday(d); if (!got.has(m)) got.set(m, make(m)); return [d, got.get(m).get(d)]; })); };
const waiting = () => all("link/").filter(([id]) => !book().links?.[id]);
const planned_ = d => { const p = get("plan/" + d); return p?.r ? { at: d, date: d, recipe: recipe(p.r), serves: servesOf("plan/" + d) } : null; };
// Things added to the shopping without a day. They last a week, and move up with the days.
const recently = d => !!d && d >= addDays(today(), -6);
const wantsIn = days => all("wanted/").filter(([id, v]) => recipe(id) && recently(v.on) && days.includes(v.on > today() ? v.on : today()));
const mealsIn = start => { const days = weekDays(start); return [
  ...days.map(planned_), ...wantsIn(days).map(([id, v]) => ({ at: `${v.on}~${id}`, recipe: recipe(id), serves: servesOf("wanted/" + id) })),
].filter(m => m?.recipe); };

const dayName = d => fromIso(d).toLocaleDateString("en-GB", { weekday: "long" });
const shortDate = d => fromIso(d).toLocaleDateString("en-GB", { day: "numeric", month: "short" });

/* ---------- telly ---------- */
const TV = "tea.telly", TV_V = 7;   // TV_V goes up when what's fetched changes: phones then ask again, still showing what they had
let tv = (() => { try { return JSON.parse(localStorage.getItem(TV)) || {}; } catch { return {}; } })(), tvBusy = false;
const tvUser = () => book().household?.telly?.user, tvKey = () => get("tv/key") || "", tvIn = () => !!tvKey() && signedIn(tvKey()), tvId = () => `6/${tvKey()}`, tvMine = () => tvIn() && tv.id === tvId();
const tvAdded = () => all("tvadd/").map(([id, v]) => ({ id, title: v.title }));
const plain = t => String(t).toLowerCase().replace(/[^a-z0-9]/g, "");
const useList = (id, name) => get("tvlist/" + id) ?? (book().household?.telly?.lists || []).some(n => plain(n) === plain(name));
const tvOn = d => tvMine() ? onDay(tv.eps || [], d, id => !!get("tvhide/" + id)) : [];
async function telly(force) {
  if (!tvUser() || !tvIn() || tvBusy || navigator.onLine === false) return;
  const id = tvId(), mine = tv.id === id, added = tvAdded(), fresh = mine && !tv.fault && (tv.v !== TV_V || added.some(a => !tv.shows?.some(s => s.id === a.id)) || tv.lists?.some(l => useList(l.id, l.name) !== (l.count != null))), age = Date.now() - (mine && tv.tried || 0);
  if (!force && mine && age < (fresh ? 3e4 : tv.fault || tv.missed?.length ? 10 * 6e4 : tv.day === today() ? 6 * 36e5 : 0)) return;
  tvBusy = true;
  try {
    const got = await fetchTelly({ key: tvKey(), token: stale => access(tvKey(), stale), added, useList }, today());
    if (got.missed.length && mine) got.picks.push(...(tv.picks || []).filter(p => !got.picks.some(q => q.key === p.key)));   // half an answer doesn't mean the rest has gone
    tv = { id, v: TV_V, day: today(), tried: Date.now(), ...got };
  }
  catch (e) { tv = { ...(mine ? tv : { id }), tried: Date.now(), fault: e.code || "trouble" }; }
  tvBusy = false;
  try { localStorage.setItem(TV, JSON.stringify(tv)); } catch {}
  draw(); if (tvId() !== id) telly(); else settleViewing();
}
const count = (n, w) => `${n} ${w}${n === 1 ? "" : "s"}`;
const tvState = () => !tvMine() || (tvBusy && !tv.shows) ? "Asking Trakt…" : tv.fault ? { blocked: "Trakt didn't answer. Check that the app on Trakt lists this address under JavaScript origins.", badkey: "Trakt doesn't accept that ID. Check that all of it was copied.", signin: "Trakt wants you to sign in again.", busy: "Trakt is busy. It'll try again in a bit." }[tv.fault] || "Trakt isn't answering properly. It'll try again in a bit."
  : `Signed in. ${count(tv.seen, "show")} watched. Suggestions come from ${count(tv.picks.filter(p => p.kind === "going").length, "show")} on the go${tv.picks.some(p => p.again) ? ` (${count(tv.picks.filter(p => p.again).length, "rewatch").replace("rewatchs", "rewatches")})` : ""}, ${tv.picks.filter(p => p.kind === "new").length} not started and ${count(tv.picks.filter(p => p.kind === "film").length, "film")}.${tv.missed?.length ? ` Couldn't read: ${tv.missed.join(", ")}.` : ""}`;
const pool = () => tvMine() ? (tv.picks || []).filter(p => !get("tvhide/" + p.id) || p.kind === "film") : [];
const night = d => { const k = shift(d)?.kind; return { late: k === "late", free: freeNight(d, k, events(d).some(e => e.bank)), themes: [...themes(d), ...(events(d).some(e => e.emoji === "💛") ? ["romance"] : [])] }; };
const watchWeek = start => viewing(weekDays(start).map(d => ({ d, night: night(d), saved: get("view/" + d) })), pool());

const slim = p => ({ key: p.key, kind: p.kind, id: p.id, title: p.title, ...(p.ep ? { ep: p.ep } : {}), ...(p.mins ? { mins: p.mins } : {}) });
// Write down the picks for both weeks, once both phones' news is in, so nothing shuffles by itself.
function settleViewing() {
  if (store.status !== "ok" || !tvMine() || tvBusy || !pool().length) return;
  const whole = !tv.fault && !(tv.missed || []).some(m => m !== "some new episodes"), put = {};
  for (const w of [0, 1, 2]) for (const [d, p] of settle(weekDays(weekStart(w)).map(d => ({ d, night: night(d), saved: get("view/" + d), t: store.shared["view/" + d]?.t || 0 })), pool(), today(), { wanted: book().household?.telly?.wanted, whole, gone: p => p.kind !== "film" && !!get("tvhide/" + p.id) })) put["view/" + d] = slim(p);
  if (Object.keys(put).length) set(put);
}

/* ---------- whose turn to cook ---------- */
const crew = () => book().household?.cooks;   // [the one without shifts, the one with]
const cookDays = start => cooks([...weekDays(addDays(start, -14)), ...weekDays(addDays(start, -7)), ...weekDays(start)].map(d => {
  const not = crew().findIndex(n => events(d).some(e => e.treat && e.name.startsWith(n + "'")));   // nobody cooks on their own birthday
  return { d, shift: shift(d)?.kind, out: !!get("plan/" + d)?.out, saved: get("cook/" + d) ?? undefined, not: not < 0 ? undefined : not };
}));

/* ---------- small pieces ---------- */
const ICON = {
  recipes: '<path d="M5 4h11a3 3 0 0 1 3 3v13H8a3 3 0 0 1-3-3z"/><path d="M5 17a3 3 0 0 1 3-3h11M9 8h6"/>',
  plan: '<rect x="4" y="5" width="16" height="15" rx="2"/><path d="M4 10h16M8 3v4M16 3v4"/>',
  shop: '<path d="M4 9h16l-1.6 9.2a2 2 0 0 1-2 1.8H7.600a2 2 0 0 1-2-1.800zM8 9l3-5M16 9l-3-5"/>',
  links: '<path d="M12 5v14M5 12h14"/>',
  cog: '<circle cx="12" cy="12" r="3"/><path d="M12 3v3M12 18v3M3 12h3M18 12h3M5.600 5.600l2.100 2.100M16.300 16.300l2.100 2.100M5.600 18.400l2.100-2.100M16.300 7.700l2.100-2.100"/>',
  back: '<path d="M15 5l-7 7 7 7"/>', heart: '<path d="M12 20s-7.500-4.600-7.500-10A4.300 4.300 0 0 1 12 7.300 4.300 4.300 0 0 1 19.500 10c0 5.400-7.500 10-7.500 10z"/>',
  lock: '<rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/>', open: '<rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V8a4 4 0 0 1 7.500-2"/>',
  bin: '<path d="M5 7h14M10 7V4h4v3M7 7l1 13h8l1-13"/>', tick: '<path d="M5 12.500l4.500 4.500L19 7.500"/>',
};
const icon = n => `<svg viewBox="0 0 24 24" aria-hidden="true">${ICON[n]}</svg>`;
const COLOURS = ["blue", "pink", "yellow", "mint", "orange", "lilac"];
const colour = r => COLOURS[[...r.id].reduce((s, c) => (s * 31 + c.charCodeAt(0)) >>> 0, 7) % COLOURS.length];
// SuperCook-style grades, 1 to 3: clocks for time, coins for cost, chef's hats for skill.
const ART = {
  clock: '<circle cx="8" cy="8" r="6.5"/><path d="M8 4.5V8l2.5 1.5"/>',
  coin: '<circle cx="8" cy="8" r="6.5"/><path d="M10.3 5.6C9.6 4.4 6.8 4.4 6.8 6.4V11H10.5M5.5 8.3h3.6"/>',
  hat: '<path d="M4.5 14V9.5C1.2 8.7 2 3.8 5.3 4.6C6 1.4 10 1.4 10.7 4.6C14 3.8 14.8 8.7 11.5 9.5V14Z"/>'
};
const grade = (art, n, label) => n ? `<span class="grade ${art}" role="img" aria-label="${label} ${n} of 3">${`<svg viewBox="0 0 16 16" aria-hidden="true">${ART[art]}</svg>`.repeat(n)}</span>` : "";
const grades = r => `<span class="grades">${grade("clock", r.minutes <= 30 ? 1 : r.minutes <= 90 ? 2 : 3, "Time")}${grade("coin", r.cost, "Cost")}${grade("hat", r.skill, "Difficulty")}</span>`;
const plate = (r, cls = "") => `<span class="plate ${colour(r)} ${cls}" aria-hidden="true"><i>${esc(r.emoji || "🍽️")}</i></span>`;
const warn = r => bad(r).map(a => `<span class="tag warn">${esc(a.label)}</span>`).join("");
const shiftLine = (d, r, past) => { const s = shift(d); return s ? `<small class="shift ${s.kind}">${esc(s.text)}${!past && s.kind === "late" && r?.minutes > QUICK ? " · long recipe for a late one" : ""}</small>` : ""; };
const length = m => m ? (m >= 60 ? `${Math.floor(m / 60)}h${m % 60 ? ` ${m % 60}m` : ""}` : `${m} min`) : "";
function nightRow(d, r, past, turn, w) {
  const cook = r && turn != null ? past ? `<span class="chip">🧑‍🍳 ${esc(crew()[turn])}</span>` : `<button class="chip" data-do="cook" data-d="${d}" aria-label="${esc(crew()[turn])} cooks on ${dayName(d)}. Swap">🧑‍🍳 ${esc(crew()[turn])}</button>` : "";
  const see = w && !past ? `<span class="see">🍿 <b>${esc(w.title)}</b> <small>${esc([w.kind === "going" ? w.ep + (w.again ? ", rewatch" : "") : w.kind === "film" ? "film" : "new show", w.kind === "film" ? length(w.mins) : ""].filter(Boolean).join(", "))}</small></span>${tvMine() ? `<button class="dice" data-do="reroll" data-d="${d}" aria-label="Suggest something else for ${dayName(d)}">🎲</button>` : ""}` : "";
  return cook || see ? `<div class="night">${cook}${see}</div>` : "";
}
// shopping trips for a week's dinners: from the weekend before, up to the last of them
const shopFrom = () => { const n = new Date(), late = n.getHours() >= (n.getDay() ? 20 : 14); return late ? addDays(today(), 1) : today(); };
function tripsOf(start) {
  if (!weekDays(start).some(shift)) return null;
  const good = shopDays(rota(), [addDays(start, -2), addDays(start, -1), ...weekDays(start)], shopFrom());
  return pickTrips(good, mealsIn(start).map(m => m.date).filter(d => d >= today()), d => shift(d)?.kind === "off");
}
// Saved before the days rolled: ticks and "Buy" were filed by the Monday of the week.
const oldKey = (kind, d, k) => get(`${kind}/${monday(d)}/${k}`);
const bought = (k, u) => {
  const now = get(`got/${u.at}/${k}`);
  if (now !== null || u.at.includes("~")) return !!now && isTicked(u, now);
  const old = oldKey("tick", u.at, k); if (!old) return false;
  const week = build(weekDays(monday(u.at)).map(planned_).filter(m => m?.recipe)).find(l => l.key === k);
  return !!week && isTicked(week, old);
};
const inCupboard = l => { const h = get("have/" + l.key); return h === 0 ? false : (recently(h?.on) && isTicked(l, h.sums)) || l.uses.every(u => bought(l.key, u)); };
const needed = meals => new Set(build(meals).map(l => l.key).filter(k => { const n = get("need/" + k); return n === null ? !!(oldKey("need", today(), k) || oldKey("need", addDays(today(), 7), k)) : recently(n); }));
const buckets = start => { const meals = mealsIn(start), trips = tripsOf(start), need = needed(meals); return trips ? split(meals, trips, today(), need) : split(meals.map(m => ({ ...m, date: undefined })), [], today(), need); };
// cupboard things for the dinners coming up, but not the ones they've said they're out of
const cupboardOf = start => { const meals = mealsIn(start), need = needed(meals);
  return build(meals).filter(l => l.staple && !need.has(l.key)).map(l => ({ ...l, uses: meals.flatMap(m => build([m]).filter(x => x.key === l.key).map(x => ({ at: m.at, sums: x.sums }))) })); };
const names = ds => ds.map(d => dayName(d).slice(0, 3)).join(", ");
const shopWhen = d => shift(d)?.kind === "off" ? (fromIso(d).getDay() ? "Good day to shop" : "Shop by mid-afternoon") : "Good night to shop";
// Ratings: one each, stored as rate/<recipe>/<name>. Tapping your own score again clears it.
const me = () => store.name || "Me";
const ratings = id => all(`rate/${id}/`);
const score = id => { const all_ = ratings(id); return all_.length ? all_.reduce((a, [, v]) => a + v, 0) / all_.length : 0; };
const stars = id => score(id) ? ` · ★ ${Math.round(score(id) * 10) / 10}` : "";
function rateBlock(id) {
  const mine = get(`rate/${id}/${me()}`) || 0, others = ratings(id).filter(([who]) => who !== me());
  return `<section class="block"><h2>Your rating</h2><div class="stars" role="group" aria-label="Your rating">${[1, 2, 3, 4, 5].map(n => `<button data-do="rate" data-id="${esc(id)}" data-n="${n}" aria-pressed="${n <= mine}" aria-label="${n} out of 5">${n <= mine ? "★" : "☆"}</button>`).join("")}</div>${others.map(([who, v]) => `<p>${esc(who)}: <span aria-label="${v} out of 5">${"★".repeat(v)}${"☆".repeat(5 - v)}</span></p>`).join("")}</section>`;
}
const stepper = (n, act, data = "") => `<span class="stepper"><button data-do="${act}" data-by="-1" ${data} aria-label="Fewer">−</button><b>${n}</b><button data-do="${act}" data-by="1" ${data} aria-label="More">+</button></span>`;
const weekSwitch = () => `<div class="switch" role="group" aria-label="Which days">${["Next 7 days", "Week after"].map((t, n) => `<button data-do="week" data-n="${n}" aria-pressed="${ui.week === n}">${t}<small>${shortDate(planDays(n)[0])} to ${shortDate(planDays(n)[6])}</small></button>`).join("")}</div>`;
const empty = (emoji, title, text, button = "") => `<div class="empty"><span aria-hidden="true">${emoji}</span><h2>${title}</h2><p>${text}</p>${button}</div>`;

export function toast(text, undoFn) {
  undo = undoFn || null;
  $("#toast").innerHTML = `<span>${esc(text)}</span>${undoFn ? '<button data-do="undo">Undo</button>' : ""}`;
  $("#toast").classList.add("on"); clearTimeout(toastTimer);
  toastTimer = setTimeout(() => $("#toast").classList.remove("on"), undoFn ? 6000 : 3500);
}
// change shared things, remembering what they were
function change(changes, text) {
  const before = Object.fromEntries(Object.keys(changes).map(k => [k, get(k)]));
  set(changes);
  if (text) toast(text, () => set(before));
}

/* ---------- screens ---------- */
const TITLES = { recipes: "What's for tea?", plan: "The week", shop: "Shopping", links: "Send a recipe", settings: "Settings" };
const screens = {
  recipes() {
    const list = recipes(), q = ui.find.toLowerCase().trim();
    if (!store.book) return empty("🍳", "Fetching your recipes", "One moment.");
    if (!list.length) return empty("🍽️", "No recipes yet", "Send a link and it'll turn up here once Claude has checked it.", '<a class="big" href="#links">Send a link</a>');
    const shown = list.filter(r => (!q || [r.name, ...r.ingredients.map(i => i.item)].join(" ").toLowerCase().includes(q)) &&
      (ui.kind === "all" || (ui.kind === "tried" ? score(r.id) > 0 : ui.kind === "fav" ? isFav(r) : ui.kind === "dinner" ? isDinner(r) : ui.kind === "quick" ? r.minutes <= 20 : !isDinner(r))));
    // Tried: anything either of them has rated, best first.
    if (ui.kind === "tried") shown.sort((a, b) => score(b.id) - score(a.id) || a.name.localeCompare(b.name));
    return `<input class="find" type="search" id="find" placeholder="Search by name or ingredient" aria-label="Search recipes" value="${esc(ui.find)}">
      <div class="chips" role="group" aria-label="Show">${[["all", "All"], ["tried", "Tried ★"], ["dinner", "Dinners"], ["other", "Snacks and bits"], ["quick", "20 min or less"], ["fav", "Favourites"]].map(([k, t]) => `<button data-do="kind" data-k="${k}" aria-pressed="${ui.kind === k}">${t}</button>`).join("")}</div>
      <div class="cards">${shown.map(r => `<a class="card" href="#recipe/${esc(r.id)}">${plate(r)}<span><b>${esc(r.name)}</b><small>${r.minutes} min · ${r.nutrition.kcal} kcal each${stars(r.id)}${isFav(r) ? " · ♥" : ""}</small>${grades(r)}${warn(r)}</span></a>`).join("") || `<p class="none">${ui.kind === "tried" && !q ? "Nothing rated yet. Give a recipe some stars and it lands here." : "Nothing matches that."}</p>`}</div>`;
  },

  recipe(id) {
    const r = recipe(id);
    if (!r) return store.book ? empty("🫥", "That recipe's gone", "It may have been removed.", '<a class="big" href="#recipes">All recipes</a>') : "";
    const serves = ui.serves[id] || people(), k = serves / r.serves, n = r.nutrition, done = ui.cooked[id] ||= new Set();
    const wanted = wantsIn(planDays()).some(([x]) => x === id), src = safeUrl(r.source?.url);
    // One screen, three panes: what you need, what you do, and everything else.
    const pane = ui.pane[id] || "ings";
    return `<section class="rhead ${colour(r)}">${plate(r)}<div><h1>${esc(r.name)}</h1><p>${r.minutes} min · ${n.kcal} kcal${stars(id)}</p>${grades(r)}</div>
        <button class="fav" data-do="fav" data-id="${esc(id)}" aria-pressed="${isFav(r)}" aria-label="Favourite">${icon("heart")}</button></section>
      <div class="switch panes" role="group" aria-label="Show">${[["ings", "Ingredients"], ["method", "Method"], ["more", "More"]].map(([p, t]) => `<button data-do="pane" data-id="${esc(id)}" data-p="${p}" aria-pressed="${pane === p}">${t}</button>`).join("")}</div>
      ${bad(r).map(a => `<p class="note bad">${esc(a.text)}</p>`).join("")}
      ${pane === "ings" ? `<section class="block"><div class="row"><span>Serves</span>${stepper(serves, "serves", `data-id="${esc(id)}"`)}</div>
        <ul class="ings">${r.ingredients.map(i => `<li><b>${i.size && i.amount != null ? `${amountText(i.amount * k, "")} × ${esc(i.size)} ${esc(i.unit)}` : esc(amountText(i.amount == null ? null : i.amount * k, i.unit))}</b><span>${esc(i.item)}${i.note ? `<small>, ${esc(i.note)}</small>` : ""}</span></li>`).join("")}</ul></section>`
      : pane === "method" ? `<section class="block"><ol class="steps">${r.steps.map((s, i) => `<li><button data-do="step" data-id="${esc(id)}" data-n="${i}" aria-pressed="${done.has(i)}"><i>${done.has(i) ? icon("tick") : i + 1}</i><span>${esc(s)}</span></button></li>`).join("")}</ol>
        ${(r.tips || []).map(t => `<p class="note">${esc(t)}</p>`).join("")}</section>`
      : `<p class="small">${r.source?.by ? `From ${src ? `<a href="${esc(src)}" target="_blank" rel="noopener">${esc(r.source.by)}</a>` : esc(r.source.by)}` : ""}</p>
      ${r.amountsNote ? `<p class="note">${esc(r.amountsNote)}</p>` : ""}
      ${rateBlock(id)}
      <section class="block"><h2>Roughly, per person</h2><dl class="facts">${[["Energy", n.kcal + " kcal"], ["Protein", n.protein + "g"], ["Carbs", n.carbs + "g"], ["Fat", n.fat + "g"], ["Fibre", n.fibre + "g"], ["Salt", n.salt + "g"], ["Fruit and veg", `${n.veg} of 5`]].map(([a, b]) => `<div><dt>${a}</dt><dd>${b}</dd></div>`).join("")}</dl><p class="small">Estimates, not lab results.</p></section>
      <section class="block actions">
        <button class="big" data-do="pickday" data-id="${esc(id)}">Put it on a day</button>
        <button class="big plain" data-do="want" data-id="${esc(id)}" aria-pressed="${!!wanted}">${wanted ? "On the shopping list" : "Just add to shopping"}</button>
        <label class="toggle"><span>Use when picking dinners</span><input type="checkbox" data-change="dinner" data-id="${esc(id)}" ${isDinner(r) ? "checked" : ""}></label>
        <button class="quiet" data-do="hide" data-id="${esc(id)}">${icon("bin")} Remove this recipe</button></section>`}`;
  },

  plan() {
    const days = planDays(), now = today(), pool = recipes().filter(isDinner), trips = [0, 1].flatMap(n => tripsOf(planDays(n)[0]) || []);
    const got = days.map(d => recipe(get("plan/" + d)?.r)).filter(Boolean), avg = f => got.reduce((s, r) => s + r.nutrition[f], 0) / got.length;
    const wants = wantsIn(days);
    const watch = tvMine() ? byMonday(days, watchWeek) : new Map(days.map(d => [d, get("view/" + d)])), turns = crew() ? byMonday(days, cookDays) : new Map(), share = days.filter(d => recipe(get("plan/" + d)?.r)).map(d => turns.get(d));
    const soon = comingUp(now, dates()), treats = days.some(d => d >= now && events(d).some(e => e.treat)) && !recipes().some(r => isDinner(r) && isFav(r));
    return `${weekSwitch()}
      ${soon ? `<p class="note">${soon.emoji} <b>${esc(soon.name)}</b> is ${soon.days === 1 ? "tomorrow" : `in ${soon.days} days`}, on ${dayName(soon.date)} ${shortDate(soon.date)}.</p>` : ""}
      ${treats ? '<p class="note">There\'s a day worth celebrating here. Press the heart on a few dinners and one of those will be picked for it.</p>' : ""}
      <button class="big deal" data-do="deal" ${pool.length ? "" : "disabled"}>${days.some(d => get("plan/" + d)?.r) ? "Shuffle the unlocked days" : "Pick our dinners"}</button>
      ${pool.length < 7 ? `<p class="note">${pool.length ? `There ${pool.length === 1 ? "is only 1 dinner" : `are only ${pool.length} dinners`} to pick from, so some days may stay empty.` : "There are no dinners to pick from yet. Send some links, or open a recipe and turn on “Use when picking dinners”."}</p>` : ""}
      <ol class="week">${days.map(d => {
        const p = get("plan/" + d), r = recipe(p?.r), past = d < now;
        return `<li class="${past ? "past" : ""} ${d === now ? "now" : ""}"><button class="day" data-do="day" data-d="${d}">
          <span class="when"><b>${dayName(d).slice(0, 3)}</b><small>${fromIso(d).getDate()}</small></span>
          ${r ? plate(r) : `<span class="plate none" aria-hidden="true"><i>${p?.out ? "🥡" : ""}</i></span>`}
          <span class="what">${events(d).map(e => `<small class="event">${e.emoji} ${esc(e.name)}</small>`).join("")}<b>${r ? esc(r.name) : p?.out ? "Not cooking" : "Nothing yet"}</b><small>${r ? `${r.minutes} min · for ${servesOf("plan/" + d)}` : p?.out ? "Eating out, takeaway or leftovers" : past ? "" : "Tap to choose"}</small>${shiftLine(d, r, past)}${trips.includes(d) ? `<small class="shift shopday">🛒 ${shopWhen(d)}</small>` : ""}${tvOn(d).map(t => `<small class="shift telly">📺 ${esc(t.title)} ${t.ep}${t.time ? `, ${t.time}` : ""}</small>`).join("")}${r ? warn(r) : ""}</span></button>
          ${p && !past ? `<button class="lock" data-do="lock" data-d="${d}" aria-pressed="${!!p.lock}" aria-label="${p.lock ? "Unlock" : "Lock"} ${dayName(d)}">${icon(p.lock ? "lock" : "open")}</button>` : ""}${nightRow(d, r, past, turns.get(d), watch.get(d))}</li>`;
      }).join("")}</ol>
      ${crew() && share.length ? `<p class="note">🧑‍🍳 Cooking these 7 days: ${crew().map((n, i) => `<b>${esc(n)}</b> ${share.filter(w => w === i).length}`).join(", ")}. Tap a name to swap.</p>` : ""}
      ${wants.length ? `<section class="block"><h2>Also shopping for</h2>${wants.map(([id, v]) => `<div class="row line"><a href="#recipe/${esc(id)}">${esc(recipe(id).name)}</a><span class="row gap">${stepper(servesOf("wanted/" + id), "wantserves", `data-id="${esc(id)}"`)}</span></div>`).join("")}</section>` : ""}
      ${got.length ? `<section class="block"><h2>How the dinners balance</h2><div class="bars">${[["Fruit and veg", avg("veg"), 2.5, "portions"], ["Protein", avg("protein"), 28, "g"], ["Fibre", avg("fibre"), 10, "g"]].map(([t, v, goal, u]) => `<div><span>${t}</span><div class="bar"><i style="width:${Math.min(100, v / goal * 100)}%"></i></div><b>${Math.round(v * 10) / 10}${u === "g" ? "g" : ""}</b></div>`).join("")}</div>
        <p class="small">Average per person, per dinner. A full bar means a good share of the day's needs. Fish dinners: ${got.filter(r => r.protein === "fish").length}. All estimates.</p></section>` : ""}`;
  },

  shop() {
    const start = planDays()[0], extras = all("extra/").sort((a, b) => a[2] - b[2]);
    const live = buckets(start), planned = !!tripsOf(start)?.length || live.some(b => b.dates.length);
    const staples = cupboardOf(start), need = needed(mealsIn(start));
    const left = l => l.uses.filter(u => !bought(l.key, u)), ticked = (l, when) => when === "cupboard" ? inCupboard(l) : !left(l).length;
    // only what is still to buy, unless it is all ticked
    const amounts = (l, when) => { const u = when === "cupboard" ? [] : left(l); if (!u.length) return l; const sums = {}; u.forEach(x => { for (const k in x.sums) sums[k] = (sums[k] || 0) + x.sums[k]; }); return { sums }; };
    const lines = live.flatMap(b => b.lines), total = lines.length + extras.length, done = lines.filter(l => !left(l).length).length + extras.filter(e => e[1].done).length;
    const line = when => l => { const on = ticked(l, when); return `<li><button data-do="tick" data-k="${esc(l.key)}" data-w="${esc(when)}" aria-pressed="${on}"><i>${on ? icon("tick") : ""}</i><span><b>${esc(l.item)}</b><small>${esc(l.for.join(", "))}</small>${l.freeze ? `<small class="shift">For ${dayName(l.freeze)}: check the date, or freeze it</small>` : ""}</span><em>${parts(amounts(l, when)).map(([n, u]) => l.size && u ? `${amountText(n, "")} × ${esc(l.size)}` : esc(amountText(n, u))).join(" + ")}</em></button>${when === "cupboard" ? (on ? "" : `<button class="side" data-do="need" data-k="${esc(l.key)}" aria-label="Need to buy ${esc(l.item)}">Buy</button>`) : need.has(l.key) && !on ? `<button class="side plain" data-do="unneed" data-k="${esc(l.key)}" aria-label="${esc(l.item)}: back to the cupboard list">Undo</button>` : ""}</li>`; };
    const group = (t, ls, when, note = "") => ls.length ? `<h3>${t}</h3>${note}<ul>${ls.sort((a, b) => ticked(a, when) - ticked(b, when)).map(line(when)).join("")}</ul>` : "";
    const aisles = b => AISLES.map(a => group(a, b.lines.filter(l => l.aisle === a), b.when)).join("");
    const head = b => {
      if (!planned) return "";
      if (b.when !== "sooner") return `<div class="trip"><h2>🛒 ${dayName(b.when)} ${shortDate(b.when)}</h2><p>${shopWhen(b.when)}. ${esc(shift(b.when).text)}.${b.dates.length ? ` For ${names(b.dates)}.` : ""}${events(b.when).some(e => e.bank) ? " It's a bank holiday, so check opening hours." : ""}</p></div>`;
      const d = b.dates[0], s = d && shift(d), am = s?.start >= 660 && (d > today() || new Date().getHours() < 9);
      return `<div class="trip"><h2>Needed sooner</h2><p>For ${names(b.dates)}, before there's a good night to shop.${am ? ` ${dayName(d)} morning would do it, before the ${esc(s.text.split(": ")[1].split(" to ")[0])} start.` : ""}</p></div>`;
    };
    return `${weekSwitch()}
      <section class="ticket"><div class="row"><h2>To get</h2><b>${done} of ${total}</b></div><div class="bar"><i style="width:${total ? done / total * 100 : 0}%"></i></div>
      ${planned && staples.length ? `<button class="big plain fold" data-do="cupboard" aria-expanded="${!!ui.cupboard}">${ui.cupboard ? "Hide" : "Check"} the cupboard (${staples.length} things)</button>${ui.cupboard ? group("In the cupboard?", staples, "cupboard", '<p class="small">Tick what you\'ve got. Tap Buy if you\'re out, and it moves to the right shopping day.</p>') : ""}` : ""}
      ${live.map(b => head(b) + aisles(b)).join("")}
      ${extras.length ? `<h3>Added by hand</h3><ul>${extras.map(([id, v]) => `<li><button data-do="extratick" data-id="${esc(id)}" aria-pressed="${!!v.done}"><i>${v.done ? icon("tick") : ""}</i><span><b>${esc(v.text)}</b></span></button></li>`).join("")}</ul>` : ""}
      ${total ? "" : '<p class="none">Nothing yet. Plan some dinners, or add something below.</p>'}
      ${group("Check the cupboard first", planned ? [] : staples, "cupboard", '<p class="small">Tick what you\'ve got. Tap Buy if you\'re out, and it joins the list.</p>')}
      <form class="add" data-submit="extra"><input id="extra" value="${esc(ui.extra)}" placeholder="Bin bags, milk…" aria-label="Add something else" autocomplete="off" maxlength="80"><button>Add</button></form>
      ${extras.some(e => e[1].done) ? '<button class="quiet" data-do="clearextras">Clear the ticked ones added by hand</button>' : ""}</section>`;
  },

  links() {
    const links = all("link/").sort((a, b) => b[2] - a[2]);
    return `<section class="block"><p>Paste a link from TikTok, Instagram or any website. Or press Share there and choose <b>Tea?</b></p>
      <form class="stack" data-submit="link"><input id="link" inputmode="url" placeholder="https://" aria-label="Link" autocomplete="off"><input id="linknote" placeholder="Note for Claude (optional)" aria-label="Note" autocomplete="off" maxlength="200"><button class="big">Send it</button></form></section>
      ${links.length ? `<section class="block"><h2>${waiting().length ? `${waiting().length} waiting` : "All checked"}</h2>
        ${waiting().length ? '<p class="small">Tell Claude “check recipes” and these will be turned into recipes.</p>' : ""}
        <ul class="sent">${links.map(([id, v]) => { const a = book().links?.[id]; return `<li><span><b>${a?.recipe && recipe(a.recipe) ? `<a href="#recipe/${esc(a.recipe)}">${esc(recipe(a.recipe).name)}</a>` : `<a href="${esc(safeUrl(v.url))}" target="_blank" rel="noopener">${esc(v.url.replace(/^https?:\/\/(www\.)?/, ""))}</a>`}</b>
          <small>${a?.problem ? esc(a.problem) : a ? "Added" : `Waiting · sent by ${esc(v.by || "someone")}`}</small>${v.note ? `<small>“${esc(v.note)}”</small>` : ""}</span><button class="lock" data-do="unlink" data-id="${esc(id)}" aria-label="Remove link">${icon("bin")}</button></li>`; }).join("")}</ul></section>` : ""}`;
  },

  settings() {
    const hidden = book().recipes.filter(r => get("hide/" + r.id));
    return `<section class="block"><h2>This phone</h2><p>Signed in as <b>${esc(store.name)}</b>. ${{ ok: "Everything's saved.", saving: "Saving…", offline: "No signal. Changes will be sent when it's back.", key: "The access key has stopped working. Sign out and enter a new one.", readonly: "The access key can read but not save. It needs Contents set to “Read and write”.", trouble: "GitHub isn't answering properly. It'll keep trying." }[store.status] || ""}</p></section>
      <section class="block"><h2>Set up the other phone</h2><p>Open this app's address there, then scan this code with the camera and copy the text into the key box. Anyone who has the key can change your recipes and lists, so only show it to each other.</p>
        <button class="big plain" data-do="qr">Show the key as a code</button><div id="qr"></div></section>
      ${tvUser() ? `<section class="block"><h2>Telly</h2><p>New episodes of what you're watching, shown in the week. From <b>${esc(tvUser())}</b> on Trakt.</p>
        ${tvIn() ? `<p role="status">${esc(tvState())}</p>${tv.shows?.length && tvMine() ? `<details><summary>Choose which shows count</summary>${[...tv.shows].sort((a, b) => a.title.localeCompare(b.title)).map(s => `<label class="row line"><span>${esc(s.title)}</span><input type="checkbox" data-change="tvshow" data-id="${esc(s.id)}" ${get("tvhide/" + s.id) ? "" : "checked"}></label>`).join("")}</details>` : ""}${tvMine() && tv.lists?.length ? `<details><summary>Lists to suggest from</summary><p class="small">Your watchlist always counts.</p>${tv.lists.map(l => `<label class="row line"><span>${esc(l.name)}${l.count != null ? ` <small>(${l.count})</small>` : ""}</span><input type="checkbox" data-change="tvlist" data-id="${esc(l.id)}" ${useList(l.id, l.name) ? "checked" : ""}></label>`).join("")}</details>` : ""}
        <form class="add" data-submit="tvfind"><input id="tvfind" placeholder="Missing one? Search for it" aria-label="Search for a show to add" autocomplete="off" maxlength="80" required><button>Find</button></form>${ui.tvfound ? (typeof ui.tvfound === "string" ? `<p class="small" role="status">${esc(ui.tvfound)}</p>` : ui.tvfound.map(s => `<div class="row line"><span>${esc(s.title)}${s.year ? ` <small>(${s.year})</small>` : ""}</span>${tvAdded().some(a => a.id === s.id) || (tv.shows || []).some(a => a.id === s.id) ? "<small>On the list</small>" : `<button class="quiet" data-do="tvadd" data-id="${esc(s.id)}">Add</button>`}</div>`).join("")) : ""}<div class="pair"><button class="big plain" data-do="tvagain">Check again</button><button class="big plain" data-do="tvout">Sign out</button></div>`
        : tvKey() ? `<p>${ui.tvsaid ? esc(ui.tvsaid) : "Sign in so it can see everything. Without that, Trakt only shows apps your newest 25 of each thing."}</p><button class="big" data-do="tvsignin">Sign in to Trakt</button><p class="small">Once on each phone. Trakt gives apps full access or none, but this one only ever reads.</p><button class="quiet" data-do="tvoff">Remove the Trakt ID</button>`
        : `<form class="stack" data-submit="tv"><label>Trakt Client ID<input id="tvkey" autocomplete="off" autocapitalize="off" spellcheck="false" maxlength="200" required></label><button class="big">Connect</button></form>`}
        <p class="small">Uses Trakt, but isn't endorsed or certified by Trakt.</p></section>` : ""}
      ${hidden.length ? `<section class="block"><h2>Removed recipes</h2>${hidden.map(r => `<div class="row line"><span>${esc(r.name)}</span><button class="quiet" data-do="unhide" data-id="${esc(r.id)}">Put back</button></div>`).join("")}</section>` : ""}
      <section class="block"><button class="quiet" data-do="signout">Sign out of this phone</button><p class="small">Version ${VERSION}</p></section>`;
  },
};

const welcome = () => `<section class="welcome"><span class="plate yellow huge" aria-hidden="true"><i>🍳</i></span><h1>What's for tea?</h1>
  <form class="stack" data-submit="signin"><label>Your name<input id="name" autocomplete="off" maxlength="20" required></label>
  <label>Access key<input id="key" type="password" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="github_pat_…" required></label>
  <p id="oops" role="alert"></p><button class="big">Let me in</button></form>
  <details><summary>Where do I get a key?</summary><p>If the other phone's already set up, go to Settings on it and show the key as a code. Otherwise ask Claude, who has the steps.</p></details></section>`;

/* ---------- drawing ---------- */
const route = () => { const [name, id] = decodeURIComponent(location.hash.slice(1)).split("/"); return screens[name] ? [name, id] : ["recipes"]; };
function draw(moved) {
  if (!store.key) { document.body.className = "out"; $("#top").innerHTML = $("#tabs").innerHTML = ""; if (!$("#key")) view.innerHTML = welcome(); return; }
  // don't yank the page about while somebody's typing
  const f = document.activeElement;
  if (!moved && f?.matches?.("#view input:not([type=checkbox])") && f.value) { stale = true; return; }
  stale = false;
  const [name, id] = route(), y = scrollY, focus = f?.id;
  document.body.className = "on-" + name;
  const trouble = ["offline", "key", "readonly", "trouble"].includes(store.status);
  $("#top").innerHTML = `${name === "recipe" ? `<button data-do="back" aria-label="Back">${icon("back")}</button>` : ""}<h1>${name === "recipe" ? "Recipe" : TITLES[name]}</h1>
    ${trouble ? `<a class="status" href="#settings">${store.status === "offline" ? "Offline" : "Not saving"}</a>` : ""}<a href="#settings" aria-label="Settings">${icon("cog")}</a>`;
  const n = waiting().length, tab = { recipe: "recipes" }[name] || name;
  $("#tabs").innerHTML = [["recipes", "Recipes"], ["plan", "Plan"], ["shop", "Shopping"], ["links", "Send"]].map(([k, t]) => `<a href="#${k}" ${tab === k ? 'aria-current="page"' : ""}>${icon(k)}<span>${t}</span>${k === "links" && n ? `<i>${n}</i>` : ""}</a>`).join("");
  view.innerHTML = screens[name](id);
  if (moved) { scrollTo(0, 0); } else { scrollTo(0, y); if (focus) document.getElementById(focus)?.focus({ preventScroll: true }); }
  awake(name === "recipe");
}
async function awake(on) {
  try { if (on && !lock && !document.hidden) { lock = await navigator.wakeLock.request("screen"); lock.addEventListener("release", () => lock = null); } else if (!on && lock) { await lock.release(); } } catch {}
}
const showSheet = html => { sheet.innerHTML = html + '<button class="quiet close" data-do="close">Close</button>'; if (!sheet.open) sheet.showModal(); };
const planned = (id, d) => ({ r: id, serves: servesOf("plan/" + d), lock: true });

function daySheet(d) {
  const p = get("plan/" + d), r = recipe(p?.r);
  showSheet(`<h2>${dayName(d)} ${shortDate(d)}</h2>${events(d).map(e => `<p>${e.emoji} ${esc(e.name)}</p>`).join("")}${shift(d) ? `<p>${esc(shift(d).text)}${shift(d).kind === "late" ? ". Quickest recipes first." : ""}</p>` : ""}
    ${r ? `<a class="card" href="#recipe/${esc(r.id)}" data-do="close">${plate(r)}<span><b>${esc(r.name)}</b><small>Open the recipe</small></span></a><div class="row line"><span>Cooking for</span>${stepper(servesOf("plan/" + d), "dayserves", `data-d="${d}"`)}</div>` : ""}
    <div class="pair"><button class="big plain" data-do="out" data-d="${d}">Not cooking</button>${p ? `<button class="big plain" data-do="clear" data-d="${d}">Clear it</button>` : ""}</div>
    <h3>${r ? "Swap for" : "Choose"}</h3><div class="cards">${[...recipes()].sort((a, b) => isDinner(b) - isDinner(a) || (shift(d)?.kind === "late" ? a.minutes - b.minutes : 0) || a.name.localeCompare(b.name)).filter(x => x !== r).map(x => `<button class="card" data-do="choose" data-d="${d}" data-id="${esc(x.id)}">${plate(x)}<span><b>${esc(x.name)}</b><small>${x.minutes} min</small>${warn(x)}</span></button>`).join("") || '<p class="none">No other recipes yet.</p>'}</div>`);
}

/* ---------- what buttons do ---------- */
const actions = {
  cupboard: () => { ui.cupboard = !ui.cupboard; draw(); },
  back: () => history.length > 1 ? history.back() : location.hash = "recipes",
  close: () => sheet.close(), undo: () => { undo?.(); undo = null; $("#toast").classList.remove("on"); },
  week: b => { ui.week = +b.dataset.n; draw(); }, kind: b => { ui.kind = b.dataset.k; draw(); },
  serves: b => { const id = b.dataset.id; ui.serves[id] = Math.max(1, Math.min(12, (ui.serves[id] || people()) + +b.dataset.by)); draw(); },
  pane: b => { ui.pane[b.dataset.id] = b.dataset.p; draw(); scrollTo(0, 0); },
  step: b => { const s = ui.cooked[b.dataset.id], n = +b.dataset.n; s.has(n) ? s.delete(n) : s.add(n); draw(); },
  rate: b => { const k = `rate/${b.dataset.id}/${me()}`, n = +b.dataset.n; set({ [k]: get(k) === n ? null : n }); },
  fav: b => { const k = "fav/" + b.dataset.id; set({ [k]: get(k) ? null : true }); },
  hide: b => { change({ ["hide/" + b.dataset.id]: true }, "Removed. You can put it back in Settings."); location.hash = "recipes"; },
  unhide: b => set({ ["hide/" + b.dataset.id]: null }),
  want: b => { const id = b.dataset.id, k = "wanted/" + id, on = !wantsIn(planDays()).some(([x]) => x === id); change({ [k]: on ? { serves: ui.serves[id] || people(), on: planDays()[0] } : null }, on ? "Added to the shopping list" : "Taken off the shopping list"); },
  wantserves: b => { const k = "wanted/" + b.dataset.id, n = servesOf(k) + +b.dataset.by; n < 1 ? change({ [k]: null }, "Taken off the shopping list") : set({ [k]: { ...get(k), serves: Math.min(12, n) } }); },
  day: b => daySheet(b.dataset.d),
  dayserves: b => { const k = "plan/" + b.dataset.d, p = get(k); set({ [k]: { ...p, serves: Math.max(1, Math.min(12, servesOf(k) + +b.dataset.by)) } }); daySheet(b.dataset.d); },
  cook: b => { const d = b.dataset.d, was = cookDays(monday(d)).get(d); change({ ["cook/" + d]: 1 - was }, `${crew()[1 - was]} cooks on ${dayName(d)}`); },
  reroll: b => {
    const d = b.dataset.d, w = watchWeek(monday(d)), now = w.get(d), saved = get("view/" + d), skip = [...(saved?.skip || []), now?.key].filter(Boolean).slice(-30);
    const others = [...w].filter(([x]) => x !== d).map(([, p]) => p?.key), can = pool().filter(p => p.key !== now?.key);
    let p = pickFor(d, night(d), can.filter(x => !skip.includes(x.key)), new Set(others), Math.random), seen = skip;
    if (!p) { p = pickFor(d, night(d), can, new Set(others), Math.random); seen = [now?.key]; }   // been through the lot, so start again
    if (!p) return toast("There's nothing else to suggest yet");
    set({ ["view/" + d]: { ...slim(p), skip: seen } });
  },
  lock: b => { const k = "plan/" + b.dataset.d, p = get(k); set({ [k]: { ...p, lock: !p.lock } }); },
  choose: b => { sheet.close(); change({ ["plan/" + b.dataset.d]: planned(b.dataset.id, b.dataset.d) }, `${dayName(b.dataset.d)} sorted, and locked`); },
  out: b => { sheet.close(); change({ ["plan/" + b.dataset.d]: { out: true, lock: true } }, `Not cooking on ${dayName(b.dataset.d)}`); },
  clear: b => { sheet.close(); change({ ["plan/" + b.dataset.d]: null }, `${dayName(b.dataset.d)} cleared`); },
  pickday: b => { const id = b.dataset.id, days = [...planDays(0), ...planDays(1)];
    showSheet(`<h2>Which day?</h2><div class="days">${days.map(d => { const p = get("plan/" + d); return `<button data-do="choose" data-id="${esc(id)}" data-d="${d}"><b>${dayName(d)}</b><small>${shortDate(d)}</small><span>${p?.r ? esc(recipe(p.r)?.name || "") : p?.out ? "Not cooking" : "Free"}</span></button>`; }).join("")}</div>`); },
  deal() {
    const days = planDays(), start = days[0], pool = recipes().filter(isDinner);
    const slots = days.map(d => { const p = get("plan/" + d), open = d >= today() && !p?.lock; return { date: d, open, write: open, was: p?.r, fixed: open ? null : recipe(p?.r) || null }; });
    if (!slots.some(s => s.open)) return toast("Every day left is locked. Unlock one first.");
    const recent = new Set(weekDays(addDays(start, -7)).map(d => get("plan/" + d)?.r).filter(Boolean));
    for (const s of slots) if (s.open) { const taken = new Set(slots.map(x => x.fixed?.id)), r = suits(events(s.date), pool.filter(x => !taken.has(x.id)), isFav, shift(s.date)?.kind === "late"); if (r) { s.fixed = r; s.open = false; } }
    const week = deal(slots, pool, { favs: new Set(pool.filter(isFav).map(r => r.id)), recent, weekend: days.map(d => [0, 6].includes(fromIso(d).getDay())), shifts: days.map(d => shift(d)?.kind) });
    change(Object.fromEntries(slots.flatMap((s, i) => s.write ? [["plan/" + s.date, week[i] ? { r: week[i].id, serves: servesOf("plan/" + s.date) } : null]] : [])), "Dinners picked");
  },
  tick: b => {
    const start = planDays()[0], { k, w } = b.dataset;
    const l = w === "cupboard" ? cupboardOf(start).find(x => x.key === k) : buckets(start).find(x => x.when === w)?.lines.find(x => x.key === k);
    if (!l) return;
    if (w === "cupboard") return set({ ["have/" + k]: inCupboard(l) ? 0 : { on: today(), sums: l.sums } });
    const on = l.uses.every(u => bought(k, u));
    set(Object.fromEntries(l.uses.map(u => [`got/${u.at}/${k}`, on ? 0 : u.sums])));
  },
  need: b => {
    const start = planDays()[0], k = b.dataset.k, l = cupboardOf(start).find(x => x.key === k); if (!l) return;
    const name = l.item[0].toUpperCase() + l.item.slice(1), keys = { ["need/" + k]: today(), ["have/" + k]: 0, ...Object.fromEntries(l.uses.map(u => [`got/${u.at}/${k}`, 0])) };
    const before = Object.fromEntries(Object.keys(keys).map(x => [x, get(x)])); set(keys);
    const when = buckets(start).find(x => x.lines.some(y => y.key === k))?.when;
    toast(`${name}: ${!when || !tripsOf(start) ? "added to the list" : when === "sooner" ? "needed before the next shop" : `buy it on ${dayName(when)}`}`, () => set(before));
  },
  unneed: b => change({ ["need/" + b.dataset.k]: 0 }, "Back on the cupboard list"),
  tvadd: b => { const s = Array.isArray(ui.tvfound) && ui.tvfound.find(x => x.id === b.dataset.id); if (s) change({ ["tvadd/" + s.id]: { title: s.title }, ["tvhide/" + s.id]: null }, `${s.title} added`); },
  tvagain: () => { telly(true); draw(); },
  tvsignin: () => { ui.tvsaid = ""; startSignIn(tvKey()).catch(() => toast("That didn't open. Try again.")); },
  tvout: async () => { await forget(); tv = {}; try { localStorage.removeItem(TV); } catch {} draw(true); },
  tvoff: () => change({ "tv/key": null }, "Trakt disconnected"),
  extratick: b => { const k = "extra/" + b.dataset.id, v = get(k); set({ [k]: { ...v, done: !v.done } }); },
  clearextras: () => change(Object.fromEntries(all("extra/").filter(e => e[1].done).map(e => ["extra/" + e[0], null])), "Cleared"),
  unlink: b => change({ ["link/" + b.dataset.id]: null }, "Link removed"),
  async qr(b) { const { default: qrcode } = await import("./qrcode.js"); const q = qrcode(0, "M"); q.addData(store.key); q.make(); $("#qr").innerHTML = q.createSvgTag({ cellSize: 4, margin: 16, scalable: true }); b.hidden = true; },
  signout: () => { if (confirm(store.dirty ? "Some changes haven't been saved yet and will be lost. Sign out anyway?" : "Sign out of this phone? Your recipes stay safe.")) signOut(); },
};
function sendLink(text, note = "") {
  const url = findUrl(text);
  if (!url) { toast("That doesn't have a link in it."); return false; }
  if (all("link/").some(([, v]) => v.url === url)) { toast("You've already sent that one."); return true; }
  change({ ["link/" + uid()]: { url, note: note.trim(), by: store.name } }, "Sent. It'll wait here until Claude checks it.");
  return true;
}
const submits = {
  link() { if (sendLink($("#link").value, $("#linknote").value)) { $("#link").value = $("#linknote").value = ""; draw(true); } },
  extra() { const text = $("#extra").value.trim(); if (!text) return; ui.extra = $("#extra").value = ""; set({ ["extra/" + uid()]: { text, done: false } }); $("#extra")?.focus({ preventScroll: true }); },
  async tvfind() {
    const text = $("#tvfind").value.trim(); if (!text) return;
    ui.tvfound = "Looking…"; $("#tvfind").value = ""; draw();
    try { const got = await searchShows(tvKey(), text); ui.tvfound = got.length ? got : `Trakt has nothing called “${text}”.`; } catch { ui.tvfound = "Trakt didn't answer. Try again in a minute."; }
    draw();
  },
  tv() { const key = $("#tvkey").value.trim(); if (!key) return; $("#tvkey").value = ""; set({ "tv/key": key }); draw(true); },
  async signin(form) {
    const key = $("#key").value.trim(), name = $("#name").value.trim(), b = form.querySelector("button"); b.disabled = true; $("#oops").textContent = "Checking…";
    const got = await tryKey(key); b.disabled = false;
    if (got !== "ok") { $("#oops").textContent = { badkey: "GitHub doesn't recognise that key. Check that all of it was copied.", cantsee: "That key works, but it can't see your recipes. It needs access to recipe-data.", offline: "Can't reach GitHub. Check your signal and try again." }[got] || "GitHub isn't answering properly. Try again in a minute."; return; }
    signIn(key, name); draw(true); begin();
  },
};
document.addEventListener("click", e => { const b = e.target.closest("[data-do]"); if (b && !b.disabled) actions[b.dataset.do]?.(b); else if (e.target === sheet) sheet.close(); });
document.addEventListener("submit", e => { e.preventDefault(); submits[e.target.dataset.submit]?.(e.target); });
document.addEventListener("change", e => { const c = e.target.dataset?.change; if (c === "dinner") set({ ["dinner/" + e.target.dataset.id]: e.target.checked }); if (c === "tvshow") set({ ["tvhide/" + e.target.dataset.id]: e.target.checked ? null : true }); if (c === "tvlist") { set({ ["tvlist/" + e.target.dataset.id]: e.target.checked }); telly(true); } });
document.addEventListener("input", e => {
  if (e.target.id === "extra") ui.extra = e.target.value;
  if (e.target.id === "find") { ui.find = e.target.value; const t = document.createElement("div"); t.innerHTML = screens.recipes(); $(".cards")?.replaceWith(t.querySelector(".cards")); }
});
document.addEventListener("focusout", () => setTimeout(() => { if (stale) draw(); }, 150));
document.addEventListener("visibilitychange", () => { if (!document.hidden && store.key) { draw(); telly(); } });
addEventListener("hashchange", () => { if (sheet.open) sheet.close(); draw(true); });

/* ---------- off we go ---------- */
function takeShare() {
  let text = null;
  try { text = sessionStorage.getItem("tea.share"); sessionStorage.removeItem("tea.share"); } catch {}
  if (!text) return;
  history.replaceState(null, "", location.pathname + "#links"); draw(true); sendLink(text);
}
function begin() { start(); takeShare(); }
const q = new URLSearchParams(location.search);
if (q.has("share_text") || q.has("share_url") || q.has("share_title")) {
  try { sessionStorage.setItem("tea.share", [q.get("share_url"), q.get("share_text"), q.get("share_title")].filter(Boolean).join(" ")); } catch {}
  history.replaceState(null, "", location.pathname + "#links");
}
if (q.has("state") && (q.has("code") || q.has("error"))) {
  history.replaceState(null, "", location.pathname + "#settings");
  finishSignIn(q).then(r => { ui.tvsaid = r === "ok" ? "" : { refused: "Trakt says that was cancelled. Try again when you're ready.", lost: "That sign-in went stale. Try again.", signin: "Trakt turned that sign-in down. Try again.", blocked: "Trakt didn't answer this app. Check that the app on Trakt lists https://jesterlemon.github.io under JavaScript origins, then try again." }[r] || "Trakt had a wobble. Try again in a minute."; draw(true); if (r === "ok") telly(true); });
}
store.listeners.add(() => { draw(); telly(); settleViewing(); });
draw(true);
if (store.key) begin();
if ("serviceWorker" in navigator) navigator.serviceWorker.register("sw.js").catch(() => {});
