// Splits a week's shopping into one or two trips on good days, each buying for the dinners that follow it.
import { build, isTicked, itemKey } from "./shopping.js";
const gap = (a, b) => Math.round((Date.parse(b + "T12:00Z") - Date.parse(a + "T12:00Z")) / 864e5);
const KEEPS = ["Tins, jars and dry", "Frozen", "Anything else"];
export const tripFor = (trips, date) => trips.filter(t => t <= date).at(-1);

// good: days with time to shop, dates: days with a dinner still to come
export function pickTrips(good, dates, isOff = () => false) {
  if (!good.length || !dates.length) return [];
  const sets = good.flatMap((a, i) => [[a], ...good.slice(i + 1).map(b => [a, b])]);
  const cost = set => set.length * 3 + (set[1] && gap(...set) < 2 ? 3 : 0) - set.filter(isOff).length * .5 +
    dates.reduce((s, d) => { const t = tripFor(set, d); return s + (t ? [0, 0, .5, 2, 5, 9, 14, 20, 27][gap(t, d)] ?? 40 : 15); }, 0);
  const useful = sets.filter(s => s.every(t => dates.some(d => tripFor(s, d) === t)));
  return useful.map(s => [cost(s), s]).sort((a, b) => a[0] - b[0])[0]?.[1] || [];
}

// meals: [{recipe, serves, date?}] -> [{when: "past" | "sooner" | date, dates, lines}]. A line's `upto` is what must have been
// bought by the end of that trip, so one tick per item still works for the whole week, even if the trips move.
// need: keys of cupboard things that turned out not to be there. Each is bought once, for all the dinners left, on the first trip that needs it.
export function split(meals, trips, today, need = new Set()) {
  const names = ["past", "sooner", ...trips], bags = Object.fromEntries(names.map(n => [n, []])), dates = Object.fromEntries(names.map(n => [n, new Set()]));
  const cupboard = new Set(build(meals).filter(l => l.staple).map(l => l.key));
  const whenFor = m => !m.date ? trips[0] || "sooner" : m.date < today ? "past" : tripFor(trips, m.date) || "sooner";
  const buy = {}, isNeeded = i => { const k = itemKey(i.item); return cupboard.has(k) && need.has(k); };
  for (const m of meals) for (const i of m.recipe.ingredients.filter(isNeeded)) {
    const k = itemKey(i.item), n = names.indexOf(whenFor(m)); if (n) buy[k] = Math.min(buy[k] ?? 99, n);
  }
  for (const m of meals) {
    const when = whenFor(m);
    if (m.date) dates[when].add(m.date);
    const put = (n, keep) => { const ingredients = m.recipe.ingredients.filter(i => isNeeded(i) ? when !== "past" && names[buy[itemKey(i.item)]] === n : keep(i)); if (ingredients.length) bags[n].push({ ...m, recipe: { ...m.recipe, ingredients } }); };
    if (trips.indexOf(when) > 0) { put(trips[0], i => KEEPS.includes(i.aisle)); put(when, i => !KEEPS.includes(i.aisle)); } else put(when, () => true);
    if (when !== "past") for (const n of names.slice(1)) if (n !== when && !(trips.indexOf(when) > 0 && n === trips[0])) put(n, () => false);
  }
  const sofar = {};
  return names.map(n => ({ when: n, dates: [...dates[n]].sort(), lines: build(bags[n]).filter(l => !cupboard.has(l.key) || need.has(l.key)).map(l => {
    const before = sofar[l.key], upto = { ...before };
    for (const u in l.sums) upto[u] = (upto[u] || 0) + l.sums[u];
    sofar[l.key] = upto;
    const last = l.aisle === "Meat and fish" && trips.includes(n) ? bags[n].filter(m => m.date && m.recipe.ingredients.some(i => build([{ recipe: { ...m.recipe, ingredients: [i] }, serves: 1 }])[0].key === l.key)).map(m => m.date).sort().at(-1) : null;
    const uses = bags[n].flatMap(m => build([m]).filter(x => x.key === l.key).map(x => ({ at: m.at, sums: x.sums })));
    return { ...l, uses, before: before || null, upto, freeze: last && gap(n, last) >= 3 ? last : null };
  }) })).filter(b => b.lines.length);
}
export const got = (line, tick) => isTicked({ sums: line.upto }, tick);
