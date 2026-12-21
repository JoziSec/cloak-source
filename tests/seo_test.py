import os, sys; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__))); from _paths import *  # noqa
import subprocess, time, re
from playwright.sync_api import sync_playwright
ok = True
def chk(n, c, i=""):
    global ok; ok &= bool(c); print(("PASS " if c else "FAIL ") + n + (f"  [{i}]" if i else ""))
srv = subprocess.Popen(["python3", "-m", "http.server", "8797", "--bind", "127.0.0.1", "-d", APP], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL); time.sleep(1)
try:
  # what a search engine reads: the tool names, descriptions and links are in the page itself, not added by script
  html = open(APP + "/index.html").read()
  for k in ["clean", "redact", "scanner", "pdf", "lock", "convert", "qr", "pass"]:
      chk(f"page source has a real link to #{k}", f'href="#{k}"' in html)
  for words in ["hidden-data removal", "black out faces", "sign and shrink PDFs", "Change format, resize and shrink photos", "Password-protect files", "Strong passwords", "check where they lead", "Photograph pages into a clean PDF", "document scanner"]:
      chk(f"page source mentions '{words}'", words in html)
  chk("canonical + description still present", 'rel="canonical" href="https://jozisec.github.io/cloak/"' in html and 'name="description"' in html)
  with sync_playwright() as pw:
    br = pw.chromium.launch()
    for label, url in (("website", "http://127.0.0.1:8797/"), ("single file", SINGLE_URL)):
        for vp in ((1920, 1080), (390, 844)):
            pg = br.new_page(viewport={"width": vp[0], "height": vp[1]}); errs = []
            pg.on("pageerror", lambda e: errs.append(str(e))); pg.on("console", lambda m: m.type == "error" and errs.append(m.text))
            pg.goto(url); pg.locator("#pick").filter(has_text="CHOOSE FILES").wait_for(state="attached", timeout=60000)
            good = pg.locator("#tiles a.tile:visible").count() == 8
            for k in ["pdf", "qr", "scanner", "clean"]:
                pg.mouse.wheel(0, 2000); pg.wait_for_timeout(200)
                pg.locator(f"#tile-{k}").click(); pg.wait_for_timeout(500)
                vis = pg.evaluate("[...document.querySelectorAll('[data-tab]')].filter(e=>!e.hidden).map(e=>e.dataset.tab)[0]")
                good &= vis == k and pg.evaluate("scrollY") < 50
                pg.click("#home-btn"); pg.wait_for_timeout(300)
            good &= not errs and not pg.evaluate("document.documentElement.scrollWidth > innerWidth")
            chk(f"[{label} {vp[0]}] 8 tiles open their tool at the top; no sideways scroll; no errors {errs[:2]}", good)
            pg.close()
    pg = br.new_page()
    for f in ("robots.txt", "sitemap.xml"):
        r = pg.request.get("http://127.0.0.1:8797/" + f); chk(f"{f} served", r.ok)
    br.close()
finally: srv.terminate()
print("ALL PASSED" if ok else "SOME FAILED")
