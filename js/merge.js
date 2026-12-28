// Everything the two phones share is a flat map of key -> {v, t}.
// Newest t wins for each key, so two people changing different things never clash.
import { addDays, iso } from "./util.js";
export function merge(a, b) {
  const out = { ...a };
  for (const k in b) {
    const x = out[k], y = b[k];
    if (!x || y.t > x.t || (y.t === x.t && JSON.stringify(y.v) > JSON.stringify(x.v))) out[k] = y;
  }
  return out;
}
const DAY = 864e5;
export function prune(map, now = Date.now()) {
  const oldest = addDays(iso(new Date(now)), -42), out = {};
  for (const k in map) {
    const { v, t } = map[k], [kind, date] = k.split("/");
    if (["plan", "tick", "want", "need", "view", "cook"].includes(kind) && date < oldest) continue;
    if (v === null && now - t > 42 * DAY) continue;
    if (kind === "extra" && v?.done && now - t > 14 * DAY) continue;
    out[k] = map[k];
  }
  return out;
}
export const same = (a, b) => {
  const ka = Object.keys(a), kb = Object.keys(b);
  return ka.length === kb.length && ka.every(k => b[k] && a[k].t === b[k].t && JSON.stringify(a[k].v) === JSON.stringify(b[k].v));
};
