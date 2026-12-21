import os, sys; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__))); from _paths import *  # noqa
import subprocess, time, os, sys, re
import numpy as np
from PIL import Image
from pypdf import PdfReader
from playwright.sync_api import sync_playwright
APP = sys.argv[1] if len(sys.argv) > 1 else globals()["APP"]; SINGLE = APP.endswith(".html"); PORT = 8831
OUT = OUT + "/"; os.makedirs(OUT, exist_ok=True)
if SINGLE: URL = "file://" + APP.replace(" ", "%20"); srv = None
else:
    srv = subprocess.Popen(["python3", "-m", "http.server", str(PORT), "--bind", "127.0.0.1", "-d", APP], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL); time.sleep(1); URL = f"http://127.0.0.1:{PORT}/"
res = []
def ok(n, c, i=""): res.append(bool(c)); print(("PASS " if c else "FAIL ") + n + (f"  [{i}]" if i else ""), flush=True)
try:
  with sync_playwright() as pw:
    br = pw.chromium.launch()
    for dev, opts in [("pc", dict(viewport={"width": 1440, "height": 900})), ("phone", dict(viewport={"width": 390, "height": 844}, device_scale_factor=2, is_mobile=True, has_touch=True))]:
        ctx = br.new_context(accept_downloads=True, **opts); ctx.add_init_script("window.showSaveFilePicker && (window.showSaveFilePicker = () => Promise.reject(new Error('x')))"); pg = ctx.new_page(); errs = []
        pg.on("pageerror", lambda e: errs.append(str(e))); pg.on("console", lambda m: m.type == "error" and errs.append(m.text))
        pg.goto(URL + "#pdf"); pg.set_input_files("#pd-file", [FIX + "/tk/three.pdf"])
        pg.wait_for_function("() => document.querySelectorAll('#pd-pages .pg').length===3", timeout=90000)
        def ink_on_pad(): return pg.evaluate("(() => { const c = document.querySelector('#sig-pad'), d = c.getContext('2d').getImageData(0,0,c.width,c.height).data; let n = 0; for (let i = 3; i < d.length; i += 4) if (d[i] > 100) n++; return n; })()")
        def draw_sig():
            pb = pg.locator("#sig-pad").bounding_box()
            pg.mouse.move(pb["x"] + pb["width"] * .12, pb["y"] + pb["height"] * .7); pg.mouse.down()
            for i in range(1, 25): pg.mouse.move(pb["x"] + pb["width"] * (.12 + i * .03), pb["y"] + pb["height"] * (.7 - .45 * ((i % 4) / 4)))
            pg.mouse.up()
        def sign(page, thick, shot=None):
            pg.click("#pd-sign"); pg.select_option("#sig-page", page); pg.click("#sig-kind [data-k=draw]"); pg.click("#sig-clr")
            pg.click("#sig-thick [data-w='8']"); draw_sig()
            counts = {}
            for w in ("4", "8", "14"): pg.click(f"#sig-thick [data-w='{w}']"); pg.wait_for_timeout(100); counts[w] = ink_on_pad()
            pg.click(f"#sig-thick [data-w='{thick}']")
            if shot: pg.locator("#sigdlg").screenshot(path=shot)
            pg.click("#sig-next"); pg.locator("#sig-step2").wait_for(state="visible"); pg.click("#sig-apply")
            pg.locator("#pvdlg[open]").wait_for(timeout=30000); pg.click("#pvx"); pg.wait_for_timeout(200)
            return counts
        c = sign("p0", "4")
        ok(f"{dev}: changing the pen redraws the same signature thinner/thicker", c["4"] < c["8"] < c["14"] and c["14"] > c["4"] * 2, str(c))
        sign("p2", "14", shot=f"{OUT}sig_thick_{dev}.png")
        # typed text: page 2 gets bold text, plain text on page 1 too
        def text(page, s, bold):
            pg.click("#pd-sign"); pg.select_option("#sig-page", page); pg.click("#sig-kind [data-k=text]"); pg.fill("#sig-text", s)
            pg.locator("#sig-bold").set_checked(bold)
            if bold: pg.locator("#sigdlg").screenshot(path=f"{OUT}sig_bold_{dev}.png")
            pg.click("#sig-next"); pg.locator("#sig-step2").wait_for(state="visible"); pg.click("#sig-apply")
            pg.locator("#pvdlg[open]").wait_for(timeout=30000); pg.click("#pvx"); pg.wait_for_timeout(200)
        text("p1", "Bold Name", True); text("p1", "Plain Name", False)
        pg.click("#pd-save"); pg.locator("#pd-out button", has_text="SAVE TO…").wait_for(timeout=60000)
        with pg.expect_download() as d: pg.locator("#pd-out button", has_text="SAVE TO…").click()
        p = OUT + f"thick_{dev}.pdf"; d.value.save_as(p)
        r = PdfReader(p)
        fonts = [sorted(str(f["/BaseFont"]) for f in (pg_.get("/Resources", {}).get("/Font", {}) or {}).values()) for pg_ in [x.get_object() if hasattr(x, "get_object") else x for x in r.pages]]
        t = [x.extract_text() for x in r.pages]
        ok(f"{dev}: bold text saved as real bold font, selectable", "Bold Name" in t[1] and "/Helvetica-Bold" in fonts[1], f"{fonts[1]} {t[1]!r}")
        ok(f"{dev}: plain text next to it still regular Helvetica", "Plain Name" in t[1] and fonts[1].count("/Helvetica") >= 1 and "/Helvetica-Bold" in fonts[1], f"{fonts[1]}")
        # thin signature on page 1 vs thick on page 3: count ink in the saved, printed PDF
        def ink(n):
            subprocess.run(["pdftoppm", "-f", str(n), "-l", str(n), "-r", "100", "-png", p, OUT + f"thk{n}"], check=True)
            f = [x for x in os.listdir(OUT) if x.startswith(f"thk{n}") and x.endswith(".png")][0]
            a = np.array(Image.open(OUT + f).convert("L")); os.remove(OUT + f); return int((a[int(a.shape[0] * .55):, :] < 140).sum())
        thin, thick = ink(1), ink(3)
        ok(f"{dev}: THICK signature has much more ink in the saved PDF than THIN", thick > thin * 2, f"thin={thin} thick={thick}")
        ok(f"{dev}: no errors", not errs, "; ".join(errs[:2]))
        ctx.close()
    br.close()
finally:
    if srv: srv.terminate()
print(f"{sum(res)}/{len(res)} passed")
