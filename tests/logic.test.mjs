import test from "node:test"; import assert from "node:assert/strict";
import { merge, prune } from "../js/merge.js"; import { deal, avoids } from "../js/planner.js";
import { shiftOn, shopDays } from "../js/rota.js"; import { build, isTicked, parts } from "../js/shopping.js"; import { findUrl, monday, weekDays, tidy, amountText } from "../js/util.js";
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
