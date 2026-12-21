import os, sys; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__))); from _paths import *  # noqa
# Serve the app folder like a website and test it as a phone would use it.
import hashlib, os, subprocess, time, json
from playwright.sync_api import sync_playwright
SRC = APP; FX = FIX + "/fx"; DESK = FIX + "/expected"
srv = subprocess.Popen(["python3", "-m", "http.server", "8765", "--bind", "127.0.0.1", "-d", SRC], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
time.sleep(1); URL = "http://127.0.0.1:8765/"; ok = True
def check(c, msg):
    global ok; ok &= bool(c); print(("PASS " if c else "FAIL ") + msg)
try:
    with sync_playwright() as pw:
        br = pw.chromium.launch()
        # strict: the page's own lockdown policy on
        sp = br.new_context(viewport={"width": 390, "height": 844}, is_mobile=True).new_page(); se = []
        sp.on("console", lambda m: m.type == "error" and se.append(m.text))
        sp.goto(URL); sp.locator("#pick").filter(has_text="CHOOSE FILES").wait_for(state="attached", timeout=30000); sp.evaluate("document.body.classList.contains('in-tool') || go('clean','push')")
        check(not se, f"starts on a phone screen with the lockdown policy on (errors: {se or 'none'})")
        ctx = br.new_context(viewport={"width": 390, "height": 844}, device_scale_factor=2, is_mobile=True, has_touch=True, accept_downloads=True, bypass_csp=True)
        pg = ctx.new_page(); outside, errs = [], []
        pg.on("request", lambda r: not r.url.startswith(("http://127.0.0.1:8765", "data:", "blob:")) and outside.append(r.url))
        pg.on("pageerror", lambda e: errs.append(str(e)))
        pg.add_init_script("window.showSaveFilePicker = undefined;")  # phone browser without the folder picker: one save button that downloads
        pg.goto(URL)
        pg.wait_for_function("document.querySelector('#pick').textContent==='CHOOSE FILES'", timeout=30000); pg.evaluate("document.body.classList.contains('in-tool') || go('clean','push')")
        pg.wait_for_function("navigator.serviceWorker && navigator.serviceWorker.ready.then(()=>true)", timeout=15000)
        pg.reload(); pg.wait_for_function("!!navigator.serviceWorker.controller", timeout=15000)
        check(True, "offline helper installed and controlling the app")
        man = pg.evaluate("fetch('manifest.webmanifest').then(r=>r.json())")
        icons_ok = all(pg.evaluate(f"fetch('{i['src']}').then(r=>r.ok)") for i in man["icons"])
        check(man["display"] == "standalone" and icons_ok and "share_target" in man, "installable: manifest, standalone display, icons, share target")
        # go offline and reload: the app must still open and work
        ctx.set_offline(True)
        pg.reload(); pg.wait_for_function("document.querySelector('#pick').textContent==='CHOOSE FILES'", timeout=30000); pg.evaluate("document.body.classList.contains('in-tool') || go('clean','push')")
        check(True, "opens and starts with the phone OFFLINE")
        names = ["sample.jpg", "sample.heic", "sample.mov", "sample.pdf", "sample.docx"]
        pg.set_input_files("#file", [f"{FX}/{n}" for n in names])
        pg.wait_for_function(f"document.querySelectorAll('.orow').length=={len(names)}", timeout=60000)
        pg.click("#cleanall", force=True); pg.wait_for_function(f"document.querySelectorAll('[data-a=save]').length=={len(names)}", timeout=120000)
        for i, n in enumerate(names):
            with pg.expect_download() as d: pg.query_selector_all("[data-a=save]")[i].click(force=True)
            p = f"/tmp/pwa_{d.value.suggested_filename}"; d.value.save_as(p)
            base, ext = os.path.splitext(n)
            same = hashlib.sha256(open(p, "rb").read()).digest() == hashlib.sha256(open(f"{DESK}/{base}_clean{ext}", "rb").read()).digest()
            check(same, f"offline clean + save {n} -> {d.value.suggested_filename} identical to desktop")
        # Android "Share to": post a file to the share target, then open the app as Android would
        pg.evaluate("""async () => { const b = await (await fetch('jozisec-icon-192.png')).blob();
            const fd = new FormData(); fd.append('files', new File([b], 'shared_photo.png', {type:'image/png'}));
            await fetch('share-target', {method:'POST', body: fd}); }""")
        pg.goto(URL + "?shared=1")
        pg.wait_for_function("[...document.querySelectorAll('.fname')].some(e=>e.textContent==='shared_photo.png')", timeout=30000)
        check(True, "file shared in from another app opens in the app")
        pg.evaluate("window.scrollTo(0,0)"); pg.screenshot(path=OUT + "/pwa_phone.png")
        check(not outside, f"no requests outside the app's own site: {outside or 'none'}")
        check(not errs, f"no page errors: {errs or 'none'}")
        check(not pg.evaluate("document.documentElement.scrollWidth > innerWidth"), "fits the phone screen")
        br.close()
finally:
    srv.terminate()
print("ALL PASSED" if ok else "SOME FAILED")
