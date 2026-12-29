import test from "node:test"; import assert from "node:assert/strict";
import { merge, prune } from "../js/merge.js"; import { deal, avoids } from "../js/planner.js";
import { shiftOn, shopDays } from "../js/rota.js"; import { easter, eventsOn, comingUp, suits, shopsShut } from "../js/days.js"; import { pickTrips, split, got } from "../js/trips.js"; import { build, isTicked, parts } from "../js/shopping.js"; import { findUrl, monday, weekDays, tidy, amountText } from "../js/util.js";
const R = (id, protein, veg = 2, extra = {}) => ({ id, name: id, serves: 2, minutes: 30, protein, nutrition: { kcal: 600, protein: 30, veg, fibre: 8, satfat: 5, salt: 1 }, ingredients: [{ item: "onions", amount: 1, unit: "" }], ...extra });
test("merge: newest wins, either order", () => {
  const a = { x: { v: 1, t: 1 }, y: { v: 1, t: 5 } }, b = { x: { v: 2, t: 2 }, y: { v: 0, t: 4 }, z: { v: 1, t: 1 } };
  assert.deepEqual(merge(a, b), merge(b, a)); assert.equal(merge(a, b).x.v, 2); assert.equal(merge(a, b).y.v, 1);
  assert.deepEqual(prune({ "plan/2020-01-01": { v: 1, t: 1 }, "fav/a": { v: true, t: 1 } }), { "fav/a": { v: true, t: 1 } });
});
test("deal: fills, keeps fixed, no repeats when there's enough, varies", () => {
  const pool = ["fish", "fish", "pulses", "veg", "poultry", "poultry", "red meat", "red meat", "red meat", "pasta"].map((p, i) => R("r" + i, p));
  const slots = weekDays("2026-12-28").map((d, i) => ({ date: d, fixed: i === 2 ? pool[6] : null, open: i !== 2 }));
  const seen = new Set();
  for (let n = 0; n < 40; n++) { const w = deal(slots, pool.filter(r => r.id !== "r6")); assert.equal(w[2].id, "r6"); assert.equal(new Set(w.map(r => r.id)).size, 7); seen.add(w.map(r => r.id).join()); }
  assert.ok(seen.size > 25);
});
test("deal: balance beats luck", () => {
  const pool = [...Array(8)].map((_, i) => R("junk" + i, "red meat", 0)).concat([...Array(8)].map((_, i) => R("good" + i, ["fish", "veg", "pulses", "poultry"][i % 4], 3)));
  const slots = weekDays("2026-12-28").map(d => ({ date: d, fixed: null, open: true }));
  let good = 0; for (let n = 0; n < 40; n++) good += deal(slots, pool).filter(r => r.id.startsWith("good")).length;
  assert.ok(good / 40 > 4.5, String(good / 40));
});
test("deal: small and empty books", () => {
  const slots = weekDays("2026-12-28").map(d => ({ date: d, fixed: null, open: true }));
  assert.deepEqual(deal(slots, []), Array(7).fill(null));
  const w = deal(slots, [R("a", "fish")]); assert.equal(w.filter(Boolean).length, 2);
  w.forEach((r, i) => assert.ok(!(r && w[i + 1])));
});
test("avoid list reads ingredients", () => {
  const a = [{ who: "X", match: ["tomato", "passata"] }];
  assert.equal(avoids(R("a", "veg", 1, { ingredients: [{ item: "Cherry tomatoes" }] }), a).length, 1);
  assert.equal(avoids(R("a", "veg"), a).length, 0);
});
test("shopping adds up", () => {
  const a = { name: "A", serves: 2, ingredients: [{ item: "Onions", amount: 1, unit: "" }, { item: "olive oil", amount: 1, unit: "tbsp", staple: true }, { item: "rice", amount: .5, unit: "kg" }] };
  const b = { name: "B", serves: 4, ingredients: [{ item: "onions", amount: 1, unit: "" }, { item: "olive oil", amount: 2, unit: "tsp", staple: true }, { item: "rice", amount: 300, unit: "g" }] };
  const l = build([{ recipe: a, serves: 2 }, { recipe: b, serves: 2 }]), by = k => l.find(x => x.key === k);
  assert.equal(l.length, 3); assert.deepEqual(parts(by("onions")), [[2, ""]]); assert.deepEqual(by("rice").sums, { g: 650 }); assert.equal(by("olive oil").sums.tsp, 4); assert.ok(by("olive oil").staple);
  assert.ok(isTicked(by("rice"), { g: 700 })); assert.ok(!isTicked(by("rice"), { g: 500 })); assert.ok(!isTicked(by("rice"), null));
});
test("odds and ends", () => {
  assert.equal(findUrl("Check this out! https://vm.tiktok.com/ZN8q4ewPE/ wow"), "https://vm.tiktok.com/ZN8q4ewPE/"); assert.equal(findUrl("nope"), null);
  assert.equal(monday("2026-12-27"), "2026-12-21"); assert.equal(monday("2026-12-28"), "2026-12-28");
  assert.equal(tidy(1.5), "1½"); assert.equal(tidy(.98), "1"); assert.equal(amountText(2, "tin"), "2 tins"); assert.equal(amountText(1500, "g"), "1½kg"); assert.equal(tidy(0.5), "½");
});
test("shifts: read, and late ones get quick teas", () => {
  const days = weekDays("2027-01-04"), rota = { who: "Sam", days: { [days[0]]: "1130-2000", [days[1]]: "0800-1630", [days[2]]: "off", [days[3]]: "0930-1800", [days[4]]: "1130-2000", [days[5]]: "holiday" } };
  assert.deepEqual(days.map(d => shiftOn(rota, d)?.kind), ["late", "early", "off", "mid", "late", "off", undefined]);
  assert.equal(shiftOn(rota, days[0]).text, "Sam: 11:30am to 8pm"); assert.equal(shiftOn(undefined, days[0]), null);
  assert.deepEqual(shopDays(rota, days, days[2]), [days[2], days[5]]);
  assert.deepEqual(shopDays({ who: "Sam", days: { "2027-01-10": "0900-1730", "2027-01-09": "0900-1730" } }, days, days[0]), ["2027-01-09"]);
  const pool = [...Array(12)].map((_, i) => R("r" + i, ["fish", "veg", "poultry", "red meat"][i % 4], 2, { minutes: i < 3 ? 25 : 90 })), slots = days.map(d => ({ date: d, fixed: null, open: true }));
  for (let n = 0; n < 40; n++) { const w = deal(slots, pool, { shifts: days.map(d => shiftOn(rota, d)?.kind) }); assert.ok(w[0].minutes <= 30 && w[4].minutes <= 30); assert.equal(new Set(w.map(r => r.id)).size, 7); }
});
test("trips: sensible days, and ticks that survive a change of trips", () => {
  const [mo, tu, we, th, fr, sa, su] = weekDays("2027-01-04"), week = [mo, tu, we, th, fr, sa, su];
  assert.deepEqual(pickTrips([], week), []); assert.deepEqual(pickTrips([we], [mo, tu]), []); assert.deepEqual(pickTrips([we], week), [we]);
  const two = pickTrips([mo, tu, we, sa], week); assert.equal(two[0], mo); assert.equal(two.length, 2);
  const M = (date, ...ings) => ({ date, serves: 2, recipe: { name: date, serves: 2, ingredients: ings } }), I = (item, amount, aisle, staple) => ({ item, amount, unit: "g", aisle, staple });
  const meals = [M(mo, I("onions", 100, "Fruit and veg")), M(tu, I("onions", 100, "Fruit and veg")), M(we, I("chicken", 300, "Meat and fish")), M(sa, I("onions", 200, "Fruit and veg"), I("rice", 150, "Tins, jars and dry"), I("salt", 1, "Anything else", true), I("mince", 500, "Meat and fish"))];
  const b = split(meals, [we, sa], tu), of = (w, k) => b.find(x => x.when === w)?.lines.find(l => l.key === k);
  assert.deepEqual(b.map(x => x.when), ["past", "sooner", we, sa]); assert.ok(of(we, "rice") && !of(sa, "rice")); assert.ok(!b.some(x => x.lines.some(l => l.key === "salt")));
  assert.deepEqual(of(sa, "onions").sums, { g: 200 }); assert.deepEqual(of(sa, "onions").upto, { g: 400 }); assert.deepEqual(of(sa, "onions").before, { g: 200 });
  assert.ok(got(of("sooner", "onions"), { g: 200 }) && !got(of(sa, "onions"), { g: 200 }));
  assert.equal(split(meals, [we], tu).find(x => x.when === we).lines.find(l => l.key === "mince").freeze, sa); assert.equal(of(we, "chicken").freeze, null);
  const sum = bs => bs.flatMap(x => x.lines).filter(l => l.key === "onions").reduce((s, l) => s + l.sums.g, 0); assert.equal(sum(b), 400); assert.equal(sum(split(meals, [], tu)), 400);
});
test("special days", () => {
  assert.deepEqual([2026, 2027, 2028, 2029, 2030].map(easter), ["2026-04-05", "2027-03-28", "2028-04-16", "2029-04-01", "2030-04-21"]);
  const bank = y => { const out = []; for (let d = new Date(Date.UTC(y, 0, 1, 12)); d.getUTCFullYear() === y; d.setUTCDate(d.getUTCDate() + 1)) { const s = d.toISOString().slice(0, 10); if (eventsOn(s).some(e => e.bank)) out.push(s.slice(5)); } return out; };
  assert.deepEqual(bank(2027), ["01-01", "03-26", "03-29", "05-03", "05-31", "08-30", "12-25", "12-26", "12-27", "12-28"]);
  assert.deepEqual(bank(2026), ["01-01", "04-03", "04-06", "05-04", "05-25", "08-31", "12-25", "12-26", "12-28"]);
  assert.deepEqual(bank(2028), ["01-01", "01-03", "04-14", "04-17", "05-01", "05-29", "08-28", "12-25", "12-26"]);
  assert.equal(eventsOn("2027-02-09")[0].name, "Pancake Day"); assert.ok(shopsShut("2027-03-28") && !shopsShut("2027-03-29"));
  const dates = [{ on: "03-05", name: "Sam's birthday" }]; assert.equal(eventsOn("2030-03-05", dates)[0].name, "Sam's birthday"); assert.equal(comingUp("2027-02-28", dates).days, 5); assert.equal(comingUp("2027-01-01", dates), null);
  const pool = [R("a", "fish"), R("b", "veg", 2, { minutes: 90 }), R("Steak", "red meat")], fav = r => r.id !== "Steak";
  for (let n = 0; n < 20; n++) { assert.ok(fav(suits([{ treat: true }], pool, fav, false))); assert.equal(suits([{ treat: true }], pool, fav, true).id, "a"); assert.equal(suits(eventsOn("2027-02-14"), pool, fav, false).id, "Steak"); }
  assert.equal(suits([], pool, fav, false), null); assert.equal(suits([{ treat: true }], pool, () => false, false), null);
});
test("deal: one open day still varies, and never hands back the same dinner", () => {
  const pool = Array.from({ length: 12 }, (_, i) => ({ id: "q" + i, name: "q" + i, minutes: 20, protein: "poultry", contains: [], ingredients: [], nutrition: { kcal: 500, protein: 30, veg: i / 3, fibre: i, satfat: 4, salt: 1 } }));
  let was = "q11"; const seen = new Set();
  for (let n = 0; n < 60; n++) { const [w] = deal([{ date: "2026-12-28", open: true, fixed: null, was }], pool, { shifts: ["late"] }); assert.notEqual(w.id, was); seen.add(was = w.id); }
  assert.ok(seen.size >= 5);
});
test("out of a cupboard thing: bought once, on the first day that needs it", () => {
  const [mo, tu, we, th, fr, sa] = weekDays("2027-01-04"), I = (item, amount, aisle, staple) => ({ item, amount, unit: "g", aisle, staple });
  const M = (date, ...ings) => ({ date, serves: 2, recipe: { name: date, serves: 2, ingredients: ings } }), F = "Fridge", T = "Tins, jars and dry";
  const meals = [M(mo, I("butter", 10, F, true)), M(tu, I("salt", 1, T, true)), M(th, I("butter", 20, F, true), I("milk", 5, F)), M(sa, I("butter", 30, F, true), I("cumin", 2, T, true), I("salt", 1, T, true))];
  const at = (need, trips = [we, sa]) => Object.fromEntries(split(meals, trips, tu, new Set(need)).flatMap(b => b.lines.map(l => [l.key, [b.when, l.sums.g, l.upto.g]])));
  assert.deepEqual(at([]), { milk: [we, 5, 5] });
  assert.deepEqual(at(["butter", "cumin", "salt"]), { milk: [we, 5, 5], butter: [we, 50, 50], cumin: [sa, 2, 2], salt: ["sooner", 2, 2] });
  assert.deepEqual(at(["butter"], []).butter, ["sooner", 50, 50]);
});
test("telly: signed in, everything on Trakt counts, and nothing already seen is suggested", async () => {
  const { fetchTelly, onDay } = await import("../js/telly.js");
  const S = (n, slug, status = "returning series", x) => ({ title: slug.toUpperCase(), status, first_aired: "2020-01-01T00:00:00Z", ids: { slug, trakt: n }, ...x }), F = (n, slug, x) => ({ title: slug, released: "2020-01-01", runtime: 100, ids: { slug, trakt: n }, ...x });
  const E = (season, number, first_aired) => ({ season, number, first_aired }), U = (show, s, e, at, completed = 5) => ({ show, progress: { completed, last_watched_at: at, next_episode: s ? E(s, e, "2021-01-01T00:00:00Z") : null } });
  const weekly = S(1, "weekly"), ended = S(2, "ended", "ended"), seenall = S(3, "seenall", "ended"), dusty = S(4, "dusty", "ended"), late = S(6, "late");
  const site = { "/sync/watched/shows": [weekly, ended, seenall, dusty].map(show => ({ show })), "/sync/progress/up_next": [U(weekly, 2, 4, "2026-12-20T20:00:00Z"), U(ended, 1, 7, "2026-12-01T20:00:00Z"), U(dusty, 1, 2, "2022-01-01T20:00:00Z"), U(seenall, 0)],
    "/sync/watched/movies": { 11: {} }, "/users/me/watchlist/movies": [{ type: "movie", movie: F(10, "fine") }, { type: "movie", movie: F(12, "unreleased", { released: "2028-01-01" }) }], "/users/me/watchlist/shows": [{ type: "show", show: S(7, "fresh") }],
    "/users/me/lists": [{ name: "Ebbie List - TV", ids: { slug: "ebbie-list-tv", trakt: 70 } }, { name: "Ebbie List - Movies", ids: { slug: "ebbie-list-movies", trakt: 71 } }, { name: "Other", ids: { slug: "other", trakt: 72 } }],
    "/users/me/lists/70/items/movie,show": [{ type: "show", show: seenall }, { type: "show", show: dusty }, { type: "show", show: S(8, "listed") }], "/users/me/lists/71/items/movie,show": [{ type: "movie", movie: F(11, "seenfilm") }, { type: "movie", movie: F(13, "listfilm") }],
    "/shows/weekly/next_episode": E(2, 4, "2026-12-28T21:00:00Z"), "/shows/weekly/seasons/2": [E(2, 3, "2026-12-01T21:00:00Z"), E(2, 4, "2026-12-28T21:00:00Z"), E(2, 5, "2027-01-04T21:00:00Z"), E(2, 6, null)],
    "/shows/late/next_episode": E(1, 1, "2026-12-31T08:00:00Z"), "/shows/late/seasons/1": [1, 2, 3].map(n => E(1, n, "2026-12-31T08:00:00Z")) };
  const asked = [], reply = b => ({ ok: true, status: 200, json: async () => b });
  const get = async (u, o) => { const p = new URL(u), k = decodeURIComponent(p.pathname); asked.push(k); if (o.headers.Authorization !== "Bearer good") return { ok: false, status: 401 }; return site[k] ? reply(site[k]) : { ok: false, status: k.endsWith("next_episode") ? 204 : 404 }; };   // every page is page 1 again
  const token = async stale => stale ? "good" : "tired";   // a tired token gets swapped once
  const opts = { key: "k", token, added: [{ id: "late", title: "LATE" }], useList: id => id.startsWith("ebbie") };
  const { eps, shows, picks, lists, missed, seen } = await fetchTelly(opts, "2026-12-28", get);
  assert.deepEqual(picks.map(p => [p.key, p.kind, p.ep || ""].join()).sort(), ["m:fine,film,", "m:listfilm,film,", "s:dusty,going,S1 E2", "s:ended,going,S1 E7", "s:fresh,new,", "s:listed,new,", "s:weekly,going,S2 E4"]);
  assert.deepEqual(shows.map(s => s.id).sort(), ["dusty", "ended", "late", "weekly"]); assert.equal(seen, 4); assert.deepEqual(missed, []); assert.deepEqual(lists.map(l => l.count), [3, 2, undefined]); assert.ok(!asked.some(a => /ended\/next|72/.test(a)));
  const on = d => onDay(eps, d).map(t => [t.title, t.ep, t.time].join("|"));
  assert.deepEqual(on("2026-12-31"), ["LATE|S1 E1–3|"]); assert.equal(on("2026-12-28")[0].slice(0, 12), "WEEKLY|S2 E4"); assert.equal(on("2027-01-04").length, 1);
  delete site["/users/me/lists"]; assert.deepEqual((await fetchTelly(opts, "2026-12-28", get)).missed, ["your lists"]);
  for (const [status, code] of [[401, "signin"], [403, "badkey"], [429, "busy"]]) await assert.rejects(fetchTelly(opts, "2026-12-28", async () => ({ ok: false, status }), async () => {}), e => e.code === code);
  await assert.rejects(fetchTelly(opts, "2026-12-28", async () => { throw new TypeError(); }, async () => {}), e => e.code === "blocked");
});
test("telly: spots a rewatch of something already finished", async () => {
  const { again, fetchTelly } = await import("../js/telly.js");
  const P = (seasons, reset_at = null) => ({ reset_at, seasons: seasons.map((l, i) => ({ number: i + 1, episodes: l.map((d, j) => ({ number: j + 1, completed: !!d, last_watched_at: d && d + "T20:00:00Z" })) })) });
  const at = p => { const e = again(p); return e && `S${e.season} E${e.number}`; }, o = "2024-01-01", o2 = "2024-01-09", n = "2026-12-27", n2 = "2026-12-28";
  assert.equal(at(P([[n, n2, o, o], [o2, o2]])), "S1 E3");
  assert.equal(at(P([[n, n2], [o, o2]])), "S2 E1");               // over a season break
  assert.equal(at(P([[n, o, o]])), "S1 E2");                      // only just begun again
  assert.equal(at(P([[o, o], [n, n2]])), null);                   // finished again, or watched once
  assert.equal(at(P([[o, n, null, null]])), null);                // first time through
  assert.equal(at(P([[o, o, n, o2, o2]])), null);                 // one gap filled in
  assert.equal(at(P([[n2, n2], [n, n]])), null);                  // ticked off out of order
  assert.equal(at(P([[o, o]], "2026-12-28T00:00:00Z")), "S1 E1"); // started over on Trakt
  assert.equal(at(P([])), null); assert.equal(at(null), null);
  const show = { title: "Old", status: "ended", ids: { slug: "old", trakt: 5 } }, site = { "/sync/watched/shows": [{ show, last_watched_at: n2 + "T20:00:00Z", ...P([[n, n2, o, o]]) }] };
  const { picks, missed } = await fetchTelly({ key: "k" }, "2026-12-29", async u => ({ ok: true, status: 200, json: async () => site[new URL(u).pathname] || [] }));
  assert.deepEqual(picks.map(p => [p.key, p.ep, p.again]), [["s:old", "S1 E3", true]]); assert.deepEqual(missed, []);
  // finished and on a chosen list: being rewatched, wherever they'd got to
  assert.equal(`${again(P([[o, o], [o2, o2]]), true).season}`, "1");
  const other = { title: "Listed", status: "ended", ids: { slug: "listed", trakt: 6 } }, off = { title: "Done", status: "ended", ids: { slug: "done", trakt: 7 } }, row = (show, l) => ({ show, last_watched_at: o2 + "T20:00:00Z", ...P(l) });
  const site2 = { "/sync/watched/shows": [row(other, [[o2, o, o]]), row(off, [[o, o2]])], "/users/me/lists": [{ name: "Ours", ids: { slug: "ours", trakt: 70 } }], "/users/me/lists/70/items/movie,show": [{ type: "show", show: other }] };
  const l = await fetchTelly({ key: "k", useList: () => true }, "2026-12-29", async u => ({ ok: true, status: 200, json: async () => site2[decodeURIComponent(new URL(u).pathname)] || [] }));
  assert.deepEqual(l.picks.map(p => [p.id, p.ep, p.again]), [["listed", "S1 E2", true]]);
  // Trakt going quiet after the first answer loses only what it was asked next
  const flaky = await fetchTelly({ key: "k", added: [{ id: "x", title: "X" }] }, "2026-12-29", async u => { if (/progress|next_episode/.test(u)) throw new TypeError(); return { ok: true, status: 200, json: async () => site[new URL(u).pathname] || [] }; }, async () => {});
  assert.equal(flaky.seen, 1); assert.deepEqual(flaky.missed.sort(), ["some new episodes", "what you're rewatching", "where you're up to"]);
});
test("cooking turns: lates go to one, earlies to the other, and it evens out", async () => {
  const { cooks } = await import("../js/viewing.js");
  const run = (kinds, extra = {}) => [...cooks(kinds.map((shift, i) => ({ d: i, shift, ...extra[i] }))).values()];
  assert.deepEqual(run(["late", "late", "off", "early", "early", "mid", "early"]), [0, 0, 1, 1, 1, 0, 1]);
  const plain = run(Array(14).fill("off")); assert.equal(plain.filter(Boolean).length, 7);
  const allEarly = run(Array(14).fill("early")).filter(Boolean).length; assert.ok(allEarly === 7);
  assert.deepEqual(run(["late", "early", "off"], { 0: { out: true }, 1: { not: 1 }, 2: { saved: 0 } }), [null, 0, 0]);
});
test("viewing: both phones agree, no repeats, short films on lates, Christmas films keep", async () => {
  const { week, pickFor, themes } = await import("../js/viewing.js");
  const P = (kind, i, x = {}) => ({ key: kind + i, kind, title: kind + i, mins: 90, genres: [], ...x });
  const pool = [...Array(6)].flatMap((_, i) => [P("going", i), P("new", i), P("film", i), P("film", "long" + i, { mins: 170 }), P("film", "xmas" + i, { genres: ["holiday"] })]);
  const days = [...Array(7)].map((_, i) => ({ d: "2027-01-0" + (i + 4), night: { late: i < 3, free: i > 4, themes: [] } }));
  const a = week(days, pool), b = week(days, [...pool].reverse()); assert.deepEqual([...a.values()].map(p => p.key), [...b.values()].map(p => p.key)); assert.equal(new Set([...a.values()].map(p => p.key)).size, 7);
  const many = night => [...Array(400)].map((_, i) => pickFor("x" + i, night, pool)), films = l => l.filter(p => p.kind === "film").length;
  const late = many({ late: true }), free = many({ free: true }), xmas = many({ free: true, themes: themes("2026-12-20") });
  assert.ok(late.every(p => p.mins <= 110)); assert.ok(films(free) > films(late) * 2); assert.ok(free.filter(p => p.key.includes("xmas")).length < 25); assert.ok(xmas.filter(p => p.key.includes("xmas")).length > 80);
  assert.equal(week([{ ...days[0], saved: { key: "film3", kind: "film" } }], pool).get(days[0].d).title, "film3"); assert.equal(week(days, []).get(days[0].d), null);
});

