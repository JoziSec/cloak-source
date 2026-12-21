import os, sys; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__))); from _paths import *  # noqa
import subprocess, time
from playwright.sync_api import sync_playwright
ok = True
def chk(n, c, i=""):
    global ok; ok &= bool(c); print(("PASS " if c else "FAIL ") + n + (f"  [{i}]" if i else ""))
srv = subprocess.Popen(["python3", "-m", "http.server", "8808", "--bind", "127.0.0.1", "-d", APP], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL); time.sleep(1)
try:
  with sync_playwright() as pw:
    br = pw.chromium.launch()
    for w, h in ((390, 844), (360, 740)):
      for photo in (FIX + "/tk/portrait.jpg", FIX + "/fx/sample.jpg"):
        ctx = br.new_context(viewport={"width": w, "height": h}, device_scale_factor=3, is_mobile=True, has_touch=True)
        pg = ctx.new_page(); cdp = ctx.new_cdp_session(pg)
        def touch(x0, y0, x1, y1):
            cdp.send("Input.dispatchTouchEvent", {"type": "touchStart", "touchPoints": [{"x": x0, "y": y0}]})
            for i in range(1, 13): cdp.send("Input.dispatchTouchEvent", {"type": "touchMove", "touchPoints": [{"x": x0 + (x1 - x0) * i / 12, "y": y0 + (y1 - y0) * i / 12}]}); pg.wait_for_timeout(16)
            cdp.send("Input.dispatchTouchEvent", {"type": "touchEnd", "touchPoints": []}); pg.wait_for_timeout(700)
        pg.goto("http://127.0.0.1:8808/#redact"); pg.wait_for_timeout(1500)
        pg.set_input_files("#rd-file", photo); pg.wait_for_timeout(1200)
        cb = pg.locator("#rd-canvas").bounding_box(); name = f"[{w} {'portrait' if 'portrait' in photo else 'landscape'}]"
        chk(f"{name} photo takes at most ~55% of the screen height", cb["height"] <= h * 0.56 + 1, f"{cb['height']:.0f} of {h}")
        # finger outside the photo: beside it if there's a margin, otherwise just above it
        fx, fy = (12, cb["y"] + cb["height"] / 2) if cb["x"] > 24 else (w / 2, max(30, cb["y"] - 30))
        y0 = pg.evaluate("scrollY"); touch(fx, fy, fx, fy + 260); y1 = pg.evaluate("scrollY")
        chk(f"{name} finger swipe outside the photo scrolls up toward the settings", y1 < y0 - 50 or (y0 > 0 and y1 == 0), f"scrollY {y0:.0f} -> {y1:.0f} (finger at {fx:.0f},{fy:.0f})")
        pg.evaluate("scrollTo(0,0)"); pg.locator("#rd-canvas").scroll_into_view_if_needed(); pg.wait_for_timeout(300); cb = pg.locator("#rd-canvas").bounding_box()
        touch(cb["x"] + 80, cb["y"] + 80, cb["x"] + 85, cb["y"] + 84)
        chk(f"{name} tiny finger slip on the photo makes no shape", "nothing hidden" in pg.inner_text("#rd-info"), pg.inner_text("#rd-info"))
        touch(cb["x"] + 30, cb["y"] + 30, cb["x"] + 150, cb["y"] + 130)
        chk(f"{name} a real finger drag draws a shape", "1 area" in pg.inner_text("#rd-info"), pg.inner_text("#rd-info"))
        if w == 390 and "portrait" in photo:
            pg.evaluate("scrollTo(0,0)"); pg.wait_for_timeout(200); pg.locator("#rd-canvas").scroll_into_view_if_needed(); pg.wait_for_timeout(300); pg.screenshot(path=OUT + "/redact_phone.png")
        ctx.close()
    br.close()
finally: srv.terminate()
print("ALL PASSED" if ok else "SOME FAILED")
