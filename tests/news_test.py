# news_test.py — the What's new window: once after an update, never for new people. Part of the test suite; GPL-3.0-or-later.
import os, sys; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__))); from _paths import *  # noqa
import tempfile, time
from playwright.sync_api import sync_playwright
ok = True
def chk(n, c, i=""):
    global ok; ok &= bool(c); print(("PASS " if c else "FAIL ") + n + (f"  [{i}]" if i else ""))
D = tempfile.mkdtemp(); shutil.copytree(APP, D + "/a"); A = D + "/a/"; new = open(A + "index.html").read(); sw = open(A + "sw.js").read()
def older():  # the app as it was before this window existed
    open(A + "index.html", "w").write(new.replace("(function news() {", "(function news() { return;", 1)); open(A + "sw.js", "w").write(sw.replace('BUILD = "', 'BUILD = "old'))
srv = subprocess.Popen(["python3", "-m", "http.server", "8847", "--bind", "127.0.0.1", "-d", D + "/a"], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL); time.sleep(1); U = "http://127.0.0.1:8847/"
try:
  with sync_playwright() as pw:
    br = pw.chromium.launch(); opened = lambda g: g.evaluate("document.querySelector('#newsdlg').open")
    for name, kw in (("phone", pw.devices["Pixel 7"]), ("pc", {"viewport": {"width": 1366, "height": 768}})):
        older(); c = br.new_context(**kw); g = c.new_page(); errs = []; g.on("pageerror", lambda e: errs.append(str(e))); g.goto(U); g.wait_for_timeout(4000)
        open(A + "index.html", "w").write(new); open(A + "sw.js", "w").write(sw); g.reload(); g.wait_for_timeout(5000); g.locator("button:visible", has_text="UPDATE").first.click(); g.wait_for_timeout(3000)
        chk(f"{name}: opens after an update", opened(g) and "Redact: remove pages" in g.inner_text("#newsl") and "several PDFs at once" in g.inner_text("#newsl") and "no more drawing by accident" in g.inner_text("#newsl") and "Black out parts of a PDF" in g.inner_text("#newsl") and "0.2.3" not in g.inner_text("#newsl")); g.screenshot(path=OUT + f"/news_{name}.png")
        b = g.locator("#newsdlg").bounding_box(); chk(f"{name}: fits the screen", b["x"] >= 0 and b["x"] + b["width"] <= g.viewport_size["width"] + 1)
        g.click("#newsl [data-to=redact]"); g.wait_for_timeout(500); chk(f"{name}: Show me opens the tool", not opened(g) and g.locator("#rp-pick").is_visible())
        g.goto(U); g.wait_for_timeout(2500); chk(f"{name}: doesn't come back", not opened(g)); g.click("#newsgo"); chk(f"{name}: the button at the bottom shows older news too", opened(g) and "0.2.3" in g.inner_text("#newsl") and g.inner_text("#newsl").count("0.2.4") == 1); g.click("#newsok"); chk(f"{name}: Got it closes it", not opened(g) and not errs, str(errs)); c.close()
    c = br.new_context(); g = c.new_page(); g.goto(U); g.wait_for_timeout(4000); a = opened(g); g.reload(); g.wait_for_timeout(2500); chk("new people never see it", not a and not opened(g)); c.close()
    g = br.new_page(); g.goto(SINGLE_URL); g.wait_for_timeout(2500); a = opened(g); g.click("#newsgo"); chk("single file: only when asked", not a and opened(g))
finally: srv.terminate(); shutil.rmtree(D, ignore_errors=True)
print("ALL PASSED" if ok else "SOME FAILED")
