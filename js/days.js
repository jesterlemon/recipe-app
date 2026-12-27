// Special days. Public ones are worked out here (England); birthdays and the like come from household.dates in the private repo:
// [{ "on": "07-04", "name": "Sam's birthday", "emoji": "🎂" }]
import { addDays, fromIso } from "./util.js";
const dow = d => fromIso(d).getDay();
export function easter(y) {
  const a = y % 19, b = Math.floor(y / 100), c = y % 100, h = (19 * a + b - Math.floor(b / 4) - Math.floor((b - Math.floor((b + 8) / 25) + 1) / 3) + 15) % 30;
  const l = (32 + 2 * (b % 4) + 2 * Math.floor(c / 4) - h - c % 4) % 7, m = Math.floor((a + 11 * h + 22 * l) / 451), n = h + l - 7 * m + 114;
  return `${y}-${String(Math.floor(n / 31)).padStart(2, "0")}-${String(n % 31 + 1).padStart(2, "0")}`;
}
const years = new Map();
function publicDays(y) {
  if (years.has(y)) return years.get(y);
  const out = {}, put = (d, e) => (out[d] ||= []).push(e), E = easter(y);
  const bank = (d, name = "Bank holiday", emoji = "🏦") => put(d, { emoji, name, bank: true });
  const firstMon = md => { let d = `${y}-${md}`; while (dow(d) !== 1) d = addDays(d, 1); return d; }, lastMon = md => { let d = `${y}-${md}`; while (dow(d) !== 1) d = addDays(d, -1); return d; };
  bank(`${y}-01-01`, "New Year's Day", "🎉"); if ([0, 6].includes(dow(`${y}-01-01`))) bank(firstMon("01-01"));
  put(`${y}-02-14`, { emoji: "💘", name: "Valentine's Day", like: /steak/i });
  put(addDays(E, -47), { emoji: "🥞", name: "Pancake Day", like: /pancake/i });
  bank(addDays(E, -2), "Good Friday", "🐟"); out[addDays(E, -2)][0].like = /fish|salmon|cod|haddock|prawn/i;
  put(E, { emoji: "🐣", name: "Easter Sunday", like: /roast|lamb/i }); bank(addDays(E, 1), "Easter Monday", "🐣");
  bank(firstMon("05-01")); bank(lastMon("05-31")); bank(lastMon("08-31"));
  put(`${y}-10-31`, { emoji: "🎃", name: "Halloween", like: /pumpkin/i });
  put(`${y}-11-05`, { emoji: "🎆", name: "Bonfire Night", like: /chilli|sausage|bean/i });
  bank(`${y}-12-25`, "Christmas Day", "🎄"); out[`${y}-12-25`][0].like = /roast|turkey|christmas/i; bank(`${y}-12-26`, "Boxing Day", "🎁");
  put(`${y}-12-31`, { emoji: "🥂", name: "New Year's Eve" });
  const x = dow(`${y}-12-25`);   // days off lost to a weekend move to the next weekdays
  if (x === 5) bank(`${y}-12-28`); else if (x === 6) { bank(`${y}-12-27`); bank(`${y}-12-28`); } else if (x === 0) bank(`${y}-12-27`);
  years.set(y, out); return out;
}
export const eventsOn = (day, dates = []) => [...dates.filter(d => d.on === day.slice(5)).map(d => ({ emoji: d.emoji || "🎂", name: d.name, treat: true })), ...(publicDays(+day.slice(0, 4))[day] || [])];
// Days when a big shop is shut, or may well be
export const shopsShut = day => /-(12-25|12-26|01-01)$/.test(day) || day === easter(+day.slice(0, 4));
export function comingUp(today, dates = [], within = 30) {
  for (let n = 1; n <= within; n++) { const e = eventsOn(addDays(today, n), dates).find(x => x.treat); if (e) return { ...e, date: addDays(today, n), days: n }; }
  return null;
}
// A dinner to suit the day: a favourite on a birthday or anniversary, a fitting recipe on the others. Null means pick as usual.
export function suits(events, pool, isFav, late, rnd = Math.random) {
  const treat = events.some(e => e.treat), like = events.find(e => e.like)?.like;
  let can = treat ? pool.filter(isFav) : [];
  if (!can.length && like) can = pool.filter(r => like.test(r.name));
  if (late && can.some(r => r.minutes <= 30)) can = can.filter(r => r.minutes <= 30);
  return can.length ? can[Math.floor(rnd() * can.length)] : null;
}