test("viewing: picks are written down, put back when asked, and only replaced when turned down", async () => {
  const { settle } = await import("../js/viewing.js");
  const P = (kind, t) => ({ key: kind + t, kind, title: t, mins: 90, genres: [] }), pool = ["Mayday", "B", "C", "D", "E"].map(t => P("going", t)).concat(["Oliver!", "Babe", "X"].map(t => P("film", t)));
  const nights = saved => [...Array(7)].map((_, i) => ({ d: "2026-12-" + (24 + i), night: {}, saved: saved?.["2026-12-" + (24 + i)], t: 5 })), now = "2026-12-26";
  const wanted = { at: 10, days: { "2026-12-26": "Mayday", "2026-12-27": "Oliver", "2026-12-24": "X" } };
  const got = Object.fromEntries(settle(nights({ "2026-12-26": P("going", "B"), "2026-12-28": P("film", "Babe") }), pool, now, { wanted, whole: true }));
  assert.equal(got["2026-12-26"].title, "Mayday"); assert.equal(got["2026-12-27"].title, "Oliver!"); assert.deepEqual(Object.keys(got).sort(), ["2026-12-26", "2026-12-27", "2026-12-29", "2026-12-30"]);
  const all = Object.fromEntries(nights().map(n => [n.d, P("film", "Gone")])), late = settle(nights(all), pool, now, { gone: p => p.title === "Gone" }).map(([d]) => d);
  assert.deepEqual(late, ["2026-12-26", "2026-12-27", "2026-12-28", "2026-12-29", "2026-12-30"]);   // turned down since
  assert.deepEqual(settle(nights(all), pool, now, { whole: true }), []); assert.deepEqual(settle(nights(), [], now, { whole: true }), []);
  assert.ok(!settle(nights(), pool, now, { wanted: { at: 10, days: { "2026-12-27": "Nope" } } }).some(([d]) => d === "2026-12-27"));
});
