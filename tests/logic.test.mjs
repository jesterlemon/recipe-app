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
test("telly: right shows even when Trakt's list has gaps, UK days, lines and faults", async () => {
  const { fetchTelly, onDay } = await import("../js/telly.js");
  const S = (n, slug, status) => ({ title: slug.toUpperCase(), status, ids: { slug, trakt: n } }), bare = ({ status, ...s }) => s;
  const weekly = S(1, "weekly", "returning series"), done = S(2, "done", "ended"), gap = S(3, "gap", "returning series"), old = S(4, "old", "returning series"), ghost = S(5, "ghost", "canceled");
  const E = (season, number, first_aired) => ({ season, number, first_aired }), asked = [];
  const site = { "/shows/weekly/next_episode": E(2, 4, "2026-12-28T21:00:00Z"), "/shows/weekly/seasons/2": [E(2, 3, "2026-12-01T21:00:00Z"), E(2, 4, "2026-12-28T21:00:00Z"), E(2, 5, "2027-01-04T21:00:00Z"), E(2, 6, null)],
    "/shows/gap/next_episode": E(1, 1, "2026-12-31T08:00:00Z"), "/shows/gap/seasons/1": [1, 2, 3].map(n => E(1, n, "2026-12-31T08:00:00Z")), "/shows/3": gap, "/shows/4": old, "/shows/5": ghost };
  const reply = b => ({ ok: true, status: 200, json: async () => b });
  const get = async u => { const p = new URL(u), k = p.pathname, page = p.searchParams.get("page"); asked.push(k);
    if (k === "/users/u/watched/shows") return reply(p.searchParams.get("extended") === "min" ? { 1: {}, 4: {}, 99: {} } : [weekly, done].map(show => ({ show })));   // the same page again and again
    if (k === "/users/u/history/shows") return reply(page === "1" ? [{ id: 9, show: bare(gap) }] : page === "2" ? [{ id: 8, show: bare(ghost) }] : []);
    return site[k] ? reply(site[k]) : { ok: false, status: k.endsWith("next_episode") ? 204 : 404 }; };
  const got = await fetchTelly({ user: "u", key: "k", added: [{ id: "mine", title: "Mine" }] }, "2026-12-28", get), { eps, shows, known } = got;
  assert.deepEqual(shows.map(s => s.id).sort(), ["gap", "mine", "old", "weekly"]); assert.ok(got.walked && !asked.some(a => /done|ghost/.test(a)));
  const on = d => onDay(eps, d).map(t => [t.title, t.ep, t.time].join("|"));
  assert.deepEqual(on("2026-12-31"), ["GAP|S1 E1–3|"]); assert.equal(on("2026-12-28")[0].slice(0, 12), "WEEKLY|S2 E4"); assert.equal(on("2027-01-04").length, 1); assert.deepEqual(onDay(eps, "2026-12-31", id => id === "gap"), []);
  asked.length = 0; const again = await fetchTelly({ user: "u", key: "k", known, deep: false }, "2026-12-28", get); assert.equal(again.shows.length, 3); assert.ok(!asked.includes("/shows/3") && asked.filter(a => a.includes("history")).length <= 3);
  for (const [status, code] of [[401, "private"], [403, "badkey"], [429, "busy"]]) await assert.rejects(fetchTelly({ user: "u", key: "k" }, "2026-12-28", async () => ({ ok: false, status }), async () => {}), e => e.code === code);
  await assert.rejects(fetchTelly({ user: "u", key: "k" }, "2026-12-28", async () => { throw new TypeError(); }), e => e.code === "blocked");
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
test("viewing: next episode to watch, finished shows left out, unreleased films left out", async () => {
  const { fetchPicks } = await import("../js/telly.js");
  const S = (n, slug, x) => ({ title: slug, ids: { trakt: n, slug }, first_aired: "2020-01-01T00:00:00Z", ...x }), H = (id, show, season, number, watched_at = "2026-12-20T20:00:00Z") => ({ id, show, episode: { season, number }, watched_at });
  const site = { "/u/history/shows": [H(3, S(1, "mid"), 1, 4), H(2, S(1, "mid"), 1, 3), H(1, S(2, "edge"), 1, 8), H(0, S(3, "over"), 2, 6), H(5, S(4, "stale"), 1, 1, "2026-01-01T00:00:00Z")],
    "/shows/mid/seasons": [{ number: 1, aired_episodes: 8 }], "/shows/edge/seasons": [{ number: 0, aired_episodes: 3 }, { number: 1, aired_episodes: 8 }, { number: 2, aired_episodes: 1 }], "/shows/over/seasons": [{ number: 2, aired_episodes: 6 }], "/shows/hand/seasons": [{ number: 1, aired_episodes: 5 }], "/shows/hand": S(9, "hand"),
    "/u/watchlist/movies": [{ movie: { title: "Out", ids: { slug: "out" }, released: "2020-01-01", runtime: 100 } }, { movie: { title: "Not yet", ids: { slug: "notyet" }, released: "2028-01-01" } }], "/u/watchlist/shows": [{ show: S(1, "mid") }, { show: S(7, "fresh") }] };
  const got = await fetchPicks(async p => site[p.split("?")[0]] ?? null, "/u", "2026-12-28", [{ id: "hand" }]);
  assert.deepEqual(got.map(p => [p.key, p.kind, p.ep || ""].join()), ["s:edge,going,S2 E1", "s:hand,going,S1 E1", "s:mid,going,S1 E5", "m:out,film,", "s:fresh,new,"]);
});
