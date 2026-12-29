// New episodes of the shows you've been watching, and what to suggest of an evening, read from Trakt once signed in. It only ever reads.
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

// token: async stale => access token (stale: one that was just turned down). Left out, only searching works.
const asker = (key, get, wait, token) => async (path, tries = 4, stale) => {
  const at = token ? await token(stale) : null;
  let res; try { res = await get(API + path, { headers: { "Content-Type": "application/json", "trakt-api-version": "2", "trakt-api-key": key, ...(at ? { Authorization: "Bearer " + at } : {}) } }); }
  catch { if (tries < 3) throw oops("blocked"); await wait(tries > 3 ? 2000 : 10000); return asker(key, get, wait, token)(path, tries - 1, stale); }   // a refusal for asking too fast can look like no answer at all
  if (res.status === 204) return null;
  if (res.ok) return res.json();
  if (res.status === 429 && tries > 1) { await wait(15000); return asker(key, get, wait, token)(path, tries - 1); }
  if (res.status === 401 && at && !stale) return asker(key, get, wait, token)(path, tries, at);
  throw oops({ 401: "signin", 403: "badkey", 404: "missing", 429: "busy" }[res.status] || "trouble");
};
const sleep = ms => new Promise(r => setTimeout(r, ms));
const each = async (list, f) => { const q = [...list], work = async () => { while (q.length) try { await f(q.shift()); } catch (e) { if (e.code !== "missing") { q.length = 0; throw e; } } }; await Promise.all([work(), work(), work(), work()]); };

export async function searchShows(key, text, get = fetch) {
  const got = await asker(key, get, sleep)(`/search/show?query=${encodeURIComponent(text)}&limit=6`) || [];
  return got.filter(x => x.show?.ids?.slug).map(x => ({ id: x.show.ids.slug, title: x.show.title, year: x.show.year }));
}

const slugOf = x => String(x.ids.slug || x.ids.trakt), out = (t, today) => !!t && iso(new Date(t)) <= today;
// every page of a list. Trakt may give fewer than asked for, or the same page again, so stop when nothing new turns up.
async function pages(ask, path, id) {
  const rows = new Map();
  for (let page = 1; page <= 40; page++) {
    const got = await ask(`${path}${path.includes("?") ? "&" : "?"}page=${page}&limit=250`) || [], was = rows.size;
    got.forEach(r => { const k = id(r); if (k != null && !rows.has(k)) rows.set(k, r); });
    if (!got.length || rows.size === was) break;
  }
  return [...rows.values()];
}

// Part-way through watching something again? Trakt still calls it finished, but keeps when each episode was last seen: the next one was seen
// longer ago than the one just watched. Gives that next episode, or null. p: { reset_at, seasons: [{ number, episodes: [{ number, last_watched_at }] }] }, with or without the unseen ones.
// sure: we've been told they're rewatching it, so take the episode after the newest one, or the start if that was the last.
export function again(p, sure) {
  const eps = (p?.seasons || []).filter(s => s.number > 0).flatMap(s => (s.episodes || []).map(e => ({ season: s.number, number: e.number, t: e.completed !== false && Date.parse(e.last_watched_at) || 0 }))).sort((a, b) => a.season - b.season || a.number - b.number);
  const newest = Math.max(0, ...eps.map(e => e.t)), i = eps.findLastIndex(e => e.t === newest), next = eps[i + 1];
  if (!newest) return null;
  if (Date.parse(p.reset_at) > newest) return eps[0];   // told Trakt they're starting over, but not begun yet
  if (sure) return next || eps[0];
  if (!next?.t || (next.season === eps[i].season && next.number !== eps[i].number + 1) || newest - next.t < 7 * 864e5) return null;   // the end, somewhere new, or episodes ticked off out of order
  return i === 0 || eps[i].number === 1 || eps[i - 1].t > next.t ? next : null;   // one old episode on its own is filling a gap
}

