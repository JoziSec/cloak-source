import os, sys; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__))); from _paths import *  # noqa
import sys, time, subprocess, io
from playwright.sync_api import sync_playwright
from PIL import Image
SRC = sys.argv[1] if len(sys.argv) > 1 else APP; FX = FIX + "/fx"; OUT = OUT; ok = True
import os; os.makedirs(OUT, exist_ok=True)
def check(c, m):
    global ok; ok &= bool(c); print(("PASS " if c else "FAIL ") + m)
srv = None
if SRC.endswith(".html"): URL = "file://" + SRC.replace(" ", "%20") + "#convert"; tag = "single"
else:
    srv = subprocess.Popen(["python3", "-m", "http.server", "8791", "--bind", "127.0.0.1", "-d", SRC], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL); time.sleep(1); URL = "http://127.0.0.1:8791/index.html#convert"; tag = "pwa"
try:
  with sync_playwright() as p:
    b = p.chromium.launch()
    for vp in ("phone", "pc"):
        mob = vp == "phone"
        ctx = b.new_context(viewport={"width": 390 if mob else 1280, "height": 844 if mob else 900}, device_scale_factor=2 if mob else 1, is_mobile=mob, has_touch=mob, accept_downloads=True, bypass_csp=True)
        ctx.add_init_script("window.showSaveFilePicker = undefined;")   # one SAVE button that downloads
        pg = ctx.new_page(); errs = []; pg.on("pageerror", lambda e: errs.append(str(e)))
        pg.goto(URL); pg.wait_for_timeout(1500)
        pg.click("#cv-mode [data-m=exact]"); pg.wait_for_timeout(200)
        check(pg.is_visible("#cv-exactbox") and pg.is_hidden("#cv-keepbox"), f"[{vp}] EXACT SIZE shows the size controls and hides longest side")
        pg.select_option("#cv-preset", "1500x500"); pg.wait_for_timeout(200)
        check(pg.input_value("#cv-wn") == "1500" and pg.input_value("#cv-hn") == "500", f"[{vp}] preset X header fills 1500 × 500")
        pv = pg.evaluate("(()=>{const c=document.querySelector('#cv-prev');return c.width/c.height})()")
        check(abs(pv - 3) < 0.05, f"[{vp}] preview box has the banner's shape ({pv:.2f}:1)")
        # lock + slider
        pg.check("#cv-lock"); pg.fill("#cv-wn", "3000"); pg.dispatch_event("#cv-wn", "change"); pg.wait_for_timeout(200)
        check(pg.input_value("#cv-hn") == "1000", f"[{vp}] lock keeps the shape: width 3000 → height {pg.input_value('#cv-hn')}")
        pg.click("#cv-swap"); pg.wait_for_timeout(200)
        check(pg.input_value("#cv-wn") == "1000" and pg.input_value("#cv-hn") == "3000", f"[{vp}] swap turns it round ({pg.input_value('#cv-wn')}×{pg.input_value('#cv-hn')})")
        pg.uncheck("#cv-lock"); pg.select_option("#cv-preset", "1500x500")
        # crop to fill, keep top vs bottom
        def convert_one(label):
            pg.click("#cv-clear") if pg.is_visible("#cv-clear") else None
            pg.set_input_files("#cv-file", f"{FX}/sample.jpg"); pg.wait_for_selector("#cv-list .cvrow button", timeout=30000); pg.wait_for_timeout(300)
            with pg.expect_download() as d: pg.click("#cv-list .cvrow button:text-is('SAVE')")
            path = f"{OUT}/{tag}_{vp}_{label}_{d.value.suggested_filename}"; d.value.save_as(path); return Image.open(path).convert("RGB"), d.value.suggested_filename, pg.inner_text("#cv-list .cvrow .nm span")
        pg.select_option("#cv-anchor", "t"); im_t, n, note = convert_one("top")
        check(im_t.size == (1500, 500), f"[{vp}] crop to fill makes exactly 1500×500 ({im_t.size}, {n}, '{note}')")
        check(n == "sample_1500x500.jpg", f"[{vp}] file name says the size: {n}")
        pg.screenshot(path=f"{OUT}/{tag}_{vp}_exact.png")
        pg.select_option("#cv-anchor", "b"); im_b, _, _ = convert_one("bottom")
        lum = lambda im: sum(im.getpixel((750, 490))) / 3
        check(lum(im_t) > lum(im_b) + 40, f"[{vp}] keeping the top shows sky at the bottom edge, keeping the bottom shows the mountain ({lum(im_t):.0f} vs {lum(im_b):.0f})")
        # fit inside with a background colour
        pg.click("#cv-fit [data-fit=contain]"); pg.wait_for_timeout(200)
        check(pg.is_visible("#cv-bgbox") and pg.is_hidden("#cv-anchorbox"), f"[{vp}] FIT INSIDE offers a background colour")
        pg.evaluate("(()=>{const i=document.querySelector('#cv-bg');i.value='#ff00ff';i.dispatchEvent(new Event('input',{bubbles:true}))})()")
        check(pg.is_visible("#cv-redo"), f"[{vp}] changing settings after converting offers APPLY NEW SETTINGS TO ALL")
        pg.click("#cv-redo"); pg.wait_for_selector("#cv-list .cvrow button", timeout=30000); pg.wait_for_timeout(300)
        with pg.expect_download() as d: pg.click("#cv-list .cvrow button:text-is('SAVE')")
        pth = f"{OUT}/{tag}_{vp}_contain.jpg"; d.value.save_as(pth); im_c = Image.open(pth).convert("RGB")
        px = im_c.getpixel((10, 250)); check(im_c.size == (1500, 500) and px[0] > 200 and px[1] < 60 and px[2] > 200, f"[{vp}] fit inside: photo in the middle, chosen background at the sides {px}")
        pg.click("#cv-fit [data-fit=stretch]"); pg.click("#cv-redo"); pg.wait_for_selector("#cv-list .cvrow button", timeout=30000)
        check("stretched" in pg.inner_text("#cv-list .cvrow .nm span"), f"[{vp}] stretch works: '{pg.inner_text('#cv-list .cvrow .nm span')}'")
        # back to longest side: old behaviour unchanged
        pg.click("#cv-mode [data-m=keep]"); pg.click("#cv-redo"); pg.wait_for_selector("#cv-list .cvrow button", timeout=30000)
        nt = pg.inner_text("#cv-list .cvrow .nm span"); check("900×600" in nt, f"[{vp}] LONGEST SIDE mode still keeps the photo's own shape: '{nt}'")
        check(not errs, f"[{vp}] no page errors: {errs or 'none'}")
        check(not pg.evaluate("document.documentElement.scrollWidth > innerWidth"), f"[{vp}] no sideways scrolling")
        ctx.close()
    b.close()
finally:
    if srv: srv.terminate()
print("ALL PASSED" if ok else "SOME FAILED")
