# redact_many_test.py — Redact with several PDFs at once: grouped pages, one search, a separate new file for each. Part of the test suite; GPL-3.0-or-later.
import os, sys; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__))); from _paths import *  # noqa
import io, shutil, subprocess, tempfile, time, zipfile, warnings; warnings.filterwarnings("ignore")
import pikepdf, pdfplumber
from PIL import Image
from playwright.sync_api import sync_playwright
ok = True
def chk(n, c, i=""):
    global ok; ok &= bool(c); print(("PASS " if c else "FAIL ") + n + (f"  [{i}]" if i else ""), flush=True)
F = FIX + "/pdf/"; T = tempfile.mkdtemp(); os.mkdir(T + "/b")
def part(out, a, b):
    with pikepdf.open(F + "statement.pdf") as p:
        q = pikepdf.new()
        for x in p.pages[a:b]: q.pages.append(x)
        q.save(out)
JUL, AUG, SAME = T + "/Statement July.pdf", T + "/Statement August.pdf", T + "/b/Statement July.pdf"
part(JUL, 0, 2); part(AUG, 1, 4); part(SAME, 0, 1); EMPTY = T + "/Blank <b>page.pdf"; q = pikepdf.new(); q.add_blank_page(); q.save(EMPTY)
LOCK, LONGN = T + "/Payslip.pdf", T + "/" + "a_very_long_file_name_" * 5 + ".pdf"; shutil.copy(F + "locked.pdf", LOCK); shutil.copy(JUL, LONGN); BAD = T + "/Broken one.pdf"; shutil.copy(F + "broken.pdf", BAD)
def pages(b): return len(pikepdf.open(io.BytesIO(b)).pages)
def clean(b, src=None):  # no letters, fonts or notes inside, and every "thandi" of the original is black on the new page
    with pdfplumber.open(io.BytesIO(b)) as p: bare = not any(x.chars or x.annots for x in p.pages)
    with pikepdf.open(io.BytesIO(b)) as p:
        if not bare or any(len(x.obj.Resources.get("/Font", {})) for x in p.pages): return False
        if not src: return True
        ims = [Image.open(io.BytesIO(next(iter(x.obj.Resources.XObject.values())).read_raw_bytes())).convert("L") for x in p.pages]
    n = 0
    with pdfplumber.open(src, password="1234" if src == LOCK else "") as p:
        for x, im in zip(p.pages, ims):
            k = im.width / float(x.width)
            for m in x.search("(?i)thandi", regex=True):
                n += 1
                if max(im.crop((int(m["x0"] * k) + 1, int((m["top"] + 2) * k), int(m["x1"] * k) - 1, int((m["bottom"] - 1.5) * k))).getdata()) > 60: return False
    return n > 0
