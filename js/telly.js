// New episodes of the shows you've been watching, read from a public Trakt profile. Only the app's ID is needed, no sign-in.
import { iso, addDays } from "./util.js";
const API = "https://api.trakt.tv";
const OVER = ["ended", "canceled", "cancelled"];
const oops = code => Object.assign(new Error(code), { code });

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

const asker = (key, get, wait) => async (path, tries = 4) => {
  let res; try { res = await get(API + path, { headers: { "Content-Type": "application/json", "trakt-api-version": "2", "trakt-api-key": key } }); } catch { throw oops("blocked"); }
  if (res.status === 204) return null;
  if (res.ok) return res.json();
  if (res.status === 429 && tries > 1) { await wait(15000); return asker(key, get, wait)(path, tries - 1); }
  throw oops({ 401: "private", 403: "badkey", 404: "missing", 429: "busy" }[res.status] || "trouble");
};
const sleep = ms => new Promise(r => setTimeout(r, ms));
const each = async (list, f) => { const q = [...list], work = async () => { while (q.length) try { await f(q.shift()); } catch (e) { if (e.code !== "missing") { q.length = 0; throw e; } } }; await Promise.all([work(), work(), work(), work()]); };

export async function searchShows(key, text, get = fetch) {
  const got = await asker(key, get, sleep)(`/search/show?query=${encodeURIComponent(text)}&limit=6`) || [];
  return got.filter(x => x.show?.ids?.slug).map(x => ({ id: x.show.ids.slug, title: x.show.title, year: x.show.year }));
}

// What tonight's suggestion can be: shows on the go (with the next episode to watch), then the films and shows on the watchlist.
const aired = (x, today) => { const t = x?.released || x?.first_aired; return !!t && iso(new Date(t)) <= today; };
export async function fetchPicks(ask, me, today, added = []) {
  const since = Date.parse(addDays(today, -90)), going = new Map();
  const note = h => {
    const s = h.show, e = h.episode; if (!s?.ids?.trakt || !(e?.season > 0)) return;
    const at = Date.parse(h.watched_at) || 0, was = going.get(s.ids.trakt);
    if (!was || at > was.at || (at === was.at && (e.season - was.s || e.number - was.e) > 0)) going.set(s.ids.trakt, { id: String(s.ids.slug || s.ids.trakt), trakt: s.ids.trakt, title: s.title, at, s: e.season, e: e.number });
  };
  for (let page = 1, last = ""; page <= 8; page++) {
    const got = await ask(`${me}/history/shows?page=${page}&limit=250`) || [], mark = String(got[0]?.id ?? "");
    if (!got.length || mark === last) break; last = mark;
    got.filter(h => Date.parse(h.watched_at) >= since).forEach(note);
    if (Date.parse(got.at(-1).watched_at) < since) break;
  }
  // shows added by hand count as on the go, however long ago the last one was
  await each(added.filter(a => ![...going.values()].some(g => g.id === a.id)), async a => {
    const s = await ask(`/shows/${a.id}?extended=full`); if (!s?.ids?.trakt) return;
    const h = await ask(`${me}/history/shows/${s.ids.trakt}?page=1&limit=20`) || [];
    h.forEach(x => note({ ...x, show: s }));
    if (!going.has(s.ids.trakt)) going.set(s.ids.trakt, { id: a.id, trakt: s.ids.trakt, title: s.title, at: 0, s: 1, e: 0 });
  });
  const picks = [];
  await each([...going.values()].sort((a, b) => b.at - a.at).slice(0, 40), async g => {
    const seasons = (await ask(`/shows/${g.id}/seasons?extended=full`) || []).filter(x => x.number > 0 && x.aired_episodes > 0).sort((a, b) => a.number - b.number);
    const now = seasons.find(x => x.number === g.s), next = now && g.e < now.aired_episodes ? { s: g.s, e: g.e + 1 } : seasons.find(x => x.number > g.s) && { s: seasons.find(x => x.number > g.s).number, e: 1 };
    if (next) picks.push({ key: "s:" + g.id, kind: "going", id: g.id, title: g.title, ep: `S${next.s} E${next.e}` });
  });
  picks.sort((a, b) => a.key.localeCompare(b.key));
  const have = new Set(picks.map(p => p.key));
  for (const [type, one, kind] of [["movies", "movie", "film"], ["shows", "show", "new"]]) for (let page = 1, seen = 0; page <= 12; page++) {
    const got = await ask(`${me}/watchlist/${type}?extended=full&page=${page}&limit=250`) || [], n = have.size;
    for (const row of got) {
      const x = row[one], id = x?.ids?.slug && String(x.ids.slug), key = (one === "movie" ? "m:" : "s:") + id;
      if (!id || have.has(key)) continue; have.add(key); seen++;
      if (aired(x, today) && !(one === "show" && [...going.values()].some(g => g.id === id))) picks.push({ key, kind, id, title: x.title, year: x.year, mins: x.runtime || 0, genres: (x.genres || []).filter(g => ["holiday", "horror", "romance"].includes(g)) });
    }
    if (!got.length || have.size === n) break;
  }
  return picks;
}

