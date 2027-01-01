import os, sys; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__))); from _paths import *  # noqa
import subprocess, time, sys, os, io, zipfile, json, re
import numpy as np, cv2
from PIL import Image
from pypdf import PdfReader
from playwright.sync_api import sync_playwright

def nav(pg, t):   # go to a tool the way a user does: back to the home screen, then tap its tile
    if pg.locator("#home-btn").is_visible(): pg.click("#home-btn"); pg.wait_for_timeout(150)
    pg.click(f"#tile-{t}"); pg.wait_for_timeout(200)
APP, PORT = (sys.argv[1] if len(sys.argv) > 1 else APP), int(sys.argv[2]) if len(sys.argv) > 2 else 8773
SINGLE = APP.endswith(".html")
FX = FIX + "/fx/"; TK = FIX + "/tk/"; OUT = OUT + "/"; os.makedirs(OUT, exist_ok=True)
if SINGLE: URL = "file://" + APP; srv = None
else:
    srv = subprocess.Popen(["python3", "-m", "http.server", str(PORT), "--bind", "127.0.0.1", "-d", APP], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    time.sleep(1); URL = f"http://127.0.0.1:{PORT}/"
res = []
def ok(name, cond, info=""):
    res.append((name, bool(cond))); print(("PASS " if cond else "FAIL ") + name + (f"  [{info}]" if info else ""), flush=True)
def dl(pg, click, name):
    with pg.expect_download(timeout=90000) as d: click()
    p = OUT + name; d.value.save_as(p); return p, d.value.suggested_filename
def rdsave(pg, name):  # leave the photo editor, save, and open it again
    pg.click("#rd-done"); pg.wait_for_timeout(800); r = dl(pg, lambda: dlbtn(pg, "#rd-save").click(), name); pg.click("#rd-edit"); pg.wait_for_timeout(300); return r
def dlbtn(pg, scope): return pg.locator(scope + " button", has_text=re.compile(r"^(SAVE TO…|SAVE)$")).first
try:
  with sync_playwright() as pw:
    br = pw.chromium.launch()
    ctx = br.new_context(viewport={"width": int(os.environ.get("VW", 1280)), "height": int(os.environ.get("VH", 900))}, accept_downloads=True)
    ctx.add_init_script("window.showSaveFilePicker && (window.showSaveFilePicker = () => Promise.reject(new Error('no picker in test')))")
    pg = ctx.new_page(); errs = []; outside = []
    ctx.on("request", lambda r: (not r.url.startswith(("blob:", "data:", "file:", f"http://127.0.0.1:{PORT}/"))) and outside.append(r.url))
    pg.on("pageerror", lambda e: errs.append(str(e)))
    pg.on("console", lambda m: m.type == "error" and errs.append(m.text))
    pg.goto(URL); pg.locator("#pick").filter(has_text="CHOOSE FILES").wait_for(state="attached", timeout=60000); pg.evaluate("document.body.classList.contains('in-tool') || go('clean','push')")

    # ---------------- REDACT ----------------
    nav(pg, "redact"); pg.set_input_files("#rd-file", FX + "sample.jpg"); pg.locator("#rd-work").wait_for(state="visible")
    pg.wait_for_function("() => document.querySelector('#rd-info').textContent.includes('×')")
    W, H = pg.evaluate("[document.querySelector('#rd-canvas').width, document.querySelector('#rd-canvas').height]")
    pg.locator("#rd-canvas").scroll_into_view_if_needed(); pg.wait_for_timeout(300); box = pg.locator("#rd-canvas").bounding_box()
    def drag(fx0, fy0, fx1, fy1):
        global box
        pg.locator("#rd-canvas").scroll_into_view_if_needed(); box = pg.locator("#rd-canvas").bounding_box()
        pg.mouse.move(box["x"] + box["width"] * fx0, box["y"] + box["height"] * fy0); pg.mouse.down()
        pg.mouse.move(box["x"] + box["width"] * fx1, box["y"] + box["height"] * fy1, steps=5); pg.mouse.up()
    drag(.1, .1, .4, .4)
    pg.keyboard.press("Escape"); pg.click("#rd-mode [data-mode=pixel]"); drag(.6, .6, .9, .9)
    pg.keyboard.press("Escape"); pg.click("#rd-mode [data-mode=blur]"); drag(.6, .1, .9, .4)
    pg.wait_for_timeout(600); ok("redact: 3 areas counted", "3 areas" in pg.inner_text("#rd-info"), pg.inner_text("#rd-info"))
    p, n = rdsave(pg, "redacted.jpg")
    im = np.array(Image.open(p).convert("RGB")); Ho, Wo = im.shape[:2]
    blk = im[int(Ho*.15):int(Ho*.35), int(Wo*.15):int(Wo*.35)]
    ok("redact: same size as original", (Wo, Ho) == (W, H), f"{Wo}x{Ho}")
    ok("redact: black area is black", blk.max() < 30, f"max={blk.max()}")
    orig = np.array(Image.open(FX + "sample.jpg").convert("RGB").resize((Wo, Ho)))
    pix = im[int(Ho*.65):int(Ho*.85), int(Wo*.65):int(Wo*.85)].astype(int); po = orig[int(Ho*.65):int(Ho*.85), int(Wo*.65):int(Wo*.85)].astype(int)
    ok("redact: pixelated area changed", np.abs(pix - po).mean() > 3 or pix.std() < po.std(), f"diff={np.abs(pix-po).mean():.1f}")
    ok("redact: file named _redacted", n.endswith("_redacted.jpg"), n)
    ok("redact: no EXIF/GPS in output", not Image.open(p).getexif() and b"Exif" not in open(p, "rb").read()[:200])
    pg.click("#rd-undo"); pg.wait_for_timeout(300); ok("redact: undo", "2 areas" in pg.inner_text("#rd-info"))
    # shapes: circle from a slanted drag must be round; inside black, bounding-box corners untouched
    pg.click("#rd-clear"); pg.click("#rd-mode [data-mode=black]")
    def shape_case(sh, fx0, fy0, fx1, fy1):
        pg.click("#rd-clear"); pg.click(f"#rd-shape [data-shape={sh}]"); drag(fx0, fy0, fx1, fy1); pg.keyboard.press("Escape"); pg.wait_for_timeout(500)
        r = pg.evaluate("(() => { const c = document.querySelector('#rd-canvas'), d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; let x0=1e9,y0=1e9,x1=-1,y1=-1; for (let y=0;y<c.height;y++) for (let x=0;x<c.width;x++){const i=(y*c.width+x)*4; if(d[i]+d[i+1]+d[i+2]===0){if(x<x0)x0=x;if(x>x1)x1=x;if(y<y0)y0=y;if(y>y1)y1=y;}} const at=(x,y)=>{const i=(y*c.width+x)*4;return d[i]+d[i+1]+d[i+2];}; return {w:x1-x0+1,h:y1-y0+1,mid:at((x0+x1)>>1,(y0+y1)>>1),corner:at(x0+2,y0+2)}; })()")
        return r
    r = shape_case("circle", .2, .2, .5, .7)
    ok("redact circle: round even from a slanted drag", abs(r["w"] - r["h"]) <= 3 and r["mid"] == 0 and r["corner"] > 0, str(r))
    r = shape_case("square", .2, .2, .5, .7)
    ok("redact square: equal sides, corners covered", abs(r["w"] - r["h"]) <= 3 and r["corner"] == 0, str(r))
    r = shape_case("oval", .1, .2, .7, .5)
    ok("redact oval: wide oval, corners untouched", r["w"] > r["h"] * 1.5 and r["mid"] == 0 and r["corner"] > 0, str(r))
    pg.click("#rd-mode [data-mode=pixel]"); pg.click("#rd-clear"); pg.click("#rd-shape [data-shape=circle]"); drag(.55, .55, .9, .9); pg.wait_for_timeout(500)
    p, _ = rdsave(pg, "circle.jpg")
    ok("redact circle pixelate: saves", Image.open(p).size == (W, H))
    pg.click("#rd-shape [data-shape=rect]"); pg.click("#rd-mode [data-mode=black]")
    # ---- adjust after drawing: move, resize, change effect, delete; handles never saved ----
    pg.click("#rd-clear"); pg.click("#rd-shape [data-shape=rect]"); pg.click("#rd-mode [data-mode=black]")
    drag(.1, .1, .3, .3); pg.wait_for_timeout(300)
    px = lambda fx, fy: pg.evaluate(f"(() => {{ const c = document.querySelector('#rd-canvas'), d = c.getContext('2d').getImageData(Math.round(c.width*{fx}), Math.round(c.height*{fy}), 1, 1).data; return d[0]+d[1]+d[2]; }})()")
    drag(.2, .2, .7, .6); pg.wait_for_timeout(400)   # grab the middle and move it
    ok("redact adjust: shape moves (old spot clear, new spot black)", px(.2, .2) > 0 and px(.7, .6) == 0, f"old={px(.2,.2)} new={px(.7,.6)}")
    before = pg.evaluate("(() => { const c=document.querySelector('#rd-canvas'),d=c.getContext('2d').getImageData(0,0,c.width,c.height).data; let n=0; for(let i=0;i<d.length;i+=4) if(d[i]+d[i+1]+d[i+2]===0) n++; return n; })()")
    drag(.8, .7, .95, .95); pg.wait_for_timeout(400)  # drag the bottom-right corner outwards
    after = pg.evaluate("(() => { const c=document.querySelector('#rd-canvas'),d=c.getContext('2d').getImageData(0,0,c.width,c.height).data; let n=0; for(let i=0;i<d.length;i+=4) if(d[i]+d[i+1]+d[i+2]===0) n++; return n; })()")
    ok("redact adjust: corner resizes it bigger", after > before * 1.3, f"{before} -> {after} black px")
    pg.click("#rd-mode [data-mode=pixel]"); pg.wait_for_timeout(400)
    ok("redact adjust: effect buttons change the selected shape", px(.75, .75) > 0, str(px(.75, .75)))
    p, _ = rdsave(pg, "adj.jpg")
    a_ = np.array(Image.open(p).convert("RGB")).astype(int); pink = ((a_[..., 0] > 200) & (a_[..., 1] < 120) & (a_[..., 2] > 170)).sum()
    ok("redact adjust: selection outline/handles not in the saved photo", pink == 0, f"pink px={pink}")
    (lambda b: pg.mouse.click(b["x"] + .75 * b["width"], b["y"] + .75 * b["height"]))(pg.locator("#rd-canvas").bounding_box()); pg.keyboard.press("Delete"); pg.wait_for_timeout(300)
    ok("redact adjust: Delete removes the selected shape", "nothing hidden" in pg.inner_text("#rd-info"), pg.inner_text("#rd-info"))
    pg.click("#rd-done"); pg.wait_for_timeout(300); pg.click("#rd-new"); pg.set_input_files("#rd-file", FX + "sample.heic")
    pg.wait_for_function("() => /×/.test(document.querySelector('#rd-info').textContent) || /can't|Couldn't/.test(document.querySelector('#rd-info').textContent)", timeout=60000)
    ok("redact: opens HEIC (iPhone photo)", "512×340" in pg.inner_text("#rd-info") or "×" in pg.inner_text("#rd-info"), pg.inner_text("#rd-info")); pg.click("#rd-done"); pg.wait_for_timeout(400)

    # ---------------- CONVERT ----------------
    nav(pg, "convert"); pg.click("#cv-fmt [data-f=jpeg]"); pg.select_option("#cv-max", "640"); pg.fill("#cv-target", "")
    pg.set_input_files("#cv-file", [FX + "sample.png", FX + "sample.heic", FX + "sample.webp"])
    pg.wait_for_function("() => [...document.querySelectorAll('#cv-list .cvrow')].length===3 && [...document.querySelectorAll('#cv-list .cvrow .nm span')].every(s=>/→|Couldn't|can't/.test(s.textContent))", timeout=90000)
    rows = pg.locator("#cv-list .cvrow .nm span").all_inner_texts(); print("   ", rows)
    ok("convert: 3 files done", all("→" in r for r in rows))
    p, n = dl(pg, lambda: pg.locator("#cv-list .cvrow").nth(1).locator("button", has_text="SAVE TO…").click(), "heic.jpg")
    im = Image.open(p); ok("convert: HEIC → JPEG, HEIC is 512px so kept, named sample_2.jpg so it can't overwrite sample.jpg", im.format == "JPEG" and max(im.size) == 512 and n == "sample_2.jpg", f"{im.format} {im.size} {n}")
    with pg.expect_download() as d: pg.click("#cv-all")
    d.value.save_as(OUT + "all.zip"); z = zipfile.ZipFile(OUT + "all.zip"); names = z.namelist()
    ok("convert: ZIP of all has unique names", len(names) == 3 and len(set(names)) == 3, str(names))
    pg.click("#cv-clear"); pg.select_option("#cv-max", "0"); pg.fill("#cv-target", "30"); pg.click("#cv-fmt [data-f=webp]")
    pg.set_input_files("#cv-file", FX + "sample.jpg")
    pg.wait_for_function("() => document.querySelector('#cv-list .cvrow .nm span') && /→|Couldn't/.test(document.querySelector('#cv-list .cvrow .nm span').textContent)", timeout=90000)
    p, n = dl(pg, lambda: pg.locator("#cv-list .cvrow button", has_text="SAVE TO…").first.click(), "t.webp")
    ok("convert: target size 30 KB met (WebP)", os.path.getsize(p) <= 30 * 1024 and Image.open(p).format == "WEBP", f"{os.path.getsize(p)} bytes {pg.inner_text('#cv-list .cvrow .nm span')}")

    # ---------------- QR ----------------
    nav(pg, "qr"); pg.fill("#qr-fields textarea", "https://jozisec.github.io/cloak/ ✓ ünïcode")
    pg.wait_for_timeout(300)
    p, n = dl(pg, lambda: pg.click("#qr-png"), "qr.png")
    txt, *_ = cv2.QRCodeDetector().detectAndDecode(cv2.imread(p))
    ok("qr make: PNG decodes to same text (UTF-8)", txt == "https://jozisec.github.io/cloak/ ✓ ünïcode", repr(txt))
    pg.select_option("#qr-type", "wifi"); pg.fill("[data-k=ssid]", "Home;Net"); pg.fill("[data-k=pass]", "p:ss\\word")
    pg.wait_for_timeout(200); ok("qr make: Wi-Fi escaping", pg.inner_text("#qr-txt") == "WIFI:T:WPA;S:Home\\;Net;P:p\\:ss\\\\word;;", pg.inner_text("#qr-txt"))
    p2, _ = dl(pg, lambda: pg.click("#qr-svg"), "qr.svg"); ok("qr make: SVG saved", open(p2).read().startswith("<svg"))
    pg.select_option("#qr-type", "crypto"); pg.select_option("[data-k=coin]", "Bitcoin"); pg.fill("[data-k=addr]", "bc1qtest"); pg.fill("[data-k=amount]", "0.001")
    pg.wait_for_timeout(200); ok("qr make: bitcoin URI", pg.inner_text("#qr-txt") == "bitcoin:bc1qtest?amount=0.001", pg.inner_text("#qr-txt"))
    pg.click("#t-qr [data-qm=read]"); pg.set_input_files("#qr-img", p)
    pg.locator("#qr-result").wait_for(state="visible", timeout=30000)
    ok("qr read: reads PNG & shows real site", "jozisec.github.io" in pg.inner_text("#qr-result .dom"), pg.inner_text("#qr-result")[:120])
    import qrcode as _q
    for url, expect in (("http://192.168.0.1/login", "bare number"), ("https://bit.ly/3abc", "shortened"), ("https://paypal.com@evil.example/x", "@ trick"), ("https://xn--pypal-4ve.com/", "look-alike")):
        _q.make(url).save(OUT + "r.png"); pg.set_input_files("#qr-img", OUT + "r.png"); pg.wait_for_timeout(1500)
        ok(f"qr read: warns ({expect})", expect in pg.inner_text("#qr-result"), url)
    pg.set_input_files("#qr-img", FX + "sample.jpg"); pg.wait_for_timeout(2500)
    ok("qr read: no-QR photo handled", "No QR code" in pg.inner_text("#qr-rstatus"), pg.inner_text("#qr-rstatus"))

    # ---------------- PASSWORDS ----------------
    nav(pg, "pass"); pg.fill("#ck-pw", "letmein")  # typed straight away, before the checker has loaded
    pg.wait_for_function("() => /weak/i.test(document.querySelector('#ck-out').textContent)", timeout=30000); ok("checker: rates text typed before it finished loading", True)
    pg.fill("#ck-pw", ""); pg.wait_for_function("() => document.querySelector('#pp-out').textContent.length>5", timeout=30000)
    ok("password: 20 chars, all 4 types", len(pg.inner_text("#pw-out")) == 20 and all(re.search(r, pg.inner_text("#pw-out")) for r in ("[A-Z]", "[a-z]", "[0-9]", r"[^A-Za-z0-9]")), pg.inner_text("#pw-out"))
    seen = {pg.click("#pw-new") or pg.inner_text("#pw-out") for _ in range(20)}; ok("password: random every time", len(seen) == 20)
    pp = pg.inner_text("#pp-out"); ok("passphrase: 6 words (default)", len(pp.split(pg.input_value("#pp-sep") or "-")) == 6, pp)
    pg.fill("#ck-pw", "password1"); pg.wait_for_timeout(300); ok("checker: 'password1' very weak", "Very weak" in pg.inner_text("#ck-out"), pg.inner_text("#ck-out")[:80])
    pg.fill("#ck-pw", pp); pg.wait_for_timeout(300); ok("checker: passphrase strong", "strong" in pg.inner_text("#ck-out").lower(), pg.inner_text("#ck-out")[:80])

    # ---------------- LOCK ----------------
    nav(pg, "lock"); pg.set_input_files("#lk-file", FX + "sample.pdf"); pg.fill("#lk-pw", "correct horse battery"); pg.fill("#lk-pw2", "correct horse battery")
    pg.click("#lk-lock .seg [data-fmt=locked]")
    pg.click("#lk-go"); pg.locator("#lk-out button", has_text="SAVE TO…").wait_for(timeout=60000)
    p, n = dl(pg, lambda: pg.locator("#lk-out button", has_text="SAVE TO…").click(), "x.locked")
    b = open(p, "rb").read(); ok("lock: .locked file, encrypted", b[:8] == b"CLOAKLK2" and b"%PDF" not in b and n == "sample.pdf.locked", n)
    pg.click("#t-lock [data-lk=unlock]"); pg.set_input_files("#ul-file", p); pg.fill("#ul-pw", "wrong"); pg.click("#ul-go")
    pg.wait_for_function("() => /Wrong/.test(document.querySelector('#ul-out').textContent)", timeout=60000); ok("unlock: wrong password refused", True)
    pg.fill("#ul-pw", "correct horse battery"); pg.click("#ul-go"); pg.locator("#ul-out button", has_text="SAVE TO…").wait_for(timeout=60000)
    p2, n2 = dl(pg, lambda: pg.locator("#ul-out button", has_text="SAVE TO…").click(), "back.pdf")
    ok("unlock: identical to original", open(p2, "rb").read() == open(FX + "sample.pdf", "rb").read() and n2 == "sample.pdf", n2)
    pg.click("#t-lock [data-lk=lock]"); pg.set_input_files("#lk-file", [FX + "sample.jpg", FX + "sample.png"])
    pg.fill("#lk-pw", "another long pass"); pg.fill("#lk-pw2", "another long pass"); pg.click("#lk-lock .seg [data-fmt=html]"); pg.click("#lk-go")
    pg.locator("#lk-out button", has_text="SAVE TO…").wait_for(timeout=60000)
    ph, nh = dl(pg, lambda: pg.locator("#lk-out button", has_text="SAVE TO…").click(), "files.zip.locked.html")
    ok("lock: 2 files → self-opening .html", nh == "files.zip.locked.html" and b"PK\x03\x04" not in open(ph, "rb").read(), nh)
    # open the self-opening file on its own, like the other person would
    p3 = ctx.new_page(); p3.goto("file://" + ph); p3.fill("#pw", "nope"); p3.click("#go"); p3.wait_for_function("() => /Wrong/.test(document.querySelector('#m').textContent)", timeout=60000)
    ok("self-opening file: wrong password refused", True)
    p3.fill("#pw", "another long pass")
    with p3.expect_download(timeout=60000) as d: p3.click("#go")
    d.value.save_as(OUT + "opened.zip"); z = zipfile.ZipFile(OUT + "opened.zip")
    ok("self-opening file: unlocks to the 2 originals", sorted(z.namelist()) == ["sample.jpg", "sample.png"] and z.read("sample.jpg") == open(FX + "sample.jpg", "rb").read(), str(z.namelist()))
    p3.close()
    pg.click("#t-lock [data-lk=unlock]"); pg.set_input_files("#ul-file", ph); pg.fill("#ul-pw", "another long pass"); pg.click("#ul-go")
    pg.locator("#ul-out button", has_text="SAVE TO…").wait_for(timeout=60000); ok("unlock: app also opens the .html kind", "files.zip" in pg.inner_text("#ul-out"))

    # ---------------- PDF ----------------
    nav(pg, "pdf"); pg.set_input_files("#pd-file", [TK + "three.pdf", FX + "sample.jpg"])
    pg.wait_for_function("() => document.querySelectorAll('#pd-pages .pg').length===4", timeout=90000)
    ok("pdf: 3 pages + 1 photo page", True, pg.inner_text("#pd-count"))
    pg.locator("#pd-pages .pg").nth(0).locator("[data-a=rot]").click(); pg.wait_for_timeout(500)
    pg.locator("#pd-pages .pg").nth(2).locator("[data-a=left]").click(); pg.wait_for_timeout(200)  # page 3 before page 2
    pg.click("#pd-save"); pg.locator("#pd-out button", has_text="SAVE TO…").wait_for(timeout=60000)
    p, n = dl(pg, lambda: pg.locator("#pd-out button", has_text="SAVE TO…").click(), "merged.pdf")
    r = PdfReader(p); texts = [pg_.extract_text().strip() for pg_ in r.pages]
    ok("pdf: merged 4 pages in new order", len(r.pages) == 4 and texts[:3] == ["PAGE 1", "PAGE 3", "PAGE 2"], str(texts))
    ok("pdf: rotations kept (90 added to p1, p2's own 90 kept)", [pg_.rotation for pg_ in r.pages] == [90, 0, 90, 0], str([pg_.rotation for pg_ in r.pages]))
    ok("pdf: author metadata not carried over", not (r.metadata or {}).get("/Author") and b"Secret Person" not in open(p, "rb").read(), str(r.metadata))
    ok("pdf: photo page has the image", len(r.pages[3].images) == 1)
    pg.locator("#pd-pages .pg").nth(1).locator("[data-a=sel]").check(); pg.locator("#pd-pages .pg").nth(3).locator("[data-a=sel]").check()
    pg.click("#pd-extract"); pg.locator("#pd-out button", has_text="SAVE TO…").wait_for(timeout=60000)
    p, _ = dl(pg, lambda: pg.locator("#pd-out button", has_text="SAVE TO…").click(), "ex.pdf"); ok("pdf: extract 2 selected", len(PdfReader(p).pages) == 2)
    pg.click("#pd-split"); pg.locator("#pd-out button", has_text="SAVE TO…").wait_for(timeout=60000)
    p, _ = dl(pg, lambda: pg.locator("#pd-out button", has_text="SAVE TO…").click(), "split.zip")
    z = zipfile.ZipFile(p); ok("pdf: split → 4 one-page PDFs", len(z.namelist()) == 4 and all(len(PdfReader(io.BytesIO(z.read(x))).pages) == 1 for x in z.namelist()), str(z.namelist()))
    # signature on the page that is shown rotated (original page 2: /Rotate 90), placed bottom-right
    pg.click("#pd-sign"); pg.select_option("#sig-page", "p2")
    pb = pg.locator("#sig-pad").bounding_box()
    pg.mouse.move(pb["x"] + 40, pb["y"] + pb["height"] * .6); pg.mouse.down()
    for i in range(1, 30): pg.mouse.move(pb["x"] + 40 + i * 12, pb["y"] + pb["height"] * (.6 - .25 * ((i % 6) / 6)))
    pg.mouse.up(); pg.click("#sig-ink [data-ink='#1f3fbf']"); pg.click("#sig-next"); pg.locator("#sig-step2").wait_for(state="visible")
    pl = pg.evaluate("(()=>{const c=document.querySelector('#sig-pagecv');return [c.width,c.height]})()")
    bb = pg.locator("#sig-box").bounding_box(); cb = pg.locator("#sig-pagecv").bounding_box()
    # drag box to the bottom-right corner
    pg.mouse.move(bb["x"] + 10, bb["y"] + 5); pg.mouse.down(); pg.mouse.move(cb["x"] + cb["width"] - bb["width"] + 5, cb["y"] + cb["height"] - bb["height"] + 2, steps=8); pg.mouse.up()
    bb = pg.locator("#sig-box").bounding_box()
    fx, fy = (bb["x"] + bb["width"] / 2 - cb["x"]) / cb["width"], (bb["y"] + bb["height"] / 2 - cb["y"]) / cb["height"]
    pg.click("#sig-apply"); pg.locator("#pvdlg[open]").wait_for(timeout=30000); pg.click("#pvx"); pg.wait_for_timeout(300)
    ok("pdf sign: page marked SIGNED", pg.locator("#pd-pages .pg").nth(2).locator(".sigmark").count() == 1)
    pg.click("#pd-save"); pg.locator("#pd-out button", has_text="SAVE TO…").wait_for(timeout=60000)
    p, _ = dl(pg, lambda: pg.locator("#pd-out button", has_text="SAVE TO…").click(), "signed.pdf")
    subprocess.run(["pdftoppm", "-f", "3", "-l", "3", "-r", "40", "-png", p, OUT + "sig"], check=True)
    pimg = [f for f in os.listdir(OUT) if f.startswith("sig") and f.endswith(".png")][0]
    a = np.array(Image.open(OUT + pimg).convert("L")); h, w = a.shape
    ys, xs = np.where(a < 120); ink = [(x, y) for x, y in zip(xs, ys) if not (y < h * .45 and x < w * .9)]  # ignore the page's own big text... use dark-blue check instead
    rgb = np.array(Image.open(OUT + pimg).convert("RGB")).astype(int); blue = (rgb[..., 2] - rgb[..., 0] > 60)
    by, bx = np.where(blue)
    cx, cy = (bx.mean() / w, by.mean() / h) if len(bx) else (-1, -1)
    ok("pdf sign: signature lands where placed on rotated page", len(bx) > 20 and abs(cx - fx) < .08 and abs(cy - fy) < .08, f"placed=({fx:.2f},{fy:.2f}) found=({cx:.2f},{cy:.2f}) px={len(bx)} rendered={w}x{h}")
    os.remove(OUT + pimg)
    thumb_blue = pg.evaluate("""async () => { const im = document.querySelectorAll('#pd-pages .pg img')[2]; await im.decode(); const c = document.createElement('canvas'); c.width = im.naturalWidth; c.height = im.naturalHeight; const x = c.getContext('2d'); x.drawImage(im, 0, 0); const d = x.getImageData(0, 0, c.width, c.height).data; let n = 0; for (let i = 0; i < d.length; i += 4) if (d[i+2] - d[i] > 30) n++; return [n, c.width]; }""")
    ok("pdf preview: thumbnail shows the signature, sharper", thumb_blue[0] > 20 and thumb_blue[1] >= 300, str(thumb_blue))
    pg.locator("#pd-pages .pg").nth(2).locator(".th").click(); pg.locator("#pvdlg[open]").wait_for()
    pg.wait_for_timeout(1200)
    pvb = pg.evaluate("(() => { const c = document.querySelector('#pv-cv'), d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; let n = 0; for (let i = 0; i < d.length; i += 4) if (d[i+2] - d[i] > 60) n++; return [n, c.width, c.height]; })()")
    ok("pdf preview: large view shows the signature", pvb[0] > 100 and max(pvb[1], pvb[2]) >= min(500, int(os.environ.get("VW", 1280)) * 0.9), str(pvb))
    ok("pdf preview: title", pg.inner_text("#pv-title") == "PAGE 3 OF 4", pg.inner_text("#pv-title"))
    pg.click("#pv-next"); pg.wait_for_timeout(600); t1 = pg.inner_text("#pv-title"); pg.keyboard.press("ArrowLeft"); pg.wait_for_timeout(600)
    ok("pdf preview: next / arrow keys flip pages", t1 == "PAGE 4 OF 4" and pg.inner_text("#pv-title") == "PAGE 3 OF 4", t1)
    pg.click("#pvx")
    # ---- typed text: real text on a normal page, picture fallback for letters the standard font lacks ----
    def add_text(page_val, text, blue=False):
        pg.click("#pd-sign"); pg.click("#sig-kind [data-k=text]"); pg.select_option("#sig-page", page_val); pg.fill("#sig-text", text)
        if blue: pg.click("#sig-ink [data-ink='#1f3fbf']")
        pg.click("#sig-next"); pg.locator("#sig-step2").wait_for(state="visible")
        rain_before = pg.evaluate("document.querySelector('#rain').toDataURL().length"); pg.wait_for_timeout(400)
        still = pg.evaluate("document.querySelector('#rain').toDataURL().length") == rain_before
        pg.click("#sig-apply"); pg.locator("#pvdlg[open]").wait_for(timeout=30000); pg.click("#pvx"); return still
    still = add_text("p0", "Jane Doe 17 December 2026", blue=True)
    ok("sign window: background animation paused while open", still)
    add_text("p0", "Zoë ✓ 日本")
    ok("pdf text: page tag shows 2 items", "×2" in pg.locator("#pd-pages .pg").nth(0).locator(".sigmark").inner_text())
    pg.click("#pd-save"); pg.locator("#pd-out button", has_text="SAVE TO…").wait_for(timeout=60000)
    p, _ = dl(pg, lambda: pg.locator("#pd-out button", has_text="SAVE TO…").click(), "text.pdf")
    t0 = PdfReader(p).pages[0].extract_text()
    ok("pdf text: typed text is real, selectable text", "Jane Doe 17 December 2026" in t0, repr(t0[:80]))
    ok("pdf text: special letters kept (as a picture)", len(PdfReader(p).pages[0].images) >= 1)
    subprocess.run(["pdftoppm", "-f", "1", "-l", "1", "-r", "60", "-png", p, OUT + "txt"], check=True)
    ti = [f for f in os.listdir(OUT) if f.startswith("txt") and f.endswith(".png")][0]
    rgb = np.array(Image.open(OUT + ti).convert("RGB")).astype(int); os.remove(OUT + ti)
    blue = ((rgb[..., 2] - rgb[..., 0]) > 60).sum(); ok("pdf text: blue colour used", blue > 30, f"blue px={blue}")
    pg.locator("#pd-pages .pg").nth(0).locator(".sigmark").click(); pg.wait_for_timeout(200)
    ok("pdf text: ADDED ✕ removes the last item", "×2" not in pg.locator("#pd-pages .pg").nth(0).locator(".sigmark").inner_text())
    pg.locator("#pd-pages .pg").nth(0).locator(".sigmark").click(); pg.wait_for_timeout(200)
    ok("pdf text: removing both clears the tag", pg.locator("#pd-pages .pg").nth(0).locator(".sigmark").count() == 0)
    pg.click("#pd-shrink"); pg.click("#pd-shrinkopts [data-q=small]"); pg.click("#pd-shrinkgo"); pg.locator("#pd-out button", has_text="SAVE TO…").wait_for(timeout=120000)
    p, _ = dl(pg, lambda: pg.locator("#pd-out button", has_text="SAVE TO…").click(), "small.pdf"); ok("pdf: shrink makes a valid 4-page PDF", len(PdfReader(p).pages) == 4, pg.inner_text("#pd-out")[:90])
    for kind in ("aes", "rc4"):
        pg.click("#pd-clear"); pg.set_input_files("#pd-file", [TK + f"restricted_{kind}.pdf", TK + "three.pdf"])
        pg.wait_for_function("() => document.querySelectorAll('#pd-pages .pg').length===6", timeout=90000)
        pg.click("#pd-sign"); pg.click("#sig-kind [data-k=draw]"); pg.select_option("#sig-page", "p0"); pb = pg.locator("#sig-pad").bounding_box()
        pg.mouse.move(pb["x"] + 40, pb["y"] + 80); pg.mouse.down(); pg.mouse.move(pb["x"] + 300, pb["y"] + 40, steps=6); pg.mouse.up()
        pg.click("#sig-next"); pg.locator("#sig-step2").wait_for(state="visible"); pg.click("#sig-apply"); pg.locator("#pvdlg[open]").wait_for(timeout=30000); pg.click("#pvx")
        pg.click("#pd-save"); pg.locator("#pd-out button", has_text="SAVE TO…").wait_for(timeout=90000)
        note = "restrictions" in pg.inner_text("#pd-out")
        p, _ = dl(pg, lambda: pg.locator("#pd-out button", has_text="SAVE TO…").click(), f"restricted_{kind}_out.pdf")
        r = PdfReader(p); t = [x.extract_text().strip() for x in r.pages]
        ok(f"pdf: restriction-protected PDF ({kind.upper()}) signs, merges and saves", not r.is_encrypted and len(r.pages) == 6 and t[:3] == ["PAGE 1", "PAGE 2", "PAGE 3"] and len(r.pages[0].images) >= 1 and note, f"{t} note={note}")
    pg.click("#pd-clear"); pg.set_input_files("#pd-file", TK + "locked.pdf"); pg.wait_for_timeout(3000)
    ok("pdf: password-protected PDF explained", "password" in pg.inner_text("#pd-status").lower(), pg.inner_text("#pd-status"))

    # ---------------- drop routing + Scan & Clean still works ----------------
    nav(pg, "clean"); pg.set_input_files("#file", FX + "sample.jpg"); pg.wait_for_timeout(3000)
    ok("scan & clean still works", pg.locator("#list .card, #list > *").count() >= 1)
    ok("no requests outside the app (all tools)", not outside, str(outside[:5]))
    real = [e for e in errs if "Failed to load resource" not in e]
    ok("no page errors", not real, str(real[:5]))
    br.close()
finally:
    if srv: srv.terminate()
f = [n for n, c in res if not c]
print(f"\n{len(res)-len(f)}/{len(res)} passed", "· FAILED: " + ", ".join(f) if f else "")
