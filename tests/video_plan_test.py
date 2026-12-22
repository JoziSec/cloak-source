import os, sys; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__))); from _paths import *  # noqa
# video_plan_test.py — part of the test suite; GPL-3.0-or-later.
# Videos are cleaned from a plan (the original file plus small replaced pieces) instead of a full copy.
# Checks that the plan gives exactly the same bytes as cleaning a copy, for every sample video, in both builds.
import glob, subprocess, time
from playwright.sync_api import sync_playwright
target = sys.argv[1] if len(sys.argv) > 1 else APP
VIDEOS = sorted(glob.glob(FIX + "/fx/*.mp4") + glob.glob(FIX + "/fx/*.mov") + glob.glob(FIX + "/cfx/*.mp4") + glob.glob(FIX + "/cfx/*.mov"))
COMPARE = """async (name) => {
  const hex = async (b) => [...new Uint8Array(await crypto.subtle.digest('SHA-256', await b.arrayBuffer()))].map(x => x.toString(16).padStart(2, '0')).join('');
  const plan = await CloakEngine.plan('/in/1', name);
  if (!plan) return 'no plan';
  const src = MemFS.getBlob('/in/1'), parts = []; let pos = 0;
  for (const [o, n, d] of JSON.parse(plan)) { if (o > pos) parts.push(src.slice(pos, o)); parts.push(d ? Uint8Array.from(atob(d), c => c.charCodeAt(0)) : new Uint8Array(n)); pos = o + n; }
  if (pos < src.size) parts.push(src.slice(pos));
  await CloakEngine.clean('/in/1', '/out/copy');
  const a = await hex(new Blob(parts)), b = await hex(MemFS.getBlob('/out/copy'));
  return a === b ? 'same' : 'DIFFERENT';
}"""
fails = 0
srv = None
if os.path.isdir(target):
    srv = subprocess.Popen([sys.executable, "-m", "http.server", "8793", "-d", target], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL); time.sleep(1)
    url = "http://localhost:8793/"
else:
    url = "file://" + target.replace(" ", "%20")
try:
    with sync_playwright() as pw:
        b = pw.chromium.launch(); pg = b.new_page(bypass_csp=True); pg.goto(url); pg.wait_for_function("window.CloakEngine", timeout=30000)
        for v in VIDEOS:
            pg.evaluate("async (u) => MemFS.putBlob('/in/1', await (await fetch(u)).blob())", "data:application/octet-stream;base64," + __import__("base64").b64encode(open(v, "rb").read()).decode())
            r = pg.evaluate(COMPARE, os.path.basename(v)); ok = r == "same"; fails += not ok
            print(("PASS " if ok else "FAIL ") + os.path.basename(v) + ": " + r)
        # a photo has no plan and must still be cleaned the normal way
        pg.evaluate("async (u) => MemFS.putBlob('/in/1', await (await fetch(u)).blob())", "data:image/jpeg;base64," + __import__("base64").b64encode(open(FIX + "/fx/sample.jpg", "rb").read()).decode())
        r = pg.evaluate("() => CloakEngine.plan('/in/1', 'sample.jpg')"); ok = r == ""; fails += not ok
        print(("PASS" if ok else "FAIL") + " photos have no plan")
        b.close()
finally:
    if srv: srv.terminate()
print("PASSED" if not fails else f"{fails} FAILED")