// Trakt's list of watched shows has gaps, so it's topped up from the bare list of IDs and, when `deep`, the whole viewing history.
// known: what earlier visits learned, trakt id -> [slug, title, is it over]. added: shows they put in by hand.
export async function fetchTelly({ user, key, known = {}, added = [], deep = true }, today, get = fetch, wait = sleep) {
  const ask = asker(key, get, wait), me = `/users/${encodeURIComponent(user)}`, rows = [], ids = new Set(Object.keys(known));
  known = { ...known };
  const learn = s => { if (s?.ids?.trakt && s.status) known[s.ids.trakt] = [String(s.ids.slug || s.ids.trakt), s.title, OVER.includes(s.status)]; };
  for (let page = 1, seen = 0; page <= 12; page++) {
    const got = await ask(`${me}/watched/shows?extended=full&page=${page}&limit=250`) || [];
    rows.push(...got); const n = new Set(rows.map(r => r.show?.ids?.trakt)).size;
    if (!got.length || n === seen) break; seen = n;
  }
  rows.forEach(r => { if (r.show?.ids?.trakt) ids.add(String(r.show.ids.trakt)); learn(r.show); });
  try { Object.keys(await ask(`${me}/watched/shows?extended=min`) || {}).filter(k => /^\d+$/.test(k)).forEach(k => { if (+k > 0) ids.add(k); }); } catch {}
  let walked = false;
  if (deep) try {
    for (let page = 1, last = ""; page <= 80; page++) {
      const got = await ask(`${me}/history/shows?page=${page}&limit=250`) || [], mark = String(got[0]?.id ?? "");
      if (!got.length || mark === last) break; last = mark;
      got.forEach(h => { if (h.show?.ids?.trakt) ids.add(String(h.show.ids.trakt)); });
    }
    walked = true;
  } catch {}
  // a plain list of IDs could hold numbers that aren't shows, which Trakt answers with "not found"
  await each([...ids].filter(id => !known[id]).slice(0, 700), async id => learn(await ask(`/shows/${id}?extended=full`)));
  const shows = new Map(added.map(a => [a.id, { ...a, added: true }]));
  for (const [slug, title, over] of Object.values(known)) if (!over && !shows.has(slug)) shows.set(slug, { id: slug, title });
  const eps = [], to = addDays(today, 14);
  await each(shows.values(), async s => {
    const next = await ask(`/shows/${s.id}/next_episode?extended=full`);
    if (!next?.first_aired || iso(new Date(next.first_aired)) > to) return;
    const season = await ask(`/shows/${s.id}/seasons/${next.season}?extended=full`) || [];
    eps.push(...airing(s, season.length ? season : [next], addDays(today, -7), to));
  });
  let picks; try { picks = await fetchPicks(ask, me, today, added); } catch {}
  return { eps, picks, shows: [...shows.values()], known, seen: Object.keys(known).length, walked };
}
