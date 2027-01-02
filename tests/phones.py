# Two pretend phones against a pretend GitHub: python3 tests/phones.py [folder for pictures]
import base64, hashlib, http.server, json, sys, threading, functools, time, pathlib
from playwright.sync_api import sync_playwright
root = pathlib.Path(__file__).parent.parent; shots = pathlib.Path(sys.argv[1]) if len(sys.argv) > 1 else None
class H(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass
srv = http.server.ThreadingHTTPServer(("127.0.0.1", 0), functools.partial(H, directory=str(root))); threading.Thread(target=srv.serve_forever, daemon=True).start()
URL = f"http://127.0.0.1:{srv.server_port}/"
def rec(i, name, emoji, protein, items, kind="dinner", mins=30, veg=2):
    return dict(id=i, name=name, emoji=emoji, protein=protein, serves=2, minutes=mins, kind=[kind], source={"url": "https://example.com/" + i, "by": "Example"}, steps=["Chop it.", "Cook it.", "Eat it."],
        nutrition=dict(kcal=560, protein=27, carbs=60, fat=18, satfat=5, fibre=9, salt=1.2, veg=veg), ingredients=[dict(item=a, amount=n, unit=u, aisle=s) for a, n, u, s in items])
V, M, T, F = "Fruit and veg", "Meat and fish", "Tins, jars and dry", "Fridge"
book = {"v": 1, "household": {"people": 2, "rota": {"who": "Sam", "days": {"2026-12-30": "1130-2000", "2026-12-31": "0800-1630", "2027-01-01": "off", "2027-01-02": "0930-1800"}}, "avoid": [{"who": "Sam", "label": "Has tomato", "text": "This has tomato in it.", "match": ["tomato"]}]}, "links": {}, "recipes": [
  rec("chilli-beans", "Smoky black bean chilli", "🌶️", "pulses", [("onions", 1, "", V), ("rice", 150, "g", T)]), rec("salmon", "Sticky salmon and greens", "🐟", "fish", [("salmon fillets", 2, "", M), ("broccoli", 1, "", V), ("rice", 150, "g", T)], mins=20),
  rec("curry", "Chicken and spinach curry", "🍛", "poultry", [("chicken thighs", 400, "g", M), ("onions", 2, "", V), ("spinach", 200, "g", V)], mins=40), rec("omelette", "Leek and cheddar omelette", "🍳", "eggs", [("eggs", 5, "", F), ("leeks", 1, "", V)], mins=15),
  rec("noodles", "Peanut noodles", "🍜", "veg", [("noodles", 2, "pack", T), ("carrots", 2, "", V)]), rec("cod", "Baked cod with butter beans", "🐠", "fish", [("cod fillets", 2, "", M), ("lemon", .5, "", V)]),
  rec("mash", "Sausages, mash and cabbage", "🥔", "red meat", [("sausages", 6, "", M), ("potatoes", 600, "g", V)], mins=45), rec("pasta", "Tomato pasta", "🍝", "veg", [("tomatoes", 6, "", V)]),
  rec("evil", "<img src=x onerror=alert(1)>", "🍪", "veg", [("<b>flour</b>", 100, "g", T)], kind="snack")]}
files = {"recipes.json": json.dumps(book), "shared.json": "{}"}; puts = []
sha = lambda s: hashlib.sha1(s.encode()).hexdigest()
def api(route):
    r = route.request; name = r.url.split("/contents/")[-1].split("?")[0]; h = {"access-control-allow-origin": "*", "access-control-allow-headers": "*", "access-control-allow-methods": "*", "access-control-expose-headers": "ETag"}
    if r.method == "OPTIONS": return route.fulfill(status=204, headers=h)
    if r.headers.get("authorization") != "Bearer good": return route.fulfill(status=401, headers=h, body="{}")
    if r.method == "PUT":
        b = json.loads(r.post_data)
        if b["sha"] != sha(files[name]): return route.fulfill(status=409, headers=h, body="{}")
        files[name] = base64.b64decode(b["content"]).decode(); puts.append(b["message"]); return route.fulfill(status=200, headers=h, body="{}")
    tag = '"' + sha(files[name]) + '"'
    if r.headers.get("if-none-match") == tag: return route.fulfill(status=304, headers=h)
    route.fulfill(status=200, headers={**h, "etag": tag, "content-type": "application/json"}, body=json.dumps({"sha": sha(files[name]), "content": base64.b64encode(files[name].encode()).decode()}))
errors = []
def ok(what, cond): print("ok  " if cond else "FAIL", what); errors.append(what) if not cond else None
def until(f, secs=16):
    end = time.time() + secs
    while time.time() < end:
        if f(): return True
        a.wait_for_timeout(150)
    return False
with sync_playwright() as p:
    br = p.chromium.launch()
    def phone(who, dark=False):
        c = br.new_context(viewport={"width": 390, "height": 844}, device_scale_factor=2, color_scheme="dark" if dark else "light", timezone_id="Europe/London")
        c.route("https://api.github.com/**", api); g = c.new_page(); g.on("pageerror", lambda e: errors.append(f"{who}: {e}")); g.on("dialog", lambda d: (errors.append("dialog " + d.message), d.dismiss()))
        g.clock.install(time="2026-12-29T17:00:00Z"); g.goto(URL); return g
    def snap(g, n):
        g.wait_for_timeout(250)
        if shots: g.screenshot(path=str(shots / f"{n}.jpg"), type="jpeg", quality=80)
    def enter(g, name, key="good"): g.fill("#name", name); g.fill("#key", key); g.click("text=Let me in")
    a = phone("a"); enter(a, "Adam", "bad"); a.wait_for_selector("text=doesn't recognise"); snap(a, "1-welcome"); enter(a, "Adam"); a.wait_for_selector(".card")
    a.click("[data-k=tried]"); ok("nothing tried yet", a.locator("text=Nothing rated yet").count() == 1)
    for i, n in (("salmon", 3), ("curry", 5)): a.goto(URL + "#recipe/" + i); a.click("[data-p=more]"); a.click(f"[data-do=rate][data-n='{n}']")
    a.goto(URL + "#recipes"); a.wait_for_selector(".card"); ok("tried, best first", a.locator(".card b").all_inner_texts() == ["Chicken and spinach curry", "Sticky salmon and greens"]); snap(a, "tried")
    for i, n in (("salmon", 3), ("curry", 5)): a.goto(URL + "#recipe/" + i); a.click("[data-p=more]"); a.click(f"[data-do=rate][data-n='{n}']")
    a.goto(URL + "#recipes"); a.click("[data-k=all]")
    e = phone("e", True); enter(e, "Sam"); e.wait_for_selector(".card")
    ok("nasty names are only text", a.locator("text=<img src=x").count() == 1); snap(a, "2-recipes")
    a.fill("#find", "onion"); ok("search", a.locator(".card").count() == 2); a.fill("#find", ""); ok("tomato labelled", a.locator(".card >> text=Has tomato").count() == 1)
    a.click("#tabs >> text=Plan"); a.click("text=Pick our dinners"); a.wait_for_timeout(300)
    names = a.locator(".what > b").all_inner_texts(); ok("seven days from today, all filled", a.locator(".week li").count() == 7 and a.locator(".week li.past").count() == 0 and a.locator(".when small").first.inner_text() == "29" and all(n != "Nothing yet" for n in names)); ok("shifts show", a.locator(".shift:not(.shopday)").count() == 4 and a.locator(".shopday").count() >= 1); snap(a, "3-plan")
    e.click("#tabs >> text=Plan"); ok("plan reaches the other phone", until(lambda: e.locator(".what > b").all_inner_texts() == names))
    a.click("[aria-label='Lock Wednesday']"); kept = names[1]; diff = False
    for _ in range(6): a.click("text=Shuffle the unlocked days"); now = a.locator(".what > b").all_inner_texts(); diff |= now != names; ok("locked day stays", now[1] == kept) if now[1] != kept else None
    ok("shuffle changes things", diff); a.click("#toast button")
    a.locator(".day").nth(3).click(); snap(a, "4-day"); a.click("text=Not cooking"); ok("not cooking", a.locator(".what > b").nth(3).inner_text() == "Not cooking")
    a.click("#tabs >> text=Shopping"); e.click("#tabs >> text=Shopping"); until(lambda: "saving" not in a.evaluate("document.body.className")); a.wait_for_timeout(1500)
    until(lambda: e.locator("[data-do=tick]").count() == a.locator("[data-do=tick]").count())
    ka, ke = a.locator("[data-do=tick]").nth(0).get_attribute("data-k"), a.locator("[data-do=tick]").nth(1).get_attribute("data-k")
    a.click(f"[data-k='{ka}']"); e.click(f"[data-k='{ke}']")   # both at once
    a.fill("#extra", "bin bags"); a.keyboard.press("Enter"); a.keyboard.type("milk"); a.keyboard.press("Enter")
    ok("ticks at the same moment both survive", until(lambda: all(g.locator(f"[data-k='{k}'][aria-pressed=true]").count() for g in (a, e) for k in (ka, ke))))
    ok("extras arrive", until(lambda: e.locator("text=milk").count() == 1 and e.locator("text=bin bags").count() == 1)); snap(a, "5-shop"); snap(e, "6-shop-dark")
    e.context.set_offline(True); e.context.unroute("https://api.github.com/**"); e.context.route("https://api.github.com/**", lambda r: r.abort())
    e.locator("[data-do=extratick]").first.click(); ok("offline is noticed", until(lambda: e.locator(".status").count() == 1))
    e.wait_for_function("navigator.serviceWorker.controller || navigator.serviceWorker.ready.then(() => true)"); e.reload(); ok("opens with no signal, change kept", until(lambda: e.locator("[data-do=extratick][aria-pressed=true]").count() == 1))
    e.context.set_offline(False); e.context.unroute("https://api.github.com/**"); e.context.route("https://api.github.com/**", api); ok("sent once signal's back", until(lambda: a.locator("[data-do=extratick][aria-pressed=true]").count() == 1, 30))
    e.goto(URL + "?share_text=Look%20https%3A%2F%2Fvm.tiktok.com%2Fabc%2F%20yum"); ok("share from TikTok", until(lambda: e.locator("text=vm.tiktok.com/abc").count() == 1) and "share_text" not in e.url); snap(e, "7-links-dark")
    ok("link reaches GitHub", until(lambda: "vm.tiktok.com/abc" in files["shared.json"]))
    lid = [k[5:] for k in json.loads(files["shared.json"]) if k.startswith("link/")][0]; book["links"][lid] = {"recipe": "salmon"}; files["recipes.json"] = json.dumps(book)
    ok("Claude's answer shows by itself", until(lambda: e.locator(".sent >> text=Sticky salmon").count() == 1))
    a.goto(URL + "#recipe/salmon"); a.wait_for_selector(".rhead"); a.click("[data-p=method]"); ok("method pane", a.locator(".steps li").count() == 3 and a.locator(".ings").count() == 0); snap(a, "8-method"); a.click("[data-p=ings]"); snap(a, "8-recipe"); a.click("[data-do=serves][data-by='1']"); ok("scaling", a.locator(".ings b").first.inner_text() == "3")
    a.click("[data-p=more]"); a.click("text=Just add to shopping"); a.click("text=Put it on a day"); snap(a, "9-pickday"); a.locator(".days button").last.click(); ok("lands on next week", until(lambda: '"plan/2027-01-11":{"v":{"r":"salmon"' in files["shared.json"].replace(" ", "")))
    a.goto(URL + "#settings"); a.click("text=Show the key"); a.wait_for_selector("#qr svg"); snap(a, "10-settings")
    a.goto(URL + "#recipe/pasta"); ok("tomato warning", a.locator("text=This has tomato in it").count() == 1)
    ok("nothing sideways", a.evaluate("document.documentElement.scrollWidth <= innerWidth")); print("saves:", len(puts))
    a.goto(URL + "#shop"); a.wait_for_selector("[data-do=tick]"); a.click("[data-n='0']")
    for k, w in a.locator("[data-do=tick][aria-pressed=false]").evaluate_all("x => x.map(e => [e.dataset.k, e.dataset.w])"): a.click(f"[data-do=tick][data-k='{k}'][data-w='{w}']")
    ok("all ticked", a.locator("[data-do=tick][aria-pressed=false]").count() == 0)
    a.clock.set_system_time("2026-12-30T17:00:00Z"); a.reload(); a.wait_for_selector("[data-do=tick]")
    ok("shopping starts today", "30 Dec" in a.locator(".switch small").first.inner_text())
    ok("ticks stay when a day passes", a.locator("[data-do=tick][aria-pressed=true]").count() > 0); snap(a, "10-rolled")
    br.close()
print("ALL GOOD" if not errors else errors); sys.exit(bool(errors))
