// Splits a week's shopping into one or two trips on good days, each buying for the dinners that follow it.
import { build, isTicked } from "./shopping.js";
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
export function split(meals, trips, today) {
  const names = ["past", "sooner", ...trips], bags = Object.fromEntries(names.map(n => [n, []])), dates = Object.fromEntries(names.map(n => [n, new Set()]));
  const cupboard = new Set(build(meals).filter(l => l.staple).map(l => l.key));
  for (const m of meals) {
    const when = !m.date ? trips[0] || "sooner" : m.date < today ? "past" : tripFor(trips, m.date) || "sooner";
    if (m.date) dates[when].add(m.date);
    const put = (n, keep) => { const ingredients = m.recipe.ingredients.filter(keep); if (ingredients.length) bags[n].push({ ...m, recipe: { ...m.recipe, ingredients } }); };
    if (trips.indexOf(when) > 0) { put(trips[0], i => KEEPS.includes(i.aisle)); put(when, i => !KEEPS.includes(i.aisle)); } else put(when, () => true);
  }
  const sofar = {};
  return names.map(n => ({ when: n, dates: [...dates[n]].sort(), lines: build(bags[n]).filter(l => !cupboard.has(l.key)).map(l => {
    const before = sofar[l.key], upto = { ...before };
    for (const u in l.sums) upto[u] = (upto[u] || 0) + l.sums[u];
    sofar[l.key] = upto;
    const last = l.aisle === "Meat and fish" && trips.includes(n) ? bags[n].filter(m => m.date && m.recipe.ingredients.some(i => build([{ recipe: { ...m.recipe, ingredients: [i] }, serves: 1 }])[0].key === l.key)).map(m => m.date).sort().at(-1) : null;
    return { ...l, before: before || null, upto, freeze: last && gap(n, last) >= 3 ? last : null };
  }) })).filter(b => b.lines.length);
}
export const got = (line, tick) => isTicked({ sums: line.upto }, tick);
