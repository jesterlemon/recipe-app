import { REPO, BRANCH } from "./config.js";
import { merge, prune, same } from "./merge.js";
const API = `https://api.github.com/repos/${REPO}`;
const read = (k, d) => { try { return JSON.parse(localStorage.getItem("tea." + k)) ?? d; } catch { return d; } };
const write = (k, v) => { try { v == null ? localStorage.removeItem("tea." + k) : localStorage.setItem("tea." + k, JSON.stringify(v)); } catch {} };
const b64 = s => { const b = new TextEncoder().encode(s); let o = ""; for (let i = 0; i < b.length; i += 8192) o += String.fromCharCode(...b.subarray(i, i + 8192)); return btoa(o); };
const unb64 = s => new TextDecoder().decode(Uint8Array.from(atob(s.replace(/\s/g, "")), c => c.charCodeAt(0)));
const wait = ms => new Promise(r => setTimeout(r, ms));

export const store = {
  key: read("key", ""), name: read("name", ""),
  shared: read("shared", {}), book: read("book", null), dirty: read("dirty", false),
  status: "idle", listeners: new Set(),
};
const etags = {};
let rev = 0, timer = 0, chain = Promise.resolve();
const tell = () => store.listeners.forEach(f => f());
const setStatus = s => { if (store.status !== s) { store.status = s; tell(); } };

async function call(path, opts = {}) {
  const res = await fetch(API + path, {
    ...opts, cache: "no-store",
    headers: { Authorization: "Bearer " + store.key, Accept: "application/vnd.github+json", "X-GitHub-Api-Version": "2022-11-28", ...opts.headers },
  });
  if (res.status === 401) throw Object.assign(new Error("key"), { code: "key" });
  return res;
}
export async function tryKey(key) {
  const old = store.key; store.key = key;
  try {
    const res = await call(`/contents/recipes.json?ref=${BRANCH}`);
    if (res.ok) return "ok";
    return res.status === 404 || res.status === 403 ? "cantsee" : "trouble";
  } catch (e) { return e.code === "key" ? "badkey" : "offline"; }
  finally { store.key = old; }
}
export function signIn(key, name) { store.key = key; store.name = name; write("key", key); write("name", name); navigator.storage?.persist?.(); }
export function signOut() { ["key", "name", "shared", "book", "dirty", "trakt", "telly"].forEach(k => write(k, null)); location.hash = ""; location.reload(); }

export const get = k => store.shared[k]?.v ?? null;
export const all = prefix => Object.entries(store.shared).filter(([k, e]) => k.startsWith(prefix) && e.v !== null).map(([k, e]) => [k.slice(prefix.length), e.v, e.t]);
export function set(changes) {
  for (const k in changes) store.shared[k] = { v: changes[k], t: Math.max(Date.now(), (store.shared[k]?.t || 0) + 1) };
  rev++; store.dirty = true; write("shared", store.shared); write("dirty", true); tell();
  clearTimeout(timer); timer = setTimeout(sync, 900);
}

async function pull(file) {
  const res = await call(`/contents/${file}?ref=${BRANCH}`, { headers: etags[file] ? { "If-None-Match": etags[file] } : {} });
  if (res.status === 304) return null;
  if (!res.ok) throw new Error("http " + res.status);
  const body = await res.json(), data = JSON.parse(unb64(body.content));
  etags[file] = res.headers.get("ETag");
  return { data, sha: body.sha };
}
async function push() {
  for (let n = 0; n < 6; n++) {
    const at = rev;
    delete etags["shared.json"];
    const remote = await pull("shared.json");
    const merged = prune(merge(store.shared, remote.data));
    if (!same(merged, remote.data)) {
      const res = await call("/contents/shared.json", { method: "PUT", body: JSON.stringify({ message: `${store.name || "Someone"} changed the plan or list`, content: b64(JSON.stringify(merged)), sha: remote.sha, branch: BRANCH }) });
      if (res.status === 409 || res.status === 422) { await wait(250 * (n + 1) + Math.random() * 400); continue; }
      if (res.status === 403 || res.status === 404) throw Object.assign(new Error("readonly"), { code: "readonly" });
      if (!res.ok) throw new Error("http " + res.status);
    }
    store.shared = merge(merged, store.shared);
    write("shared", store.shared);
    if (rev === at) { store.dirty = false; write("dirty", false); return; }
  }
  throw new Error("busy");
}
async function run() {
  if (!store.key) return;
  try {
    if (store.dirty) { setStatus("saving"); await push(); tell(); }
    else {
      const got = await pull("shared.json");
      if (got) { const m = merge(store.shared, got.data); if (!same(m, store.shared)) { store.shared = m; write("shared", m); tell(); } }
    }
    const book = await pull("recipes.json");
    if (book) { store.book = book.data; write("book", book.data); tell(); }
    setStatus("ok");
  } catch (e) { setStatus(e.code || (navigator.onLine === false || e instanceof TypeError ? "offline" : "trouble")); }
}
export const sync = () => (chain = chain.then(run));
export function start() {
  sync();
  setInterval(() => { if (!document.hidden) sync(); }, 10000);
  addEventListener("online", sync);
  document.addEventListener("visibilitychange", () => { if (!document.hidden || store.dirty) sync(); });
}
