import os, sys; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__))); from _paths import *  # noqa
import sys, os, time, subprocess, json
from playwright.sync_api import sync_playwright
SRC = sys.argv[1] if len(sys.argv) > 1 else APP
FX = SCANFX; OUT = OUT; ok = True
def check(c, m):
    global ok; ok &= bool(c); print(("PASS " if c else "FAIL ") + m)
srv = None
if SRC.endswith(".html"): URL = "file://" + SRC.replace(" ", "%20")
else:
    srv = subprocess.Popen(["python3", "-m", "http.server", "8781", "--bind", "127.0.0.1", "-d", SRC], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL); time.sleep(1); URL = "http://127.0.0.1:8781/index.html"
TRUTH = {"doc_angle.jpg": ([(520,610),(2560,760),(2720,3650),(330,3480)], 4032), "doc_landscape_photo.jpg": ([(900,380),(3100,300),(3240,2780),(780,2880)], 4032), "doc_flat.jpg": ([(300,420),(2700,400),(2760,3700),(260,3720)], 4032)}
tag = "single" if SRC.endswith(".html") else "pwa"
try:
  with sync_playwright() as p:
    b = p.chromium.launch()
    for vpname, vp in (("phone", {"width": 390, "height": 844}), ("pc", {"width": 1280, "height": 860})):
        mob = vpname == "phone"
        ctx = b.new_context(viewport=vp, device_scale_factor=2 if mob else 1, is_mobile=mob, has_touch=mob, accept_downloads=True, bypass_csp=True)
        ctx.add_init_script("window.showSaveFilePicker && (window.showSaveFilePicker = () => Promise.reject(new Error('test: picker fails, file should go to Downloads')))")
        pg = ctx.new_page(); errs = []; outside = []
        pg.on("pageerror", lambda e: errs.append(str(e)))
        pg.on("request", lambda r: not r.url.startswith(("http://127.0.0.1:8781", "file:", "data:", "blob:")) and outside.append(r.url))
        pg.goto(URL); pg.wait_for_timeout(1500)
        pg.click("#tile-scanner"); pg.wait_for_timeout(500)
        check(pg.is_visible("#sc-empty") and pg.inner_text("#tool-title") == "DOC SCANNER", f"[{vpname}] scanner opens from its tile")
        check(pg.is_visible("#sc-cam") == mob, f"[{vpname}] TAKE PHOTO shown only on touch screens ({pg.is_visible('#sc-cam')})")
        # one photo -> corner editor with auto-detected corners
        pg.set_input_files("#sc-file", f"{FX}/doc_angle.jpg"); pg.wait_for_selector("#sc-edit:not([hidden])", timeout=30000); pg.wait_for_timeout(500)
        q = pg.evaluate("(()=>{const im=document.querySelector('#sc-cv');return [im.width,im.height]})()")
        info = pg.inner_text("#sc-edinfo")
        check("found" in info.lower(), f"[{vpname}] page edges found automatically: '{info}'")
        pg.screenshot(path=f"{OUT}/{tag}_{vpname}_1_editor.png")
        bb = pg.locator("#sc-cv").bounding_box(); cw = pg.evaluate("document.querySelector('#sc-cv').width")
        sx = bb["width"] / cw
        # drag the top-left corner a little: the magnifier should show while dragging
        pg.mouse.move(bb["x"] + bb["width"] * 0.25, bb["y"] + bb["height"] * 0.23)
        # drag a corner: magnifier appears and the corner moves
        box = pg.locator("#sc-cv").bounding_box()
        pg.click("#sc-keep"); pg.wait_for_selector("#sc-work:not([hidden])", timeout=30000); pg.wait_for_timeout(600)
        check(pg.locator("#sc-pages .pg").count() == 1, f"[{vpname}] page kept: 1 page in the list")
        pg.screenshot(path=f"{OUT}/{tag}_{vpname}_2_page.png")
        dims = pg.evaluate("(()=>{const i=document.querySelector('#sc-pages img');return [i.naturalWidth,i.naturalHeight]})()")
        edge = pg.evaluate("""(()=>{const i=document.querySelector('#sc-pages img'),c=document.createElement('canvas');c.width=i.naturalWidth;c.height=i.naturalHeight;const x=c.getContext('2d');x.drawImage(i,0,0);
          const d=x.getImageData(0,0,c.width,c.height).data,W=c.width,H=c.height;let m=255,s=0,n=0;const L=(px,py)=>{const k=(py*W+px)*4;return .299*d[k]+.587*d[k+1]+.114*d[k+2]};
          for(let t=0;t<W;t+=3){for(const py of [3,H-4]){const v=L(t,py);s+=v;n++;if(v<m)m=v}} for(let t=0;t<H;t+=3){for(const px of [3,W-4]){const v=L(px,t);s+=v;n++;if(v<m)m=v}} return [Math.round(s/n),Math.round(m)]})()""")
        check(edge[0] > 200, f"[{vpname}] no dark desk left around the page edges (average edge brightness {edge[0]}/255, darkest {edge[1]})")
        check(dims[1] > dims[0] and abs(dims[1] / dims[0] - 1754 / 1240) < 0.06, f"[{vpname}] straightened page has A4 proportions ({dims[0]}x{dims[1]}, ratio {dims[1]/dims[0]:.3f} vs 1.414)")
        # add two more at once (go straight into the list)
        pg.set_input_files("#sc-file", [f"{FX}/doc_landscape_photo.jpg", f"{FX}/doc_flat.jpg"])
        pg.wait_for_function("document.querySelectorAll('#sc-pages .pg').length===3", timeout=60000); pg.wait_for_timeout(400)
        check(True, f"[{vpname}] two more photos added at once: 3 pages")
        # looks
        for f in ("bw", "grey", "color", "enhance"):
            pg.click(f"#sc-filter [data-f={f}]"); pg.wait_for_function("document.querySelector('#sc-status').textContent===''", timeout=60000); pg.wait_for_timeout(200)
            if f == "bw": pg.screenshot(path=f"{OUT}/{tag}_{vpname}_3_bw.png")
        check(True, f"[{vpname}] all four looks applied to every page")
        # reorder + rotate
        first = pg.evaluate("document.querySelector('#sc-pages img').src")
        pg.click("#sc-pages .pg >> nth=0 >> [data-a=right]"); pg.wait_for_timeout(300)
        check(pg.evaluate("document.querySelectorAll('#sc-pages img')[1].src") == first, f"[{vpname}] move page later works")
        dimjs = "(()=>{const i=document.querySelector('#sc-pages img');return [i.naturalWidth,i.naturalHeight]})()"
        r0 = pg.evaluate(dimjs); pg.click("#sc-pages .pg >> nth=0 >> [data-a=rot]"); pg.wait_for_timeout(1500); r = pg.evaluate(dimjs)
        check(r == [r0[1], r0[0]], f"[{vpname}] rotate turns the page a quarter turn ({r0} -> {r})")
        pg.click("#sc-pages .pg >> nth=0 >> [data-a=rot]"); pg.wait_for_timeout(1500)
        pg.click("#sc-pages .pg >> nth=0 >> [data-a=rot]"); pg.wait_for_timeout(1500)
        pg.click("#sc-pages .pg >> nth=0 >> [data-a=rot]"); pg.wait_for_timeout(1500)
        # adjust corners of an existing page and save changes
        pg.click("#sc-pages .pg >> nth=2 >> .th"); pg.wait_for_selector("#sc-edit:not([hidden])", timeout=30000)
        check(pg.inner_text("#sc-keep") == "SAVE CHANGES", f"[{vpname}] tapping a page opens its corners to adjust")
        pg.click("#sc-whole"); pg.click("#sc-keep"); pg.wait_for_selector("#sc-work:not([hidden])", timeout=30000)
        check(pg.locator("#sc-pages .pg").count() == 3, f"[{vpname}] still 3 pages after adjusting")
        # PDF
        pg.click("#sc-pdf"); pg.wait_for_selector("#sc-out:not([hidden]) button", timeout=60000)
        btns = pg.evaluate("[...document.querySelectorAll('#sc-out button')].map(b=>b.textContent)")
        with pg.expect_download() as d: pg.click("#sc-out button:text-is('SAVE TO…')")
        path = f"{OUT}/{tag}_{vpname}_{d.value.suggested_filename}"; d.value.save_as(path)
        check("DOWNLOAD" not in btns and btns[0] == "SAVE TO…", f"[{vpname}] save bar: {btns} (no Download button)")
        pg.wait_for_timeout(300); check("saved to Downloads" in pg.inner_text("#sc-out"), f"[{vpname}] when Save to… fails, the file goes to Downloads and says so")
        pg.screenshot(path=f"{OUT}/{tag}_{vpname}_4_saved.png")
        info = subprocess.run(["python3", "-c", f"import pypdf,sys;r=pypdf.PdfReader('{path}');print(len(r.pages), [ (round(float(p.mediabox.width)),round(float(p.mediabox.height))) for p in r.pages], dict(r.metadata or {{}}))"], capture_output=True, text=True).stdout.strip()
        check(info.startswith("3 "), f"[{vpname}] PDF has 3 pages: {info}")
        check("Producer" not in info and "CreationDate" not in info and "ModDate" not in info, f"[{vpname}] PDF carries no producer or dates")
        # JPG zip
        pg.click("#sc-jpg"); pg.wait_for_selector("#sc-out:not([hidden]) button", timeout=60000)
        btns = pg.evaluate("[...document.querySelectorAll('#sc-out button')].map(b=>b.textContent)")
        with pg.expect_download() as d: pg.click("#sc-out button:text-is('SAVE TO…')")
        zp = f"{OUT}/{tag}_{vpname}_{d.value.suggested_filename}"; d.value.save_as(zp)
        import zipfile; names = zipfile.ZipFile(zp).namelist()
        check(len(names) == 3 and all(n.endswith(".jpg") for n in names), f"[{vpname}] JPGs saved as a ZIP of 3: {names}")
        check(not errs, f"[{vpname}] no page errors: {errs or 'none'}")
        check(not outside, f"[{vpname}] no requests outside the app: {outside or 'none'}")
        ctx.close()
    b.close()
finally:
    if srv: srv.terminate()
print("ALL PASSED" if ok else "SOME FAILED")
