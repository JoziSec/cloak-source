import os, sys; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__))); from _paths import *  # noqa
# Checks that files locked by the previous release still open in this one.
# Usage: python3 compat_lock_test.py <folder of the previous release, e.g. a checkout of the GitHub Pages repo>
if len(sys.argv) < 2: raise SystemExit("give the folder of the previous release (see the comment at the top)")
OLD = os.path.abspath(sys.argv[1])
import subprocess, time
from playwright.sync_api import sync_playwright
ok = True
old = subprocess.Popen(["python3", "-m", "http.server", "8816", "--bind", "127.0.0.1", "-d", OLD], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
new = subprocess.Popen(["python3", "-m", "http.server", "8817", "--bind", "127.0.0.1", "-d", APP], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL); time.sleep(1)
try:
  with sync_playwright() as pw:
    br = pw.chromium.launch(); ctx = br.new_context(accept_downloads=True)
    ctx.add_init_script("window.showSaveFilePicker && (window.showSaveFilePicker = () => Promise.reject(new Error('x')))")
    pg = ctx.new_page(); pg.goto("http://127.0.0.1:8816/#lock"); pg.wait_for_timeout(2500)
    outs = {}
    for fmt in ("locked", "html"):
        pg.set_input_files("#lk-file", FIX + "/fx/sample.pdf"); pg.fill("#lk-pw", "old version pass"); pg.fill("#lk-pw2", "old version pass")
        pg.click(f"#lk-lock .seg [data-fmt={fmt}]"); pg.click("#lk-go"); pg.locator("#lk-out button", has_text="SAVE TO…").wait_for(timeout=60000)
        with pg.expect_download() as d: pg.locator("#lk-out button", has_text="SAVE TO…").click()
        p = f"/tmp/old_{fmt}"; d.value.save_as(p); outs[fmt] = p
    pg2 = ctx.new_page(); pg2.goto("http://127.0.0.1:8817/#lock"); pg2.wait_for_timeout(2500); pg2.click("#t-lock [data-lk=unlock]")
    for fmt, p in outs.items():
        pg2.set_input_files("#ul-file", p); pg2.fill("#ul-pw", "old version pass"); pg2.click("#ul-go"); pg2.locator("#ul-out button", has_text="SAVE TO…").wait_for(timeout=60000)
        with pg2.expect_download() as d: pg2.locator("#ul-out button", has_text="SAVE TO…").click()
        d.value.save_as("/tmp/back.pdf"); same = open("/tmp/back.pdf", "rb").read() == open(FIX + "/fx/sample.pdf", "rb").read()
        ok &= same; print(("PASS" if same else "FAIL"), f"file locked by the old app ({fmt}) opens in JoziSec Cloak, identical")
    br.close()
finally: old.terminate(); new.terminate()
print("ALL PASSED" if ok else "SOME FAILED")
