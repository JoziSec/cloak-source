import os, sys; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__))); from _paths import *  # noqa
import sys, time, subprocess
from playwright.sync_api import sync_playwright
from PIL import Image
SRC = sys.argv[1] if len(sys.argv) > 1 else APP; OUT = OUT; ok = True
def check(c, m):
    global ok; ok &= bool(c); print(("PASS " if c else "FAIL ") + m)
srv = None
if SRC.endswith(".html"): URL = "file://" + SRC.replace(" ", "%20") + "#redact"; tag = "single"
else:
    srv = subprocess.Popen(["python3", "-m", "http.server", "8793", "--bind", "127.0.0.1", "-d", SRC], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL); time.sleep(1); URL = "http://127.0.0.1:8793/index.html#redact"; tag = "pwa"
orig = Image.open(FIX + "/fx/sample.jpg").convert("RGB")
try:
  with sync_playwright() as p:
    b = p.chromium.launch()
    for vp in ("phone", "pc"):
        mob = vp == "phone"
        ctx = b.new_context(viewport={"width": 390 if mob else 1280, "height": 844 if mob else 900}, device_scale_factor=2 if mob else 1, is_mobile=mob, has_touch=mob, accept_downloads=True, bypass_csp=True)
        ctx.add_init_script("window.showSaveFilePicker = undefined;")
        pg = ctx.new_page(); errs = []; pg.on("pageerror", lambda e: errs.append(str(e)))
        pg.goto(URL); pg.wait_for_timeout(1500)
        pg.set_input_files("#rd-file", FIX + "/fx/sample.jpg"); pg.wait_for_selector("#rd-work:not([hidden])"); pg.wait_for_timeout(700)
        check(pg.is_visible("#rd-shape [data-shape=free]"), f"[{vp}] FREEHAND button is there")
        def draw_free(pts_frac):
            pg.click("#rd-shape [data-shape=free]")
            bb = pg.locator("#rd-canvas").bounding_box(); P = [(bb["x"] + fx * bb["width"], bb["y"] + fy * bb["height"]) for fx, fy in pts_frac]
            pg.mouse.move(*P[0]); pg.mouse.down()
            for a, c in zip(P, P[1:] + [P[0]]):
                for t in range(1, 13): pg.mouse.move(a[0] + (c[0] - a[0]) * t / 12, a[1] + (c[1] - a[1]) * t / 12)
            pg.mouse.up(); pg.wait_for_timeout(400)
        # triangle: top-middle, bottom-right, bottom-left of the area x 0.2–0.6, y 0.2–0.7
        draw_free([(0.4, 0.2), (0.6, 0.7), (0.2, 0.7)])
        info = pg.inner_text("#rd-info"); check("1 area hidden" in info, f"[{vp}] drawing around something hides it: '{info[:40]}'")
        pg.screenshot(path=f"{OUT}/{tag}_{vp}_freehand.png")
        def save(name):
            pg.click("#rd-done"); pg.wait_for_selector("#rd-save button", timeout=15000); pg.wait_for_timeout(700)
            with pg.expect_download() as d: pg.click("#rd-save button:text-is('SAVE')")
            path = f"{OUT}/{tag}_{vp}_{name}.jpg"; d.value.save_as(path); return Image.open(path).convert("RGB")
        im = save("free_black"); W, H = im.size
        inside = im.getpixel((int(0.4 * W), int(0.55 * H))); corner = im.getpixel((int(0.23 * W), int(0.24 * H))); o_corner = orig.getpixel((int(0.23 * W), int(0.24 * H)))
        check(sum(inside) < 30, f"[{vp}] inside the drawn outline is blacked out {inside}")
        check(sum(abs(a - c) for a, c in zip(corner, o_corner)) < 30, f"[{vp}] outside the outline (corner of its box) is untouched {corner} vs original {o_corner}")
        # change the selected freehand shape to pixelate; move it
        tap = lambda fx, fy: (lambda b: pg.mouse.click(b["x"] + fx * b["width"], b["y"] + fy * b["height"]))(pg.locator("#rd-canvas").bounding_box())
        pg.click("#rd-edit"); pg.wait_for_timeout(300); tap(.4, .55); pg.click("#rd-mode [data-mode=pixel]"); pg.wait_for_timeout(300)
        im2 = save("free_pixel"); px = im2.getpixel((int(0.4 * W), int(0.55 * H)))
        check(sum(px) > 60, f"[{vp}] switching the selected shape to PIXELATE works {px}")
        pg.click("#rd-edit"); pg.wait_for_timeout(300); bb = pg.locator("#rd-canvas").bounding_box()
        pg.mouse.move(bb["x"] + 0.4 * bb["width"], bb["y"] + 0.55 * bb["height"]); pg.mouse.down(); pg.mouse.move(bb["x"] + 0.7 * bb["width"], bb["y"] + 0.55 * bb["height"], steps=8); pg.mouse.up(); pg.wait_for_timeout(400)
        pg.click("#rd-mode [data-mode=black]"); pg.wait_for_timeout(300)
        im3 = save("free_moved"); a = im3.getpixel((int(0.7 * W), int(0.55 * H))); b0 = im3.getpixel((int(0.4 * W), int(0.55 * H)))
        check(sum(a) < 30 and sum(b0) > 60, f"[{vp}] moving the freehand shape moves the black-out with it {a} / old spot {b0}")
        # a quick tap or tiny scribble doesn't make a shape
        pg.click("#rd-edit"); pg.wait_for_timeout(300); pg.click("#rd-undo"); pg.click("#rd-undo"); pg.wait_for_timeout(200)
        draw_free([(0.5, 0.5), (0.505, 0.505), (0.5, 0.51)])
        check("nothing hidden" in pg.inner_text("#rd-info"), f"[{vp}] a tiny scribble doesn't hide anything: '{pg.inner_text('#rd-info')[:40]}'")
        check(not errs, f"[{vp}] no page errors: {errs or 'none'}")
        ctx.close()
    b.close()
finally:
    if srv: srv.terminate()
print("ALL PASSED" if ok else "SOME FAILED")
