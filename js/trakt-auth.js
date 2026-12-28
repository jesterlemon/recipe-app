// Signing in to Trakt from the browser (PKCE, so there's no secret). Without it Trakt only shows the newest 25 of everything.
// The tokens stay on this phone: refresh tokens work once each, so two phones can't share them.
const AUTH = "https://auth.trakt.tv/oauth", KEEP = "tea.trakt", TRY = "tea.trakt.try";
const read = k => { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } };
const write = (k, v) => { try { v ? localStorage.setItem(k, JSON.stringify(v)) : localStorage.removeItem(k); } catch {} };
const url64 = b => btoa(String.fromCharCode(...new Uint8Array(b))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const random = n => url64(crypto.getRandomValues(new Uint8Array(n)));
const home = () => location.origin + location.pathname;
const oops = code => Object.assign(new Error(code), { code });
export const signedIn = key => { const t = read(KEEP); return !!t?.rt && t.key === key; };

export async function startSignIn(key) {
  const verifier = random(48), state = random(16);
  const challenge = url64(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier)));
  write(TRY, { verifier, state, key, at: Date.now() });
  location.assign(`${AUTH}/authorize?` + new URLSearchParams({ response_type: "code", client_id: key, redirect_uri: home(), state, code_challenge: challenge, code_challenge_method: "S256" }));
}
async function token(key, body) {
  let res; try { res = await fetch(`${AUTH}/token`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ client_id: key, redirect_uri: home(), ...body }) }); } catch { throw oops("blocked"); }
  if (res.status === 400 || res.status === 401 || res.status === 403) throw oops("signin");
  if (!res.ok) throw oops("trouble");
  const t = await res.json(); if (!t.access_token) throw oops("trouble");
  write(KEEP, { key, at: t.access_token, rt: t.refresh_token, exp: Date.now() + (t.expires_in || 86400) * 1000 });
  return t.access_token;
}
// back from Trakt with a code in the address. Returns null if this wasn't a sign-in, else "ok" or what went wrong.
export async function finishSignIn(q) {
  const t = read(TRY); if (!q.has("state") || !(q.has("code") || q.has("error"))) return null;
  write(TRY, null);
  if (!t || t.state !== q.get("state") || Date.now() - t.at > 20 * 6e4) return "lost";
  if (q.has("error")) return "refused";
  try { await token(t.key, { grant_type: "authorization_code", code: q.get("code"), code_verifier: t.verifier }); return "ok"; } catch (e) { return e.code; }
}
const alone = f => navigator.locks ? navigator.locks.request("tea.trakt", f) : f();
export const access = (key, stale) => alone(async () => {
  const t = read(KEEP); if (!t?.rt || t.key !== key) throw oops("signin");
  if (t.at !== stale && t.exp - Date.now() > 6 * 36e5) return t.at;
  try { return await token(key, { grant_type: "refresh_token", refresh_token: t.rt }); }
  catch (e) { if (e.code === "signin") write(KEEP, null); else if (t.at !== stale && t.exp > Date.now()) return t.at; throw e; }
});
export async function forget() {
  const t = read(KEEP); write(KEEP, null); write(TRY, null);
  if (t?.at) try { await fetch(`${AUTH}/revoke`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ token: t.at, client_id: t.key }) }); } catch {}
}
