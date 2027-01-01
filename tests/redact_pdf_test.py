# redact_pdf_test.py — blacking out parts of a PDF. Part of the test suite; GPL-3.0-or-later.
# Needs pikepdf and pdfplumber: the real position of every letter in the original is compared with the black in the saved file.
import os, sys; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__))); from _paths import *  # noqa
import io, re, time, zlib
import pikepdf, pdfplumber
from PIL import Image
from playwright.sync_api import sync_playwright
ok = True; F = FIX + "/pdf/"; single = len(sys.argv) > 1
def chk(n, c, i=""):
    global ok; ok &= bool(c); print(("PASS " if c else "FAIL ") + n + (f"  [{i}]" if i else ""), flush=True)
srv = subprocess.Popen(["python3", "-m", "http.server", "8831", "--bind", "127.0.0.1", "-d", APP], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL); time.sleep(1)
BASE = (SINGLE_URL if single else "http://127.0.0.1:8831/")
def inside(path):  # every byte of the file, unpacked
    out = open(path, "rb").read()
    with pikepdf.open(path) as p:
        for o in p.objects:
            if isinstance(o, pikepdf.Stream) and o.get("/Subtype") != "/Image": out += o.read_bytes()
            else: out += str(o.unparse() if not isinstance(o, pikepdf.Stream) else dict(o)).encode(errors="ignore")
    return out
def uncovered(src, out, page, pattern, rot=0):  # letters of the original that match and are not fully black in the new file
    with pdfplumber.open(src) as a: P = a.pages[page]; chars = P.chars; w, h = float(P.width), float(P.height)
    with pikepdf.open(out) as p: im = Image.open(io.BytesIO(next(iter(p.pages[page].images.values())).read_raw_bytes())).convert("L")
    k = im.width / w; lines = {}; miss = []; n = 0
    for c in chars: lines.setdefault(round(c["bottom"]), []).append(c)
    for l in lines.values():
        t = "".join(c["text"] for c in l)
        for m in re.finditer(pattern, t, re.I):
            n += 1
            for c in l[m.start():m.end()]:
                if not c["text"].strip(): continue
                box = (int(c["x0"] * k) + 1, int((c["top"] + c["height"] * .12) * k), int(c["x1"] * k) - 1, int((c["bottom"] - c["height"] * .05) * k))
                if max(im.crop(box).getdata()) > 60: miss.append(c["text"])
    return n, miss
