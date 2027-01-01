import os, sys; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__))); from _paths import *  # noqa
import subprocess, time
from playwright.sync_api import sync_playwright
ok = True
def chk(n, c, i=""):
    global ok; ok &= bool(c); print(("PASS " if c else "FAIL ") + n + (f"  [{i}]" if i else ""))
WANT = {"clean": ["AI DETECTION", "CLEANING"], "redact": ["HOW IT WORKS", "THE SAVED PDF", "THE SAVED PHOTO"], "pdf": ["WHAT YOU CAN DO", "GOOD TO KNOW"],
        "lock": ["HOW IT'S PROTECTED", "SENDING IT"], "convert": ["WHAT IT DOES", "GOOD TO KNOW"], "qr": ["MAKING CODES", "CHECKING CODES"],
        "pass": ["HOW THEY'RE MADE", "THE STRENGTH CHECK"]}
srv = subprocess.Popen(["python3", "-m", "http.server", "8812", "--bind", "127.0.0.1", "-d", APP], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL); time.sleep(1)
try:
  with sync_playwright() as pw:
    br = pw.chromium.launch()
    for label, url in (("website", "http://127.0.0.1:8812/"), ("single", SINGLE_URL)):
      for w in (390, 1920):
        pg = br.new_page(viewport={"width": w, "height": 900}); errs = []; pg.on("pageerror", lambda e: errs.append(str(e)))
        pg.goto(url); pg.locator("#pick").filter(has_text="CHOOSE FILES").wait_for(state="attached", timeout=60000)
        for k, want in WANT.items():
            pg.evaluate(f"go('{k}', true)"); pg.wait_for_timeout(250)
            heads = pg.evaluate("[...document.querySelectorAll('footer .grid > section')].filter(s => s.offsetParent !== null).map(s => s.querySelector('h4').textContent)")
            chk(f"[{label} {w}] {k:8}: footer shows only its own boxes", heads == want + ["PRIVATE BY DESIGN"], str(heads))
        pg.evaluate("go('home', true)"); pg.wait_for_timeout(250)
        heads = pg.evaluate("[...document.querySelectorAll('footer .grid > section')].filter(s => s.offsetParent !== null).map(s => s.querySelector('h4').textContent)")
        chk(f"[{label} {w}] home    : footer shows only PRIVATE BY DESIGN", heads == ["PRIVATE BY DESIGN"], str(heads))
        chk(f"[{label} {w}] support button everywhere, no errors", pg.is_visible("#donate2") and not errs, str(errs[:2]))
        pg.close()
    br.close()
finally: srv.terminate()
print("ALL PASSED" if ok else "SOME FAILED")
