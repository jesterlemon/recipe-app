// Picks dinners: random, but leaning towards a well-balanced week.
export const avoids = (r, avoid = []) => avoid.filter(a => {
  const text = [...(r.contains || []), ...r.ingredients.map(i => i.item)].join(" | ").toLowerCase();
  return a.match.some(m => text.includes(m.toLowerCase()));
});
const clamp = x => Math.max(0, Math.min(1, x));

export function score(week, { favs = new Set(), recent = new Set(), weekend = [], shifts = [] } = {}) {
  const got = week.filter(Boolean);
  if (!got.length) return 0;
  const mean = f => got.reduce((s, r) => s + (r.nutrition?.[f] || 0), 0) / got.length;
  let s = got.length * 20;
  s += 12 * clamp(mean("protein") / 28) + 14 * clamp(mean("veg") / 2.5) + 12 * clamp(mean("fibre") / 10);
  s -= 10 * clamp((mean("satfat") - 7) / 8) + 8 * clamp((mean("salt") - 2) / 2);
  const kcal = mean("kcal");
  s -= 10 * clamp((kcal - 750) / 300) + 6 * clamp((400 - kcal) / 200);
  const count = {};
  got.forEach(r => count[r.protein] = (count[r.protein] || 0) + 1);
  s += 5 * Math.min(2, count.fish || 0) + 4 * Math.min(2, (count.pulses || 0) + (count.veg || 0));
  s -= 5 * Math.max(0, (count["red meat"] || 0) - 2);
  week.forEach((r, i) => {
    if (!r) return;
    if (i && week[i - 1] && week[i - 1].protein === r.protein) s -= 3;
    if (favs.has(r.id)) s += 2;
    if (recent.has(r.id)) s -= 5;
    if (shifts[i] === "late") s -= 12 * clamp((r.minutes - 30) / 30);
    else if (!weekend[i] && !["off", "early"].includes(shifts[i]) && r.minutes > 45) s -= 3;
  });
  const seen = new Set();
  got.forEach(r => { if (seen.has(r.id)) s -= 8; seen.add(r.id); });
  return s;
}

// slots: [{date, fixed: recipe|null, open: bool, was: id of the dinner being shuffled away}] ; returns recipe|null for each slot
export function deal(slots, pool, opts = {}, rnd = Math.random, tries = 600) {
  const open = slots.filter(s => s.open).length;
  if (!open || !pool.length) return slots.map(s => s.fixed || null);
  const cap = pool.length >= open ? 1 : 2, results = new Map();
  for (let n = 0; n < tries; n++) {
    const used = {}, week = slots.map(s => s.fixed || null);
    week.forEach(r => r && (used[r.id] = (used[r.id] || 0) + 1));
    const order = slots.map((_, i) => i).filter(i => slots[i].open), late = i => opts.shifts?.[i] === "late" ? 0 : 1;
    for (let i = order.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [order[i], order[j]] = [order[j], order[i]]; }
    order.sort((a, b) => late(a) - late(b));
    for (const i of order) {
      let can = pool.filter(r => (used[r.id] || 0) < cap && week[i - 1]?.id !== r.id && week[i + 1]?.id !== r.id);
      if (!can.length) can = pool.filter(r => (used[r.id] || 0) < 2 && week[i - 1]?.id !== r.id && week[i + 1]?.id !== r.id);
      if (!can.length) continue;
      // a late shift gets a quick tea whenever there's one left to give
      const quick = opts.shifts?.[i] === "late" ? can.filter(r => r.minutes <= 30) : [];
      if (quick.length) can = quick;
      // shuffling should change the dinner, if there's anything to change it to
      const other = can.filter(r => r.id !== slots[i].was);
      if (other.length) can = other;
      const r = can[Math.floor(rnd() * can.length)];
      week[i] = r; used[r.id] = (used[r.id] || 0) + 1;
    }
    results.set(week.map(r => r?.id).join(), [score(week, opts), week]);
  }
  // any of the best few different weeks will do. With one day open there are only a handful, so take from the better half
  const best = [...results.values()].sort((a, b) => b[0] - a[0]);
  return best[Math.floor(rnd() * Math.min(Math.ceil(best.length / 2), Math.ceil(tries * .04)))][1];
}
