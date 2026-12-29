// Something to watch each night. Worked out from the date, so both phones agree without having to save anything; only a re-roll is saved.
import { fromIso } from "./util.js";
const mix = s => { let h = 2166136261; for (const c of s) h = Math.imul(h ^ c.codePointAt(0), 16777619); h = Math.imul(h ^ h >>> 16, 2246822507); h = Math.imul(h ^ h >>> 13, 3266489909); return ((h ^ h >>> 16) >>> 0) / 4294967296; };
export const LATE_FILM = 110;

// night: { late, free, themes: [genre] }. Films suit nights with time for them, an episode suits the rest.
const share = n => n.late ? { going: 6, new: 3, film: 1 } : n.free ? { going: 3, new: 1.5, film: 5.5 } : { going: 5.500, new: 2.500, film: 2 };
export function weigh(p, night) {
  if (p.kind === "film" && night.late && (p.mins || 120) > LATE_FILM) return 0;
  const g = p.genres || [];
  if (night.themes?.some(t => g.includes(t))) return 6;
  return g.includes("holiday") ? .05 : p.w || 1;   // Christmas films keep for Christmas
}
export function pickFor(d, night, pool, taken = new Set(), rnd) {
  const u = k => Math.max(1e-9, rnd ? rnd() : mix(d + "|" + k)), kinds = share(night);
  const best = (list, w, k) => list.map(x => [-Math.log(u(k(x))) / w(x), x]).sort((a, b) => a[0] - b[0])[0]?.[1];
  let can = pool.filter(p => !taken.has(p.key) && weigh(p, night) > 0);
  if (!can.length) can = pool.filter(p => weigh(p, night) > 0);
  const kind = best(Object.keys(kinds).filter(k => can.some(p => p.kind === k)), k => kinds[k], k => k);
  return kind ? best(can.filter(p => p.kind === kind), p => weigh(p, night), p => p.key) : null;
}
export function themes(d) {
  const md = d.slice(5);
  return md >= "12-01" && md <= "12-26" ? ["holiday"] : md >= "10-24" && md <= "10-31" ? ["horror"] : md === "02-14" ? ["romance"] : [];
}
// days: [{ d, night, saved }] in order. Nothing comes up twice in a week if it can be helped.
export function week(days, pool) {
  const taken = new Set(days.map(x => x.saved?.key).filter(Boolean)), by = new Map(pool.map(p => [p.key, p]));
  return new Map(days.map(({ d, night, saved }) => {
    const p = saved ? by.get(saved.key) || saved : pickFor(d, night, pool, taken);
    if (p) taken.add(p.key);
    return [d, p];
  }));
}

// What to write down so the nights stay put. nights: [{ d, night, saved, t }], t being when it was saved. pool: everything on offer.
// wanted: { at, days: { date: title } } puts particular things back, over anything saved before `at`. whole: Trakt gave us everything it was asked for.
// gone: picks they've since said no to. Being missing from the pool isn't enough to lose a night: Trakt leaves things out.
export function settle(nights, pool, now, { wanted, whole, gone = () => false } = {}) {
  const plain = t => String(t).toLowerCase().replace(/[^a-z0-9]/g, ""), put = new Map(), waiting = new Set();
  if (!pool.length) return [];
  for (const { d, saved, t } of nights) {
    const title = wanted?.days?.[d]; if (!title || d < now || (saved && t >= wanted.at)) continue;
    const p = pool.find(p => plain(p.title) === plain(title));
    if (p) put.set(d, p); else if (!whole) waiting.add(d);
  }
  const days = nights.map(n => ({ ...n, saved: put.get(n.d) || (n.saved && !gone(n.saved) ? n.saved : null) }));
  const out = week(days, pool);
  return days.filter(n => n.d >= now && !waiting.has(n.d) && (put.has(n.d) || !n.saved) && out.get(n.d)).map(n => [n.d, out.get(n.d)]);
}

/* ---------- whose turn it is to cook ---------- */
// cooks: [a, b], where b works the shifts. days: [{ d, shift: late|early|mid|off|undefined, out, saved: 0|1, not: 0|1 }] in order.
// a cooks when b is on a late, b cooks when b finishes early (unless b has already done more), and the other nights even things up.
export function cooks(days) {
  let ahead = 0, last = 1; const out = new Map();
  for (const x of days) {
    if (x.out) { out.set(x.d, null); continue; }
    const fair = ahead > 0 ? 1 : ahead < 0 ? 0 : 1 - last;
    const who = x.saved ?? (x.not != null ? 1 - x.not : x.shift === "late" ? 0 : x.shift === "early" && ahead > -1 ? 1 : fair);
    ahead += who ? -1 : 1; last = who; out.set(x.d, who);
  }
  return out;
}
export const freeNight = (d, shift, bank) => [5, 6].includes(fromIso(d).getDay()) || shift === "off" || bank;
