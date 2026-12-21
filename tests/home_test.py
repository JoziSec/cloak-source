import os, sys; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__))); from _paths import *  # noqa
import subprocess, time, sys, os
from playwright.sync_api import sync_playwright
APP = sys.argv[1] if len(sys.argv) > 1 else globals()["APP"]; PORT = 8791
SINGLE = APP.endswith(".html")
SHOTS = OUT + "/home_shots/"; os.makedirs(SHOTS, exist_ok=True)
if SINGLE: URL = "file://" + APP; srv = None
else:
    srv = subprocess.Popen(["python3", "-m", "http.server", str(PORT), "--bind", "127.0.0.1", "-d", APP], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    time.sleep(1); URL = f"http://127.0.0.1:{PORT}/"
tag = "single" if SINGLE else "pwa"
res = []
def ok(name, cond, info=""):
    res.append((name, bool(cond))); print(("PASS " if cond else "FAIL ") + name + (f"  [{info}]" if info else ""), flush=True)
TOOLS = ["clean", "redact", "pdf", "lock", "convert", "qr", "pass"]
def visible_views(pg):
    return pg.evaluate("[...document.querySelectorAll('[data-tab]')].filter(e => !e.hidden && e.offsetParent !== null).map(e => e.dataset.tab).filter((v,i,a) => a.indexOf(v) === i)")
try:
  with sync_playwright() as pw:
    br = pw.chromium.launch()
    for dev, opts in [("phone", dict(viewport={"width": 390, "height": 844}, device_scale_factor=2, is_mobile=True, has_touch=True)),
                      ("pc", dict(viewport={"width": 1440, "height": 900}))]:
        ctx = br.new_context(**opts); pg = ctx.new_page(); errs = []; outside = []
        ctx.on("request", lambda r: (not r.url.startswith(("blob:", "data:", "file:", f"http://127.0.0.1:{PORT}/"))) and outside.append(r.url))
        pg.on("pageerror", lambda e: errs.append(str(e)))
        pg.on("console", lambda m: m.type == "error" and errs.append(m.text))
        pg.goto(URL); pg.locator("#pick").filter(has_text="CHOOSE FILES").wait_for(state="attached", timeout=60000); pg.wait_for_timeout(600)
        ok(f"{dev}: opens on the home screen", visible_views(pg) == ["home"], str(visible_views(pg)))
        ok(f"{dev}: toolbar hidden on home", pg.locator("#toolbar").is_hidden())
        ok(f"{dev}: all 8 tool tiles shown", pg.locator(".tile:visible").count() == 8)
        pg.screenshot(path=f"{SHOTS}{tag}_{dev}_home.png")
        if not SINGLE:  # what the home screen looks like when the browser offers to install it
            pg.evaluate("() => { const e = new Event('beforeinstallprompt'); e.prompt = () => {}; e.userChoice = Promise.resolve({}); dispatchEvent(e); }")
            ok(f"{dev}: install button appears when the browser offers it", pg.locator("#install-btn").is_visible())
            pg.screenshot(path=f"{SHOTS}{tag}_{dev}_home_install.png")
        pg.screenshot(path=f"{SHOTS}{tag}_{dev}_home_full.png", full_page=True)
        # every tile opens its tool, and Back returns to the home screen
        for t in TOOLS:
            pg.click(f"#tile-{t}"); pg.wait_for_timeout(250)
            v = visible_views(pg)
            ok(f"{dev}: tile {t} opens only that tool", v == [t], str(v))
            ok(f"{dev}: {t} address is #{t}", pg.evaluate("location.hash") == "#" + t)
            if t in ("clean", "pdf"): pg.screenshot(path=f"{SHOTS}{tag}_{dev}_{t}.png")
            if t in ("redact", "qr"): pg.click("#home-btn")          # on-screen button
            else: pg.go_back()                                       # phone back gesture / browser back
            pg.wait_for_timeout(250)
            ok(f"{dev}: back from {t} returns home", visible_views(pg) == ["home"], str(visible_views(pg)))
        # the back button must not leave the app's history bouncing: after home-btn, Back should leave (no extra entries)
        n0 = pg.evaluate("history.length")
        pg.click("#tile-lock"); pg.click("#home-btn"); pg.wait_for_timeout(200)
        ok(f"{dev}: ALL TOOLS button doesn't pile up history", pg.evaluate("history.length") <= n0 + 1)
        # deep link straight to a tool, then the ALL TOOLS button
        pg.goto(URL + "#pdf"); pg.locator("#pick").filter(has_text="CHOOSE FILES").wait_for(state="attached", timeout=60000)
        ok(f"{dev}: link to #pdf opens PDF tools", visible_views(pg) == ["pdf"], str(visible_views(pg)))
        ok(f"{dev}: toolbar title", pg.locator("#tool-title").inner_text() == "PDF TOOLS")
        pg.click("#home-btn"); pg.wait_for_timeout(200)
        ok(f"{dev}: ALL TOOLS from a direct link goes home", visible_views(pg) == ["home"])
        # an old-style link without a hash still opens (home), and old #clean still works
        pg.goto(URL + "#clean"); pg.locator("#pick").filter(has_text="CHOOSE FILES").wait_for(timeout=60000)
        ok(f"{dev}: #clean opens Scan & Clean with its drop box", pg.locator("#pickbox").is_visible())
        # dropping a file on the home screen opens Scan & Clean and scans it
        pg.goto(URL); pg.locator("#pick").filter(has_text="CHOOSE FILES").wait_for(state="attached", timeout=60000)
        pg.evaluate("""async () => { const b = await (await fetch('data:image/jpeg;base64,/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAgGBgcGBQgHBwcJCQgKDBQNDAsLDBkSEw8UHRofHh0aHBwgJC4nICIsIxwcKDcpLDAxNDQ0Hyc5PTgyPC4zNDL/wAALCAABAAEBAREA/8QAFAABAAAAAAAAAAAAAAAAAAAACf/EABQQAQAAAAAAAAAAAAAAAAAAAAD/2gAIAQEAAD8AKp//2Q==')).blob();
            const dt = new DataTransfer(); dt.items.add(new File([b], 'dropped.jpg', { type: 'image/jpeg' }));
            document.body.dispatchEvent(new DragEvent('drop', { dataTransfer: dt, bubbles: true, cancelable: true })); }""")
        pg.wait_for_timeout(1500)
        ok(f"{dev}: drop on home opens Scan & Clean", visible_views(pg)[:1] == ["clean"], str(visible_views(pg)))
        ok(f"{dev}: dropped file is scanned", "dropped.jpg" in pg.locator("#list").inner_text())
        pg.go_back(); pg.wait_for_timeout(200)
        ok(f"{dev}: back after drop returns home", visible_views(pg) == ["home"])
        # Back while a pop-up is open closes it too (no pop-up left floating over the home screen)
        pg.click("#tile-pdf"); pg.wait_for_timeout(200); pg.locator("#donate2").scroll_into_view_if_needed(); pg.click("#donate2"); pg.wait_for_timeout(200)
        opened = pg.evaluate("document.querySelector('#dlg').open")
        pg.go_back(); pg.wait_for_timeout(300)
        ok(f"{dev}: Back with a pop-up open closes it and returns home", opened and not pg.evaluate("!!document.querySelector('dialog[open]')") and visible_views(pg) == ["home"])
        ok(f"{dev}: no page errors", not errs, "; ".join(errs[:3]))
        ok(f"{dev}: no outside connections", not outside, ", ".join(outside[:3]))
        ctx.close()
    br.close()
finally:
    if srv: srv.terminate()
print(f"\n{sum(r for _, r in res)}/{len(res)} passed")
