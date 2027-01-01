# redact_mobile_test.py — Redact on a phone: scrolling never draws, drawing happens in the full-screen editor. Part of the test suite; GPL-3.0-or-later.
import os, sys; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__))); from _paths import *  # noqa
import subprocess, time
from playwright.sync_api import sync_playwright
ok = True
def chk(n, c, i=""):
    global ok; ok &= bool(c); print(("PASS " if c else "FAIL ") + n + (f"  [{i}]" if i else ""), flush=True)
srv = subprocess.Popen(["python3", "-m", "http.server", "8808", "--bind", "127.0.0.1", "-d", APP], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL); time.sleep(1)
try:
  with sync_playwright() as pw:
    br = pw.chromium.launch()
    for w, h in ((412, 840), (360, 640)):
        ctx = br.new_context(viewport={"width": w, "height": h}, device_scale_factor=2.6, is_mobile=True, has_touch=True); pg = ctx.new_page(); cdp = ctx.new_cdp_session(pg); errs = []; pg.on("pageerror", lambda e: errs.append(str(e)))
        def send(t, *p): cdp.send("Input.dispatchTouchEvent", {"type": t, "touchPoints": [{"x": x, "y": y, "id": i} for i, (x, y) in enumerate(p)]})
        def drag(x0, y0, x1, y1):
            send("touchStart", (x0, y0))
            for i in range(1, 13): send("touchMove", (x0 + (x1 - x0) * i / 12, y0 + (y1 - y0) * i / 12)); pg.wait_for_timeout(16)
            send("touchEnd"); pg.wait_for_timeout(700)
        def pinch(cx, cy, a, b, dx=0):
            send("touchStart", (cx - a, cy)); pg.wait_for_timeout(20); send("touchStart", (cx - a, cy), (cx + a, cy))
            for i in range(1, 13): d = a + (b - a) * i / 12; send("touchMove", (cx - d + dx * i / 12, cy), (cx + d + dx * i / 12, cy)); pg.wait_for_timeout(16)
            send("touchEnd"); pg.wait_for_timeout(700)
        def scrollover(sel, name, count):
            pg.evaluate("s=>document.querySelector(s).scrollIntoView({block:'center'})", sel); pg.wait_for_timeout(300); b = pg.locator(sel).first.bounding_box(); y0 = pg.evaluate("scrollY"); x, y = b["x"] + b["width"] / 2, min(h - 60, b["y"] + b["height"] * .7)
            drag(x, y, x, y - 200); m = pg.evaluate("scrollY"); drag(x, h * .4, x, h * .4 + 150); chk(f"[{w}] scrolling with a finger on {name} scrolls and draws nothing", abs(m - y0) > 40 and count() == 0 and not pg.evaluate("!!document.querySelector('dialog[open]')"), f"{y0:.0f} -> {m:.0f}")
        fits = lambda ed: pg.evaluate("s=>{const d=document.querySelector(s),b=d.getBoundingClientRect();return b.width<=innerWidth+1&&b.height<=innerHeight+1&&d.scrollHeight<=d.clientHeight+1&&[...d.querySelectorAll('button')].filter(x=>x.offsetParent).every(x=>{const r=x.getBoundingClientRect();return r.left>=-1&&r.right<=innerWidth+1&&r.bottom<=innerHeight+1&&r.height>=43&&x.scrollWidth<=x.clientWidth+1})}", ed)
        # ---- photo ----
        pg.goto("http://127.0.0.1:8808/#redact"); pg.wait_for_timeout(1500); pg.set_input_files("#rd-file", FIX + "/tk/portrait.jpg"); pg.wait_for_selector("#rd-ed[open]"); pg.wait_for_timeout(600)
        b = pg.locator("#rd-canvas").bounding_box(); st = pg.locator("#rd-stage").bounding_box(); chk(f"[{w}] a photo opens in the editor, all of it in view", b["y"] >= st["y"] - 1 and b["y"] + b["height"] <= st["y"] + st["height"] + 1, f"{b['width']:.0f}x{b['height']:.0f}"); chk(f"[{w}] every button fits on the screen", fits("#rd-ed"))
        n = lambda: int(pg.inner_text("#rd-info").split()[0]) if "area" in pg.inner_text("#rd-info") else 0
        cx, cy = b["x"] + b["width"] / 2, b["y"] + b["height"] / 2; drag(cx, cy, cx + 4, cy + 3); chk(f"[{w}] a tiny slip makes no shape", n() == 0)
        pinch(cx, cy, 30, 75); z = pg.locator("#rd-canvas").bounding_box(); chk(f"[{w}] two fingers zoom the photo and draw nothing", z["width"] > b["width"] * 2 and n() == 0, f"{b['width']:.0f} -> {z['width']:.0f}")
        drag(cx - 40, cy - 40, cx + 50, cy + 40); chk(f"[{w}] one finger draws", n() == 1); pg.screenshot(path=OUT + f"/redact_editor_{w}.png")
        pg.go_back(); pg.wait_for_timeout(600); chk(f"[{w}] the phone's Back closes the editor and stays in Redact", not pg.evaluate("document.querySelector('#rd-ed').open") and pg.locator("#rd-view").is_visible() and n() == 1); pg.wait_for_selector("#rd-save button")
        pg.click("#rd-edit"); pg.wait_for_timeout(300); pg.click("#rd-clear"); pg.click("#rd-done"); pg.wait_for_timeout(600); chk(f"[{w}] Done does the same", pg.locator("#rd-view").is_visible() and "#redact" in pg.url)
        scrollover("#rd-edit", "the photo", n); pg.evaluate("document.querySelector('#rd-new').click()")
        # ---- PDF ----
        pg.set_input_files("#rp-file", FIX + "/pdf/statement.pdf"); pg.wait_for_selector("#rp-pages .pg"); pg.wait_for_timeout(1800); m = lambda: 0 if "Nothing" in pg.inner_text("#rp-info") else int(pg.inner_text("#rp-info").split(". ")[1].split()[0])
        scrollover("#rp-pages .pg .th", "a page", m); pg.evaluate("document.querySelector('#rp-pages').scrollIntoView()"); pg.wait_for_timeout(300); pg.screenshot(path=OUT + f"/redact_pages_{w}.png")
        pg.tap("#rp-pages .pg .th"); pg.wait_for_selector("#rp-ed[open]"); pg.wait_for_timeout(900); chk(f"[{w}] tapping a page opens it; every button fits", fits("#rp-ed")); b = pg.locator("#rp-canvas").bounding_box(); cx, cy = b["x"] + b["width"] / 2, b["y"] + b["height"] / 2
        pinch(cx, cy, 30, 75, 20); z = pg.locator("#rp-canvas").bounding_box(); chk(f"[{w}] two fingers zoom the page and draw nothing", z["width"] > b["width"] * 2 and m() == 0); drag(cx - 60, cy, cx + 60, cy + 40); chk(f"[{w}] one finger draws a box", m() == 1); pg.screenshot(path=OUT + f"/redact_page_{w}.png")
        pg.go_back(); pg.wait_for_timeout(600); chk(f"[{w}] Back returns to the pages, and the box shows there", not pg.evaluate("document.querySelector('#rp-ed').open") and "1 box" in pg.inner_text("#rp-pages .pg >> nth=0")); pg.go_back(); pg.wait_for_timeout(500)
        chk(f"[{w}] no errors, nothing sticks out", not errs and pg.evaluate("document.documentElement.scrollWidth-innerWidth") <= 0, str(errs[:2])); ctx.close()
    br.close()
finally: srv.terminate()
print("ALL PASSED" if ok else "SOME FAILED")
