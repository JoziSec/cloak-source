import os, sys; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__))); from _paths import *  # noqa
import hashlib, subprocess, time, json
from playwright.sync_api import sync_playwright
SRC = APP
srv = subprocess.Popen(["python3", "-m", "http.server", "8766", "--bind", "127.0.0.1", "-d", SRC], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
time.sleep(1); URL = "http://127.0.0.1:8766/"; ok = True
try:
    with sync_playwright() as pw:
        br = pw.chromium.launch()
        ctx = br.new_context(viewport={"width": 1280, "height": 860}, accept_downloads=True, bypass_csp=True)
        pg = ctx.new_page(); errs = []; pg.on("pageerror", lambda e: errs.append(str(e)))
        pg.goto(URL); pg.wait_for_function("document.querySelector('#pick').textContent==='CHOOSE FILES'", timeout=30000); pg.evaluate("document.body.classList.contains('in-tool') || go('clean','push')")
        pg.wait_for_function("navigator.serviceWorker.ready.then(()=>true)", timeout=15000)
        pg.reload(); pg.wait_for_function("!!navigator.serviceWorker.controller", timeout=15000)
        cdp = ctx.new_cdp_session(pg)
        inst = cdp.send("Page.getInstallabilityErrors")
        errs_i = [e["errorId"] for e in inst.get("installabilityErrors", [])]
        print("PC install check (Chrome):", "INSTALLABLE" if not errs_i else errs_i); ok &= not errs_i
        man = cdp.send("Page.getAppManifest")
        print("manifest parse errors:", man.get("errors") or "none"); ok &= not man.get("errors")
        print("Open-with support available in this browser:", pg.evaluate("'launchQueue' in window"))
        pg.set_input_files("#file", [FIX + "/cfx/camera_edited.jpg", FIX + "/fx/sample.docx"])
        pg.wait_for_function("document.querySelectorAll('.orow').length==2", timeout=30000)
        pg.click("#cleanall"); pg.wait_for_function("document.querySelectorAll('[data-a=save],[data-a=saveto]').length>=2", timeout=60000)
        print("buttons on PC:", pg.evaluate("[...document.querySelectorAll('.acts')][0].innerText.replace(/\\n/g,' | ')"))
        pg.wait_for_timeout(800); pg.screenshot(path=OUT + "/pwa_pc.png")
        print("errors:", errs or "none"); ok &= not errs
        br.close()
finally:
    srv.terminate()
print("ALL PASSED" if ok else "SOME FAILED")
