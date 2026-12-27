const pad = n => String(n).padStart(2, "0");
export const iso = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const fromIso = s => { const [y, m, d] = s.split("-").map(Number); return new Date(y, m - 1, d, 12); };
export const addDays = (s, n) => { const d = fromIso(s); d.setDate(d.getDate() + n); return iso(d); };
export const monday = s => addDays(s, -((fromIso(s).getDay() + 6) % 7));
export const weekDays = start => [0, 1, 2, 3, 4, 5, 6].map(n => addDays(start, n));
export const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
export const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
export const findUrl = text => {
  const m = String(text || "").match(/https?:\/\/[^\s<>"']+/i);
  if (!m) return null;
  try { return new URL(m[0].replace(/[)\].,!?;:]+$/, "")).href; } catch { return null; }
};
export const safeUrl = u => /^https?:\/\//i.test(u || "") ? u : "";

// 0.5 -> ½, 1.25 -> 1¼, otherwise a sensible number of decimals
export function tidy(n) {
  if (n >= 20) return String(Math.round(n));
  const whole = Math.floor(n + 1e-9), rest = n - whole;
  for (const [v, c] of [[0, ""], [.25, "¼"], [1 / 3, "⅓"], [.5, "½"], [2 / 3, "⅔"], [.75, "¾"], [1, null]]) {
    if (Math.abs(rest - v) < .05) return c === null ? String(whole + 1) : (whole || !c ? String(whole) : "") + c;
  }
  return String(Math.round(n * 10) / 10);
}
export function amountText(amount, unit) {
  if (amount == null) return "";
  if (unit === "g" && amount >= 1000) return tidy(amount / 1000) + "kg";
  if (unit === "ml" && amount >= 1000) return tidy(amount / 1000) + " litres";
  if (unit === "g" || unit === "ml") return (amount >= 20 ? Math.round(amount / 5) * 5 : tidy(amount)) + unit;
  const plural = { tin: "tins", clove: "cloves", bunch: "bunches", pack: "packs", slice: "slices", jar: "jars", handful: "handfuls", pinch: "pinches", stick: "sticks", sprig: "sprigs" };
  return tidy(amount) + (unit ? " " + (amount > 1.05 && plural[unit] || unit) : "");
}
