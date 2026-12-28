// New episodes of the shows you've been watching, read from a public Trakt profile. Only the app's ID is needed, no sign-in.
import { iso, addDays } from "./util.js";
const API = "https://api.trakt.tv";
const oops = code => Object.assign(new Error(code), { code });

// the shows worth asking about: anything watched that could still come back, latest first
export function watching(rows) {
  const seen = new Map();
  for (const w of rows) {
    const id = w.show?.ids?.slug || w.show?.ids?.trakt;
    if (id && !["ended", "canceled", "cancelled"].includes(w.show.status)) seen.set(String(id), { id: String(id), title: w.show.title, last: w.last_watched_at || "", sure: !!w.show.status });
  }
  return [...seen.values()].sort((a, b) => b.last.localeCompare(a.last)).slice(0, 250);
}
// Trakt's times are UTC. The phone's own clock turns a Sunday night in New York into a Monday here.
export const airing = (show, eps, from, to) => eps.filter(e => e.season > 0 && e.first_aired).map(e => {
  const t = new Date(e.first_aired); return { id: show.id, title: show.title, s: e.season, e: e.number, at: t.getTime(), d: iso(t) };
}).filter(e => e.d >= from && e.d <= to);

// one line per show for a day, "S2 E1-3" when several land together
export function onDay(eps, d, hidden = () => false) {
  const by = new Map();
  for (const x of [...eps].sort((a, b) => a.at - b.at || a.s - b.s || a.e - b.e)) if (x.d === d && !hidden(x.id)) by.set(x.id, [...(by.get(x.id) || []), x]);
  return [...by.values()].map(l => {
    const a = l[0], z = l.at(-1), t = new Date(a.at), h = t.getHours(), m = t.getMinutes();
    return { id: a.id, title: a.title, ep: `S${a.s} E${a.e}${l.length < 2 ? "" : z.s === a.s ? `–${z.e}` : ` to S${z.s} E${z.e}`}`,
      time: h >= 17 ? `${h - 12}${m ? ":" + String(m).padStart(2, "0") : ""}pm` : "" };   // only evening times mean much; the rest are out before tea
  });
}

export async function fetchTelly({ user, key }, today, get = fetch) {
  const ask = async path => {
    let res; try { res = await get(API + path, { headers: { "Content-Type": "application/json", "trakt-api-version": "2", "trakt-api-key": key } }); } catch { throw oops("blocked"); }
    if (res.status === 204) return null;
    if (res.ok) return res.json();
    throw oops({ 401: "private", 403: "badkey", 404: "missing", 429: "busy" }[res.status] || "trouble");
  };
  const rows = [];
  for (let page = 1, seen = 0; page <= 12; page++) {
    const got = await ask(`/users/${encodeURIComponent(user)}/watched/shows?extended=full&page=${page}&limit=250`) || [];
    rows.push(...got); const n = new Set(rows.map(r => r.show?.ids?.trakt)).size;
    if (!got.length || n === seen) break; seen = n;
  }
  const shows = watching(rows), queue = [...shows], eps = [], to = addDays(today, 14), live = new Set();
  const work = async () => {
    for (let s; (s = queue.shift());) try {
      const next = await ask(`/shows/${s.id}/next_episode?extended=full`);
      if (next) live.add(s.id);
      if (!next?.first_aired || iso(new Date(next.first_aired)) > to) continue;
      const season = await ask(`/shows/${s.id}/seasons/${next.season}?extended=full`) || [];
      eps.push(...airing(s, season.length ? season : [next], addDays(today, -7), to));
    } catch (e) { if (e.code !== "missing") { queue.length = 0; throw e; } }
  };
  await Promise.all([work(), work(), work()]);
  return { eps, shows: shows.filter(s => s.sure || live.has(s.id)).map(({ id, title }) => ({ id, title })) };
}
