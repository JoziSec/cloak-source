import os, sys; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__))); from _paths import *  # noqa
import subprocess, time
from PIL import Image
from playwright.sync_api import sync_playwright
srv = subprocess.Popen(["python3", "-m", "http.server", "8769", "--bind", "127.0.0.1", "-d", APP], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
time.sleep(1); URL = "http://127.0.0.1:8769/"; ok = True
ANIM = "el => getComputedStyle(el).animationName"
try:
    with sync_playwright() as pw:
        br = pw.chromium.launch()
        pg = br.new_context(viewport={"width": 420, "height": 860}, device_scale_factor=2, is_mobile=True, bypass_csp=True).new_page()
        pg.goto(URL); pg.wait_for_function("document.querySelector('#pick').textContent==='CHOOSE FILES'", timeout=30000); pg.evaluate("document.body.classList.contains('in-tool') || go('clean','push')")
        pg.set_input_files("#file", [FIX + "/fx/sample.jpg"])
        pg.wait_for_function("document.querySelector('[data-a=clean]')", timeout=30000)
        pg.evaluate("document.querySelectorAll('.card').forEach(c=>{const t=c.querySelector('[data-a=open]'); if(t && t.textContent.includes('Hide')) t.click();})")
        r = {k: pg.eval_on_selector(sel, ANIM) for k, sel in (("Choose files", "#pick"), ("Remove hidden data", "[data-a=clean]"), ("Support button (should not)", "#donate2"))}
        frames = []
        for i in range(16):
            pg.wait_for_timeout(200); frames.append(pg.screenshot(clip={"x": 0, "y": 200, "width": 420, "height": 560}))
        pg.click("[data-a=clean]", force=True); pg.wait_for_function("document.querySelector('[data-a=save],[data-a=saveto]')", timeout=30000)
        sel = "[data-a=saveto]" if pg.query_selector("[data-a=saveto]") else "[data-a=save]"
        r["Save clean copy / Save to…"] = pg.eval_on_selector(sel, ANIM)
        ghost = pg.query_selector(".acts .ghost")
        if ghost: r["Downloads/Share small buttons (should not)"] = ghost.evaluate("el => getComputedStyle(el).animationName")
        for k, v in r.items():
            want = "none" if "should not" in k else "breathe"; good = v == want; ok &= good
            print(f"{'PASS' if good else 'FAIL'} {k}: {v}")
        # reduced motion: no animation
        p2 = br.new_context(reduced_motion="reduce", bypass_csp=True).new_page(); p2.goto(URL)
        p2.wait_for_function("document.querySelector('#pick').textContent==='CHOOSE FILES'", timeout=30000); p2.evaluate("document.body.classList.contains('in-tool') || go('clean','push')")
        rm = p2.eval_on_selector("#pick", ANIM); good = rm == "none"; ok &= good
        print(f"{'PASS' if good else 'FAIL'} reduced motion turns pulse off: {rm}")
        br.close()
    import io
    imgs = [Image.open(io.BytesIO(f)).convert("P", palette=Image.ADAPTIVE) for f in frames]
    imgs[0].save(OUT + "/pulse_preview.gif", save_all=True, append_images=imgs[1:], duration=200, loop=0)
finally:
    srv.terminate()
print("ALL PASSED" if ok else "SOME FAILED")
