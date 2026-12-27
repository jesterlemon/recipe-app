import { shopsShut } from "./days.js";
// Work shifts. household.rota = { who, days: { "2027-01-04": "1130-2000" | "off" | "holiday" | "work" } }, kept in the private repo.
const mins = t => { const h = +t.slice(0, 2), m = +t.slice(2); return h * 60 + m; };
const clock = t => { const h = +t.slice(0, 2), m = t.slice(2); return (h % 12 || 12) + (m === "00" ? "" : ":" + m) + (h < 12 ? "am" : "pm"); };
export const LATE = 19 * 60, EARLY = 17 * 60 + 30, QUICK = 30;
export function shiftOn(rota, day) {
  const v = rota?.days?.[day];
  if (!v) return null;
  if (v === "off" || v === "holiday") return { kind: "off", text: v === "off" ? `${rota.who} is off` : `${rota.who} is on holiday` };
  const m = /^(\d{4})-(\d{4})$/.exec(v);
  if (!m) return { kind: "mid", text: `${rota.who} is working` };
  const end = mins(m[2]);
  return { start: mins(m[1]), kind: end >= LATE ? "late" : end <= EARLY ? "early" : "mid", end, text: `${rota.who}: ${clock(m[1])} to ${clock(m[2])}` };
}
// The days with time for the shops: finishing early, or off. Late and middling days are left out,
// and so are Sundays at work (big shops shut by late afternoon), and days when shops may be shut.
export const shopDays = (rota, days, from) => days.filter(d => { if (shopsShut(d)) return false; const k = d >= from && shiftOn(rota, d)?.kind; return k === "off" || (k === "early" && new Date(d + "T12:00Z").getUTCDay() !== 0); });
