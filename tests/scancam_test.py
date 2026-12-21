import os, sys; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__))); from _paths import *  # noqa
import sys, time, subprocess
from playwright.sync_api import sync_playwright
SRC = sys.argv[1] if len(sys.argv) > 1 else APP; OUT = OUT; ok = True
import os; os.makedirs(OUT, exist_ok=True)
def check(c, m):
    global ok; ok &= bool(c); print(("PASS " if c else "FAIL ") + m)
srv = subprocess.Popen(["python3", "-m", "http.server", "8785", "--bind", "127.0.0.1", "-d", SRC], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL); time.sleep(1)
URL = "http://127.0.0.1:8785/index.html"
try:
  with sync_playwright() as p:
    # 1) camera allowed: the fake camera shows the photographed page
    b = p.chromium.launch(args=["--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream", "--use-file-for-fake-video-capture=" + video("cam")])
    ctx = b.new_context(viewport={"width": 390, "height": 844}, device_scale_factor=2, is_mobile=True, has_touch=True, bypass_csp=True)
    ctx.grant_permissions(["camera"], origin="http://127.0.0.1:8785")
    pg = ctx.new_page(); errs = []; pg.on("pageerror", lambda e: errs.append(str(e)))
    pg.goto(URL); pg.wait_for_timeout(1500); pg.click("#tile-scanner"); pg.wait_for_timeout(400)
    pg.click("#sc-cam"); pg.wait_for_selector("#sc-camview:not([hidden])", timeout=15000)
    pg.wait_for_function("document.querySelector('#sc-video').videoWidth>0", timeout=15000); pg.wait_for_timeout(800)
    check(pg.is_visible("#sc-snap") and not pg.is_visible("#sc-empty"), "TAKE PHOTO opens the camera inside the app, with a shutter button")
    pg.screenshot(path=f"{OUT}/camera_live.png")
    gs = "(()=>{const g=document.querySelector('#t-scanner .scguide').getBoundingClientRect();return g.height/g.width})()"
    vr = pg.evaluate("(()=>{const v=document.querySelector('#sc-video');return v.videoHeight/v.videoWidth})()")
    check(vr > 1, f"upright phone gets a tall camera picture (height/width {vr:.2f})")
    check(abs(pg.evaluate(gs) - 1.414) < 0.03, f"A4 frame is a tall rectangle (height/width {pg.evaluate(gs):.3f})")
    pg.click("#sc-frame [data-fr=square]"); pg.wait_for_timeout(300); check(abs(pg.evaluate(gs) - 1) < 0.03, f"square frame is square ({pg.evaluate(gs):.3f})")
    pg.screenshot(path=f"{OUT}/camera_square.png")
    pg.click("#sc-frame [data-fr=receipt]"); pg.wait_for_timeout(300); check(abs(pg.evaluate(gs) - 2.6) < 0.06, f"receipt frame is long and narrow ({pg.evaluate(gs):.2f})")
    pg.screenshot(path=f"{OUT}/camera_receipt.png")
    pg.click("#sc-frame [data-fr=a4]"); pg.wait_for_timeout(300)
    pg.click("#sc-snap"); pg.wait_for_selector("#sc-edit:not([hidden])", timeout=30000); pg.wait_for_timeout(600)
    live = pg.evaluate("!!document.querySelector('#sc-video').srcObject")
    check(not live and pg.is_hidden("#sc-camview"), "after the shot the camera turns off")
    info = pg.inner_text("#sc-edinfo"); check("found" in info.lower(), f"the photographed page is found: '{info}'")
    pg.screenshot(path=f"{OUT}/camera_editor.png")
    pg.click("#sc-keep"); pg.wait_for_selector("#sc-work:not([hidden])", timeout=30000)
    check(pg.locator("#sc-pages .pg").count() == 1, "page kept from the camera")
    pg.click("#sc-addcam"); pg.wait_for_selector("#sc-camview:not([hidden])", timeout=15000)
    pg.click("#sc-camx"); pg.wait_for_timeout(400)
    check(pg.is_visible("#sc-work") and pg.locator("#sc-pages .pg").count() == 1, "+ TAKE PHOTO then CANCEL goes back to the pages")
    pg.click("#sc-addcam"); pg.wait_for_selector("#sc-camview:not([hidden])", timeout=15000)
    pg.click("#home-btn"); pg.wait_for_timeout(500)
    check(pg.evaluate("!document.querySelector('#sc-video').srcObject"), "leaving the tool turns the camera off")
    check(not errs, f"no page errors: {errs or 'none'}"); b.close()
    # 1b) nothing to find (blank grey picture): corners start on the A4 frame, so the page comes out A4-shaped
    b = p.chromium.launch(args=["--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream", "--use-file-for-fake-video-capture=" + video("grey")])
    ctx = b.new_context(viewport={"width": 390, "height": 844}, device_scale_factor=2, is_mobile=True, has_touch=True, bypass_csp=True)
    ctx.grant_permissions(["camera"], origin="http://127.0.0.1:8785"); pg = ctx.new_page()
    pg.goto(URL); pg.wait_for_timeout(1500); pg.click("#tile-scanner"); pg.wait_for_timeout(400); pg.click("#sc-cam")
    pg.wait_for_function("document.querySelector('#sc-video').videoWidth>0", timeout=15000); pg.wait_for_timeout(600)
    pg.click("#sc-snap"); pg.wait_for_selector("#sc-edit:not([hidden])", timeout=30000); info = pg.inner_text("#sc-edinfo")
    pg.screenshot(path=f"{OUT}/camera_fallback_editor.png")
    pg.click("#sc-keep"); pg.wait_for_selector("#sc-work:not([hidden])", timeout=30000)
    d = pg.evaluate("(()=>{const i=document.querySelector('#sc-pages img');return [i.naturalWidth,i.naturalHeight]})()")
    check("Couldn't find" in info and abs(d[1] / d[0] - 1.414) < 0.03, f"no page found: corners start on the A4 frame (page {d[0]}x{d[1]}, '{info[:40]}…')")
    b.close()
    # 2) camera blocked: a clear message instead of nothing
    b = p.chromium.launch(); ctx = b.new_context(viewport={"width": 390, "height": 844}, is_mobile=True, has_touch=True, bypass_csp=True)
    pg = ctx.new_page(); pg.add_init_script("navigator.mediaDevices.getUserMedia = () => Promise.reject(Object.assign(new Error('denied'), {name:'NotAllowedError'}))")
    pg.goto(URL); pg.wait_for_timeout(1500); pg.click("#tile-scanner"); pg.wait_for_timeout(400); pg.click("#sc-cam"); pg.wait_for_timeout(600)
    msg = pg.inner_text("#sc-camerr") if pg.is_visible("#sc-camerr") else ""
    check("blocked" in msg and "Site settings" in msg, f"blocked camera explains how to allow it: '{msg[:70]}…'")
    pg.screenshot(path=f"{OUT}/camera_blocked.png"); b.close()
finally:
    srv.terminate()
print("ALL PASSED" if ok else "SOME FAILED")
