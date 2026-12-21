import os, sys; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__))); from _paths import *  # noqa
import subprocess, time, os, sys
import numpy as np
from PIL import Image
from playwright.sync_api import sync_playwright
OUT = OUT + "/"; ok = True
def chk(n, c, i=""):
    global ok; ok &= bool(c); print(("PASS " if c else "FAIL ") + n + (f"  [{i}]" if i else ""))
srv = subprocess.Popen(["python3", "-m", "http.server", "8802", "--bind", "127.0.0.1", "-d", APP], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL); time.sleep(1)
def found(pdf, page):
    for f in os.listdir(OUT):
        if f.startswith("ms-"): os.remove(OUT + f)
    subprocess.run(["pdftoppm", "-f", str(page), "-l", str(page), "-r", "50", "-png", pdf, OUT + "ms"], check=True)
    f = [x for x in os.listdir(OUT) if x.startswith("ms-")][0]
    a = np.array(Image.open(OUT + f).convert("RGB")).astype(int); h, w = a.shape[:2]
    ys, xs = np.where((a[..., 2] - a[..., 0]) > 60)
    return (xs.mean() / w, ys.mean() / h, len(xs)) if len(xs) else (-1, -1, 0)
try:
  with sync_playwright() as pw:
    br = pw.chromium.launch()
    cases = [("phone 390", 390, 844, 3, True), ("phone 360", 360, 740, 3, True), ("small phone 320", 320, 640, 2, True), ("PC 1920", 1920, 1080, 1, False)]
    for label, w, h, dpr, mob in cases:
        for kind in ("draw",):
          for pageno, target in ((1, (0.5, 0.45)),):  # page 2 is shown turned (rotated 90)
            ctx = br.new_context(viewport={"width": w, "height": h}, device_scale_factor=dpr, is_mobile=mob, has_touch=mob, accept_downloads=True)
            ctx.add_init_script("window.showSaveFilePicker && (window.showSaveFilePicker = () => Promise.reject(new Error('x')))")
            pg = ctx.new_page(); pg.goto("http://127.0.0.1:8802/#pdf"); pg.wait_for_timeout(1500)
            pg.set_input_files("#pd-file", FIX + "/tk/three.pdf"); pg.wait_for_function("() => document.querySelectorAll('#pd-pages .pg').length===3", timeout=60000)
            pg.click("#pd-sign"); pg.click(f"#sig-kind [data-k={kind}]"); pg.select_option("#sig-page", f"p{pageno-1}"); pg.click("#sig-ink [data-ink='#1f3fbf']")
            if kind == "draw":
                pb = pg.locator("#sig-pad").bounding_box()
                pg.mouse.move(pb["x"] + pb["width"] * .1, pb["y"] + pb["height"] * .6); pg.mouse.down()
                for i in range(1, 25): pg.mouse.move(pb["x"] + pb["width"] * (.1 + i * .03), pb["y"] + pb["height"] * (.6 - .3 * ((i % 5) / 5)))
                pg.mouse.up()
            else:
                pg.fill("#sig-text", "Jane Doe")
            pg.click("#sig-next"); pg.locator("#sig-step2").wait_for(state="visible"); pg.wait_for_timeout(300)
            cb = pg.locator("#sig-pagecv").bounding_box(); bb = pg.locator("#sig-box").bounding_box()
            # drag the box so its centre lands on the target spot of the page, as a person would
            tx, ty = cb["x"] + cb["width"] * target[0], cb["y"] + cb["height"] * target[1]
            sx, sy = bb["x"] + bb["width"] / 2, bb["y"] + bb["height"] / 2
            pg.mouse.move(sx, sy); pg.mouse.down(); pg.mouse.move(tx, ty, steps=10); pg.mouse.up(); pg.wait_for_timeout(200)
            bb = pg.locator("#sig-box").bounding_box()
            fx, fy = (bb["x"] + bb["width"] / 2 - cb["x"]) / cb["width"], (bb["y"] + bb["height"] / 2 - cb["y"]) / cb["height"]
            shrunk = pg.evaluate("(() => { const c = document.querySelector('#sig-pagecv'); return [c.width, Math.round(c.getBoundingClientRect().width)]; })()")
            pg.click("#sig-apply"); pg.locator("#pvdlg[open]").wait_for(); pg.click("#pvx")
            pg.click("#pd-save"); pg.locator("#pd-out button", has_text="SAVE TO…").wait_for(timeout=60000)
            with pg.expect_download() as d: pg.locator("#pd-out button", has_text="SAVE TO…").click()
            p = OUT + "ms.pdf"; d.value.save_as(p)
            cx, cy, n = found(p, pageno)
            chk(f"[{label}] {kind} on page {pageno}{' (turned)' if pageno == 2 else ''}: saved where it was shown", n > 10 and abs(cx - fx) < .05 and abs(cy - fy) < .05 and abs(fx - target[0]) < .02 and abs(fy - target[1]) < .02, f"shown=({fx:.2f},{fy:.2f}) saved=({cx:.2f},{cy:.2f}) canvas px/shown={shrunk}")
            ctx.close()
    br.close()
finally: srv.terminate()
print("ALL PASSED" if ok else "SOME FAILED")