try:
  with sync_playwright() as pw:
    br = pw.chromium.launch()
    ctx = br.new_context(viewport={"width": 1366, "height": 900}, accept_downloads=True); pg = ctx.new_page(); errs = []; out_req = []
    pg.add_init_script("delete window.showSaveFilePicker")
    pg.on("pageerror", lambda e: errs.append(str(e))); pg.on("console", lambda m: m.type == "error" and errs.append(m.text[:400])); pg.on("request", lambda r: not r.url.startswith(("http://127.0.0.1:8831", "blob:", "data:", "file:")) and out_req.append(r.url))
    pg.goto(BASE + "#redact"); pg.wait_for_timeout(1500)
    boxes = lambda: int((re.search(r"(\d+) box", pg.inner_text("#rp-info")) or [0, 0])[1])
    def find(t=None, pat=None):
        if t: pg.fill("#rp-q", t); pg.press("#rp-q", "Enter")
        else: pg.click(f"[data-pat={pat}]")
        pg.wait_for_function("()=>!/Searching/.test(document.querySelector('#rp-msg').textContent)", timeout=60000); return pg.inner_text("#rp-msg")
    def save(name):
        pg.click("#rp-go"); pg.wait_for_function("()=>/READY|failed|couldn't/.test(document.querySelector('#rp-res').innerText)", timeout=120000); t = pg.inner_text("#rp-res")
        if "READY" not in t: return t, None
        with pg.expect_download() as d: pg.click("#rp-sv .primary")
        d.value.save_as(OUT + "/" + name); return t, d.value.suggested_filename
    pg.set_input_files("#rp-file", F + "statement.pdf"); pg.wait_for_selector("#rp-work:visible"); pg.wait_for_timeout(800)
    chk("no false message after opening", pg.evaluate("document.querySelector('#rp-status').textContent") == "", pg.evaluate("document.querySelector('#rp-status').textContent")); chk("opens with 4 pages, nothing to save yet", "4 pages" in pg.inner_text("#rp-info") and pg.locator("#rp-pages .pg").count() == 4 and pg.is_disabled("#rp-go"))
    m = find("thandi"); chk("finds a name on three pages, capitals or not", "on pages 1, 2, 3" in m and "No text to search on page 4" in m, m)
    m = find(pat="long"); chk("long numbers found, dates left alone", "6 long numbers" in m, m)
    m = find(pat="phone"); chk("phone numbers", "2 phone numbers" in m, m); m = find(pat="mail"); chk("email address", "1 email" in m, m)
    m = find("62000012345"); chk("a number typed without spaces is found with spaces", "once" in m and "already covered" in m, m)
    m = find("zzz"); chk("says when nothing is found", "was not found" in m, m)
    n0 = boxes(); pg.evaluate("document.querySelector('#rp-pages').scrollIntoView()"); pg.wait_for_timeout(700); pg.screenshot(path=OUT + "/redact_pdf.png")
    dark = lambda i: pg.evaluate("i=>{const c=document.querySelectorAll('#rp-pages canvas')[i],d=c.getContext('2d').getImageData(0,0,c.width,c.height).data;let n=0;for(let j=0;j<d.length;j+=4)if(d[j]+d[j+1]+d[j+2]===0)n++;return n}", i); chk("the small pages show the black boxes", dark(0) > 300 and dark(1) > 50, f"{dark(0)} {dark(1)}")
    pg.click("#rp-pages .pg .th >> nth=0"); pg.wait_for_selector("#rp-ed[open]"); pg.wait_for_timeout(700); cb = pg.locator("#rp-canvas").bounding_box(); pg.screenshot(path=OUT + "/redact_pdf_editor.png")
    st = pg.locator("#rp-stage").bounding_box(); pg.mouse.move(cb["x"] + cb["width"] * .6, st["y"] + 20); pg.mouse.down(); pg.mouse.move(cb["x"] + cb["width"] * .9, st["y"] + 60, steps=5); pg.mouse.up(); chk("drag makes a box", boxes() == n0 + 1)
    pg.keyboard.press("Delete"); chk("Delete removes it", boxes() == n0); pg.click("#rp-eundo"); chk("Undo brings it back", boxes() == n0 + 1); pg.click("#rp-eundo"); chk("Undo again", boxes() == n0); pg.keyboard.press("ArrowRight"); pg.wait_for_timeout(500); chk("arrow key turns the page", "PAGE 2" in pg.inner_text("#rp-et")); pg.click("#rp-done"); pg.wait_for_timeout(500)
    t, fn = save("rp1.pdf"); chk("makes and checks the PDF", fn == "statement_redacted.pdf", t.replace("\n", " ")); R = OUT + "/rp1.pdf"; raw = inside(R)
    for s in (b"9001019999088", b"THANDI", b"Thandi", b"thandi", b"SECRETAUTHOR", b"555", b"idno", b"secret.txt", b"Sample Shop"): chk(f"{s.decode()} is nowhere in the file", s not in raw and s.hex().encode() not in raw.lower())
    with pikepdf.open(R) as p: chk("only pictures: no text, links, forms or attachments", len(p.pages) == 4 and not p.attachments and "/AcroForm" not in p.Root and not any(len(x.get("/Annots", [])) or len(x.Resources.get("/Font", {})) for x in p.pages), str(list(p.Root.keys())))
    for page, pat in ((0, r"thandi|9001019999088|62 0000 1234 5|082 555 0123|\+27 11 555 0199|\S+@\S+"), (1, "thandi")):
        n, miss = uncovered(F + "statement.pdf", R, page, pat); chk(f"page {page + 1}: every letter is under black", n and not miss, f"{n} places, showing: {miss}")
    with pikepdf.open(R) as p: im = Image.open(io.BytesIO(next(iter(p.pages[0].images.values())).read_raw_bytes())).convert("L")
    k = im.width / 595.28; chk("a filled-in form field is covered too", max(im.crop((int(54 * k), int((842 - 117) * k), int(245 * k), int((842 - 103) * k))).getdata()) < 60)
    n, miss = uncovered(F + "statement.pdf", R, 0, r"Example Bank|Card purchase|Randburg|reference"); chk("other words are still readable", len(miss) > 30)
    # changing something takes the old file away
    pg.click("#rp-clear"); chk("a change removes the finished file", pg.locator("#rp-res").is_hidden() and boxes() == 0 and pg.is_disabled("#rp-go"))
    # password
    pg.click("#rp-new"); chk("New file goes back", pg.locator("#rd-empty").is_visible() and pg.locator("#rp-work").is_hidden())
    pg.set_input_files("#rp-file", F + "locked.pdf"); pg.wait_for_selector("#rp-lock:visible"); pg.fill("#rp-pw", "9999"); pg.click("#rp-open"); pg.wait_for_function("()=>document.querySelector('#rp-pwmsg').textContent", timeout=20000); chk("wrong password is explained", "didn't open" in pg.inner_text("#rp-pwmsg"))
    pg.fill("#rp-pw", "1234"); pg.press("#rp-pw", "Enter"); pg.wait_for_selector("#rp-work:visible"); pg.wait_for_timeout(500); find("thandi"); t, fn = save("rp2.pdf"); chk("a PDF with a password works, and the field is emptied", fn and b"/Encrypt" not in open(OUT + "/rp2.pdf", "rb").read() and pg.input_value("#rp-pw") == "")
    # damaged, then long
    pg.click("#rp-new"); pg.set_input_files("#rp-file", F + "broken.pdf"); pg.wait_for_function("()=>/couldn't/.test(document.querySelector('#rp-status').textContent)", timeout=20000); chk("a damaged PDF is explained", True)
    pg.set_input_files("#rp-file", F + "long.pdf"); pg.wait_for_selector("#rp-work:visible"); pg.wait_for_timeout(500); a = time.time(); m = find("10004321"); chk("finds one number in 60 pages", "once, on page 44" in m and "1 box" in pg.inner_text("#rp-pages .pg >> nth=43"), f"{m} {time.time() - a:.1f}s")
    a = time.time(); t, fn = save("rp3.pdf"); n, miss = uncovered(F + "long.pdf", OUT + "/rp3.pdf", 43, "10004321"); chk("60 pages made and checked", fn and n == 1 and not miss, f"{time.time() - a:.0f}s {os.path.getsize(OUT + '/rp3.pdf') / 1e6:.1f} MB")
    with pdfplumber.open(F + "long.pdf") as q: pass
    n, miss = uncovered(F + "long.pdf", OUT + "/rp3.pdf", 43, "10004320|10004322"); chk("the lines above and below stay readable", len(miss) >= 14, str(len(miss)))
    # a photo still works, and dropping the PDF tool state
    pg.click("#rp-new"); pg.set_input_files("#rd-file", FIX + "/fx/sample.jpg"); pg.wait_for_selector("#rd-work:visible"); chk("photos still open", pg.locator("#rp-work").is_hidden()); pg.click("#rd-done"); pg.wait_for_timeout(400); pg.click("#rd-new")
    chk("no errors", not errs, str(errs[:3])); chk("nothing is sent anywhere", not out_req, str(out_req[:3])); ctx.close()
    # phone
    ctx = br.new_context(**{**pw.devices["Pixel 7"]}); pg = ctx.new_page(); cdp = ctx.new_cdp_session(pg); pg.goto(BASE + "#redact"); pg.wait_for_timeout(1500); pg.screenshot(path=OUT + "/redact_pdf_phone0.png")
    def touch(x0, y0, x1, y1):
        cdp.send("Input.dispatchTouchEvent", {"type": "touchStart", "touchPoints": [{"x": x0, "y": y0}]})
        for i in range(1, 11): cdp.send("Input.dispatchTouchEvent", {"type": "touchMove", "touchPoints": [{"x": x0 + (x1 - x0) * i / 10, "y": y0 + (y1 - y0) * i / 10}]}); pg.wait_for_timeout(16)
        cdp.send("Input.dispatchTouchEvent", {"type": "touchEnd", "touchPoints": []}); pg.wait_for_timeout(500)
    pg.set_input_files("#rp-file", F + "statement.pdf"); pg.wait_for_selector("#rp-work:visible"); pg.wait_for_timeout(1500); find("thandi"); pg.tap("#rp-pages .pg .th"); pg.wait_for_selector("#rp-ed[open]"); pg.wait_for_timeout(900); n0 = boxes(); mid = lambda: (lambda b: (b["x"] + b["width"] / 2, b["y"] + b["height"] / 2))(pg.locator("#rp-stage").bounding_box())
    x, y = mid(); touch(x - 60, y, x + 60, y + 40); chk("phone: a finger drag makes a box", boxes() == n0 + 1); pg.click("#rp-in"); pg.click("#rp-in"); pg.wait_for_timeout(900); pg.click("#rp-tool [data-tool=move]"); S = "[document.querySelector('#rp-stage').scrollLeft,document.querySelector('#rp-stage').scrollTop]"
    s0 = pg.evaluate(S); touch(x + 80, y, x - 80, y); s1 = pg.evaluate(S); chk("phone: Move page moves the zoomed page and makes no box", s0 != s1 and boxes() == n0 + 1, f"{s0} {s1}"); pg.click("#rp-done"); pg.wait_for_timeout(500)
    chk("phone: nothing sticks out sideways", pg.evaluate("document.documentElement.scrollWidth - innerWidth") <= 0); bad = pg.evaluate("[...document.querySelectorAll('#rp-work button')].filter(b=>b.offsetParent&&(b.offsetHeight<43||b.scrollWidth>b.clientWidth+1)).map(b=>b.textContent+b.offsetHeight)"); chk("phone: buttons are big enough and on one line", not bad, str(bad))
    br.close()
finally: srv.terminate()
print("ALL PASSED" if ok else "SOME FAILED")