// added: shows put in by hand. useList: (slug, name) => whether that personal list counts for suggestions.
export async function fetchTelly({ key, token, added = [], useList = () => false }, today, get = fetch, wait = sleep) {
  const ask = asker(key, get, wait, token), missed = [];
  const soft = async (what, f, none) => { try { return await f(); } catch (e) { if (["signin", "badkey"].includes(e.code)) throw e; if (!missed.includes(what)) missed.push(what); return none; } };
  const showId = r => r.show?.ids?.trakt, any = r => r.movie ? "m" + r.movie.ids?.trakt : r.show && r.type !== "season" && r.type !== "episode" ? "s" + r.show.ids?.trakt : null;

  // If this first one works then Trakt is there and we're allowed in, so nothing after it may spoil the rest.
  const watched = await pages(ask, "/sync/watched/shows?extended=full", showId);
  const [upNext, films, wishes, lists, progress] = await Promise.all([
    soft("where you're up to", () => pages(ask, "/sync/progress/up_next?extended=full", showId), null),
    soft("films you've seen", async () => new Set(Object.keys(await ask("/sync/watched/movies?extended=min") || {})), new Set()),
    soft("your watchlist", async () => (await Promise.all(["movies", "shows"].map(k => pages(ask, `/users/me/watchlist/${k}?extended=full`, any)))).flat(), []),
    soft("your lists", () => ask("/users/me/lists?limit=250"), []).then(async got => {
      const all = (got || []).filter(l => l.ids?.trakt).map(l => ({ id: String(l.ids.slug || l.ids.trakt), trakt: l.ids.trakt, name: l.name }));
      await Promise.all(all.filter(l => useList(l.id, l.name)).map(async l => { l.items = await soft(l.name, () => pages(ask, `/users/me/lists/${l.trakt}/items/movie,show?extended=full`, any), []); l.count = l.items.length; }));
      return all;
    }),
    soft("what you're rewatching", () => pages(ask, "/sync/watched/shows?extended=progress", showId), []),   // all shows in one go: asking about each got us turned away
  ]);
  const listed = lists.flatMap(l => l.items || []), chosen = new Set(listed.map(showId).filter(Boolean));
  wishes.push(...listed);

  /* suggestions */
  const picks = new Map(), begun = new Map(), daysAgo = t => t ? (Date.parse(today) - Date.parse(t)) / 864e5 : 9999;
  for (const { show, progress: p } of upNext || []) {
    const e = p?.next_episode; if (!show?.ids || !e || !(e.season > 0) || (e.first_aired && !out(e.first_aired, today)) || !(p.completed > 0)) continue;
    const ago = daysAgo(p.last_watched_at), id = slugOf(show);
    begun.set(show.ids.trakt, { key: "s:" + id, kind: "going", id, title: show.title, ep: `S${e.season} E${e.number}`, w: ago < 31 ? 4 : ago < 92 ? 2 : ago < 183 ? 1 : .4, ago });
  }
  // Something finished that's on one of the chosen lists is being watched again: that's what putting it there means (Adam, 29 Dec).
  for (const r of progress) {
    const { show } = r, sure = !!upNext && chosen.has(show.ids.trakt) && !begun.has(show.ids.trakt), e = again(r, sure), ago = daysAgo(r.last_watched_at), id = slugOf(show);
    if (e && (sure || ago < 183)) begun.set(show.ids.trakt, { key: "s:" + id, kind: "going", again: true, id, title: show.title, ep: `S${e.season} E${e.number}`, w: ago < 31 ? 4 : sure || ago < 92 ? 2 : 1, ago });
  }
  const keep = ({ ago, ...p }) => { if (!picks.has(p.key)) picks.set(p.key, p); };
  begun.forEach(p => { if (p.ago <= 365 || added.some(a => a.id === p.id)) keep(p); });
  const seen = new Set(watched.map(showId)), genres = x => (x.genres || []).filter(g => ["holiday", "horror", "romance"].includes(g));
  for (const { movie, show } of wishes) {
    if (movie) { if (!films.has(String(movie.ids.trakt)) && out(movie.released, today)) keep({ key: "m:" + slugOf(movie), kind: "film", id: slugOf(movie), title: movie.title, year: movie.year, mins: movie.runtime || 0, genres: genres(movie) }); continue; }
    const on = begun.get(show.ids.trakt);
    if (on) keep(on);   // started a while ago, but still on a list
    else if (!seen.has(show.ids.trakt) && out(show.first_aired, today)) keep({ key: "s:" + slugOf(show), kind: "new", id: slugOf(show), title: show.title, year: show.year, genres: genres(show) });
  }

  /* new episodes */
  const shows = new Map(added.map(a => [a.id, { ...a, added: true }]));
  for (const { show } of watched) if (!OVER.includes(show.status)) shows.set(slugOf(show), { id: slugOf(show), title: show.title });
  const over = new Set(watched.filter(r => OVER.includes(r.show.status)).map(r => slugOf(r.show))), eps = [], to = addDays(today, 14);
  await soft("some new episodes", () => each([...shows.values()].filter(s => !over.has(s.id)), async s => {
    const next = await ask(`/shows/${s.id}/next_episode?extended=full`);
    if (!next?.first_aired || iso(new Date(next.first_aired)) > to) return;
    const season = await ask(`/shows/${s.id}/seasons/${next.season}?extended=full`) || [];
    eps.push(...airing(s, season.length ? season : [next], addDays(today, -7), to));
  }), null);
  for (const p of picks.values()) if (p.kind === "going" && !shows.has(p.id)) shows.set(p.id, { id: p.id, title: p.title });   // finished for good, but not by you
  return { eps, shows: [...shows.values()], picks: [...picks.values()], lists: lists.map(({ id, name, count }) => ({ id, name, count })), seen: watched.length, missed };
}