url = sys.argv[1] if len(sys.argv) > 1 else None; srv = None
if url: url = "file://" + os.path.abspath(url)
else: srv = subprocess.Popen(["python3", "-m", "http.server", "8809", "--bind", "127.0.0.1", "-d", APP], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL); time.sleep(1); url = "http://127.0.0.1:8809/"
try:
  with sync_playwright() as pw:
    br = pw.chromium.launch()
    for w, h in ((412, 840), (1366, 800)):
        ph = w < 600; ctx = br.new_context(viewport={"width": w, "height": h}, device_scale_factor=2 if ph else 1, is_mobile=ph, has_touch=ph, accept_downloads=True); ctx.add_init_script("delete window.showSaveFilePicker;try{delete Window.prototype.showSaveFilePicker}catch(e){}")
        pg = ctx.new_page(); errs = []; out = []; pg.on("pageerror", lambda e: errs.append(str(e))); pg.on("request", lambda r: out.append(r.url) if r.url.startswith("http") and "127.0.0.1" not in r.url else None)
        pg.goto(url + "#redact"); pg.wait_for_timeout(1500)
        t = lambda s: pg.inner_text(s); opened = lambda n: pg.wait_for_function("n=>document.querySelectorAll('.rpf').length===n&&!document.querySelector('#rp-work').hidden", arg=n, timeout=20000)
        def save(loc):
            with pg.expect_download() as d: loc.click()
            return d.value.suggested_filename, open(d.value.path(), "rb").read()
        ready = lambda: pg.wait_for_function("()=>{const r=document.querySelector('#rp-res');return !r.hidden&&!/Making|Checking|Putting/.test(r.textContent)&&r.querySelector('.rpr')}", timeout=60000)
        # ---- three files, one locked, one damaged ----
        pg.set_input_files("#rp-file", [JUL, LOCK, BAD, AUG]); pg.wait_for_selector("#rp-lock:visible"); chk(f"[{w}] asks for the password and names the file", t("#rp-pwname") == "Payslip.pdf" and t("#rp-cancel") == "SKIP THIS FILE")
        if ph: pg.screenshot(path=OUT + "/many_lock.png")
        pg.fill("#rp-pw", "9999"); pg.click("#rp-open"); pg.wait_for_function("()=>/Try again/.test(document.querySelector('#rp-pwmsg').textContent)"); pg.fill("#rp-pw", "1234"); pg.click("#rp-open"); opened(3); pg.wait_for_timeout(1500)
        chk(f"[{w}] the damaged one is named and left out", "Broken one.pdf couldn't be read" in t("#rp-msg"), t("#rp-msg")); names = pg.eval_on_selector_all(".rpf b", "e=>e.map(x=>x.textContent)"); chk(f"[{w}] each file's name stands above its pages, in the order chosen", names == ["Statement July.pdf", "Payslip.pdf", "Statement August.pdf"], names)
        nums = pg.eval_on_selector_all("#rp-pages > *", "e=>e.map(x=>x.classList.contains('rpf')?'#':x.querySelector('.n').textContent.slice(5)).join('')"); chk(f"[{w}] pages are numbered per file", nums.startswith("#12#1") and nums.endswith("#123"), nums)
        chk(f"[{w}] button and line speak of several", t("#rp-go") == "BLACK OUT THE PDFs" and "separate new PDF for each file" in t("#rp-how") and "3 files" in t("#rp-info"))
        # ---- one search ----
        pg.fill("#rp-q", "thandi"); pg.click("#rp-find"); pg.wait_for_function("()=>/^Found|not found/.test(document.querySelector('#rp-msg').textContent)", timeout=30000); m = t("#rp-msg"); chk(f"[{w}] one search covers every file and says where", "Statement July.pdf (pages 1, 2)" in m and "Statement August.pdf (page" in m and "No text to search on Payslip.pdf (page 4), Statement August.pdf (page 3)" in m, m)
        pg.evaluate("document.querySelector('#rp-info').scrollIntoView()"); pg.wait_for_timeout(1200); pg.screenshot(path=OUT + f"/many_pages_{w}.png")
        # ---- editor ----
        pg.locator("#rp-pages .pg").nth(1).locator(".th").click(); pg.wait_for_selector("#rp-ed[open]"); pg.wait_for_timeout(700); chk(f"[{w}] the editor says which page of which file", t("#rp-et").upper() == "PAGE 2 OF 2 · STATEMENT JULY.PDF", t("#rp-et"))
        pg.click("#rp-next"); pg.wait_for_timeout(700); chk(f"[{w}] next goes on into the next file", "PAYSLIP.PDF" in t("#rp-et").upper() and t("#rp-et").upper().startswith("PAGE 1 ")); b = pg.locator("#rp-canvas").bounding_box(); locked0 = "nothing" in pg.locator(".rpf span").nth(1).inner_text()
        x, y = b["x"] + b["width"] * .3, b["y"] + b["height"] * .5; pg.mouse.move(x, y); pg.mouse.down(); pg.mouse.move(x + 60, y + 30, steps=6); pg.mouse.up(); pg.wait_for_timeout(300); fit = pg.evaluate("[...document.querySelectorAll('#rp-ed button')].every(x=>x.getBoundingClientRect().right<=innerWidth+1&&x.scrollWidth<=x.clientWidth+1)"); chk(f"[{w}] editor buttons fit with the file name", fit)
        if ph: pg.screenshot(path=OUT + "/many_editor.png")
        pg.click("#rp-done"); pg.wait_for_timeout(500); chk(f"[{w}] the box lands in the right file", "box" in pg.locator(".rpf span").nth(1).inner_text(), pg.locator(".rpf span").nth(1).inner_text())
        # ---- saving: separate files, and all in one zip ----
        pg.click("#rp-go"); ready(); r = pg.locator("#rp-res .rpr"); chk(f"[{w}] one result for each file, plus all together", r.count() == 4 and "All 3 together" in r.nth(3).inner_text(), r.count()); got = {}
        for i, (n, src) in enumerate(((2, JUL), (4, LOCK), (3, AUG))):
            nm, by = save(r.nth(i).locator("button.primary")); got[nm] = by; chk(f"[{w}] {nm}: own pages only, no text left, the name is black", clean(by, src) and pages(by) == n, pages(by))
        chk(f"[{w}] names follow the originals", list(got) == ["Statement July_redacted.pdf", "Payslip_redacted.pdf", "Statement August_redacted.pdf"], list(got)); nm, z = save(r.nth(3).locator("button.primary")); z = zipfile.ZipFile(io.BytesIO(z)); chk(f"[{w}] the zip holds the same three files", nm == "redacted_PDFs.zip" and {n: z.read(n) for n in z.namelist()} == got)
        pg.evaluate("document.querySelector('#rp-go').scrollIntoView()"); pg.wait_for_timeout(300); pg.screenshot(path=OUT + f"/many_saved_{w}.png"); chk(f"[{w}] nothing sticks out", pg.evaluate("document.documentElement.scrollWidth-innerWidth") <= 0)
        pg.click('#rp-size [data-q="small"]'); chk(f"[{w}] changing the size clears the old result and the button works", pg.locator("#rp-res").is_hidden() and pg.locator("#rp-go").is_enabled())
        # ---- remove, add, undo ----
        pg.locator(".rpf .ghost").nth(1).click(); chk(f"[{w}] a file can be taken out", pg.locator(".rpf").count() == 2 and "2 files" in t("#rp-info")); pg.click("#rp-undo"); pg.click("#rp-undo"); chk(f"[{w}] undo still works after that", "Nothing marked" in t("#rp-info"), t("#rp-info"))
        pg.set_input_files("#rp-file", [SAME, EMPTY]); opened(4); chk(f"[{w}] more can be added; names are shown as text, never as code", pg.locator(".rpf b").nth(3).inner_text() == "Blank <b>page.pdf" and pg.locator(".rpf b b").count() == 0)
        pg.fill("#rp-q", "thandi"); pg.click("#rp-find"); pg.wait_for_function("()=>/^Found/.test(document.querySelector('#rp-msg').textContent)", timeout=30000); pg.click("#rp-go"); ready(); tx = pg.locator("#rp-res").inner_text(); chk(f"[{w}] an unmarked file is named and not copied", "Nothing was marked or removed in this file" in tx and "All 3 together" in tx)
        a, _ = save(r.nth(0).locator("button.primary")); b2, _ = save(r.nth(2).locator("button.primary")); chk(f"[{w}] two files with one name don't overwrite each other", a != b2, f"{a} / {b2}")
        # ---- back to one: looks and works as before ----
        for _ in range(3): pg.locator(".rpf .ghost").last.click()
        chk(f"[{w}] with one file left the headings go", pg.locator(".rpf").count() == 0 and t("#rp-go") == "BLACK OUT THE PDF" and "one new PDF" in t("#rp-how")); pg.click("#rp-new"); chk(f"[{w}] start over clears all", pg.locator("#rd-empty").is_visible() and pg.locator("#rp-work").is_hidden())
        # ---- removing pages ----
        cut = lambda i: pg.locator("#rp-pages [data-out]").nth(i); cards = pg.locator("#rp-pages .pg")
        pg.set_input_files("#rp-file", [LOCK, JUL]); pg.wait_for_selector("#rp-lock:visible"); pg.fill("#rp-pw", "1234"); pg.click("#rp-open"); opened(2); chk(f"[{w}] nothing to make yet", pg.locator("#rp-go").is_disabled())
        cut(1).click(); chk(f"[{w}] a removed page is greyed and can come back", cut(1).inner_text() == "PUT BACK" and "1 page removed" in t("#rp-info") and "1 removed" in pg.locator(".rpf span").first.inner_text()); pg.click("#rp-undo"); chk(f"[{w}] undo puts it back", cut(1).inner_text() == "REMOVE PAGE"); cut(1).click(); cut(1).click(); chk(f"[{w}] so does PUT BACK", "removed" not in t("#rp-info")); cut(1).click()
        cards.nth(0).locator(".th").click(); pg.wait_for_selector("#rp-ed[open]"); pg.wait_for_timeout(500); pg.click("#rp-next"); pg.wait_for_timeout(500); chk(f"[{w}] the editor steps over it", t("#rp-et").upper().startswith("PAGE 3 "), t("#rp-et")); pg.click("#rp-done"); pg.wait_for_timeout(400)
        cut(4).click(); cut(5).click(); chk(f"[{w}] the last page of a file stays", "at least one page" in t("#rp-msg") and cut(5).inner_text() == "REMOVE PAGE")
        chk(f"[{w}] removing alone is enough to save", t("#rp-go") == "MAKE THE NEW PDFs" and pg.locator("#rp-go").is_enabled()); pg.click("#rp-go"); ready(); _, a1 = save(r.nth(0).locator("button.primary")); _, a2 = save(r.nth(1).locator("button.primary")); chk(f"[{w}] removed pages are not in the new files", pages(a1) == 3 and pages(a2) == 1 and clean(a1) and clean(a2), (pages(a1), pages(a2)))
        def look(b, i):  # a small picture of page i of a new file
            with pikepdf.open(io.BytesIO(b)) as p: return Image.open(io.BytesIO(next(iter(p.pages[i].obj.Resources.XObject.values())).read_raw_bytes())).convert("L").resize((60, 85))
        pg.click("#rp-clear"); chk(f"[{w}] clear all puts pages back", "removed" not in t("#rp-info")); cut(2).click(); pg.fill("#rp-q", "thandi"); pg.click("#rp-find"); pg.wait_for_function("()=>/^Found/.test(document.querySelector('#rp-msg').textContent)", timeout=30000); chk(f"[{w}] search skips a removed page", "Payslip.pdf (pages 1, 2)" in t("#rp-msg"), t("#rp-msg"))
        pg.evaluate("document.querySelector('#rp-pages').scrollIntoView()"); pg.wait_for_timeout(1000); pg.screenshot(path=OUT + f"/many_removed_{w}.png"); chk(f"[{w}] every button fits on its card", pg.evaluate("[...document.querySelectorAll('#rp-pages button[data-out]')].every(x=>x.scrollWidth<=x.clientWidth+1&&x.offsetHeight>=44&&x.offsetHeight<60)"))
        pg.click("#rp-go"); ready(); _, c1 = save(r.nth(0).locator("button.primary")); d = lambda x, y: sum(abs(i - j) for i, j in zip(x.getdata(), y.getdata())); chk(f"[{w}] the right page is missing", pages(c1) == 3 and d(look(c1, 2), look(a1, 2)) < 200 and d(look(c1, 1), look(a1, 1)) > 200, (d(look(c1, 2), look(a1, 2)), d(look(c1, 1), look(a1, 1)))); pg.click("#rp-new")
        # ---- skipping locked ones ----
        pg.set_input_files("#rp-file", [LOCK, JUL]); pg.wait_for_selector("#rp-lock:visible"); pg.click("#rp-cancel"); pg.wait_for_selector("#rp-work:visible"); chk(f"[{w}] a locked file can be skipped", pg.locator("#rp-pages .pg").count() == 2); pg.click("#rp-new")
        pg.set_input_files("#rp-file", [LOCK, LOCK]); pg.wait_for_selector("#rp-lock:visible"); pg.fill("#rp-pw", "1234"); pg.click("#rp-open"); opened(2); chk(f"[{w}] the same password is not asked twice", True); pg.click("#rp-new")
        pg.set_input_files("#rp-file", [LOCK]); pg.wait_for_selector("#rp-lock:visible"); pg.click("#rp-cancel"); pg.wait_for_timeout(300); chk(f"[{w}] cancel goes back", pg.locator("#rd-empty").is_visible())
        pg.set_input_files("#rp-file", [LONGN, JUL]); opened(2); chk(f"[{w}] a very long name fits", pg.evaluate("document.documentElement.scrollWidth-innerWidth") <= 0); pg.click("#rp-new")
        # ---- closing while files are still opening ----
        pg.set_input_files("#rp-file", [F + "long.pdf", JUL, AUG]); pg.evaluate("document.querySelector('#rp-new').click()"); pg.set_input_files("#rp-file", [AUG]); pg.wait_for_selector("#rp-work:visible"); pg.wait_for_timeout(2500); chk(f"[{w}] starting over halfway leaves nothing behind", pg.locator("#rp-pages .pg").count() == 3)
        chk(f"[{w}] no errors, no outside connections", not errs and not out, str(errs[:2] + out[:2])); ctx.close()
    br.close()
finally:
    if srv: srv.terminate()
    shutil.rmtree(T)
print("ALL PASSED" if ok else "SOME FAILED"); sys.exit(0 if ok else 1)
