import os, sys; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__))); from _paths import *  # noqa
# new_types_test.py — part of the test suite; GPL-3.0-or-later.
# Excel, PowerPoint, M4A and WAV: each sample (made by make_office_audio_fixtures.py) is scanned, cleaned the way the
# page does it, scanned again, and searched byte by byte for the made-up personal data it started with.
import base64, json, subprocess, time
from playwright.sync_api import sync_playwright
target = sys.argv[1] if len(sys.argv) > 1 else APP
SECRETS = ["Alex Example", "alex.example", "Sam Reviewer", "Example Ltd", "Jordan Boss", "EXAMPLE-SRV", "Example Bank", "53.0583", "Zoom H5", "whistleblower"]
EXPECT = {  # what the scan must find in each sample
    "sample.xlsx": ["Excel spreadsheet", "Folder it was saved in", "Printer name", "Comment authors", "People in threaded comments", "Hidden sheets", "Company"],
    "sample.pptx": ["PowerPoint presentation", "Comment authors", "Speaker notes", "Company", "Pictures with their own metadata"],
    "sample.m4a": ["M4A audio", "GPS location", "artist"],
    "sample.wav": ["WAV audio", "Originator", "Artist", "Recorder notes", "dc:creator"],
}
RUN = """async ([name, b64]) => {
  const bytes = Uint8Array.from(atob(b64), c => c.charCodeAt(0));
  MemFS.putBlob('/in/t', new Blob([bytes]));
  const before = JSON.parse(await CloakEngine.inspect('/in/t', name));
  const plan = await CloakEngine.plan('/in/t', name);
  let out;
  if (plan) {   // as the page does for audio and video: original plus replaced pieces
    const src = MemFS.getBlob('/in/t'), parts = []; let pos = 0;
    for (const [o, n, d] of JSON.parse(plan)) { if (o > pos) parts.push(src.slice(pos, o)); parts.push(d ? Uint8Array.from(atob(d), c => c.charCodeAt(0)) : new Uint8Array(n)); pos = o + n; }
    if (pos < src.size) parts.push(src.slice(pos));
    out = new Blob(parts); MemFS.putBlob('/out/t', out);
  } else { await CloakEngine.clean('/in/t', '/out/t'); out = MemFS.getBlob('/out/t'); }
  const after = JSON.parse(await CloakEngine.inspect('/out/t', name));
  const ab = new Uint8Array(await out.arrayBuffer());
  return { before, after, plan: !!plan, size: [bytes.length, ab.length], out: btoa(Array.from(ab, b => String.fromCharCode(b)).join('')) };
}"""
fails = 0
def check(ok, msg):
    global fails; fails += not ok; print(("PASS " if ok else "FAIL ") + msg)
srv = None
if os.path.isdir(target):
    srv = subprocess.Popen([sys.executable, "-m", "http.server", "8792", "-d", target], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL); time.sleep(1); url = "http://localhost:8792/"
else:
    url = "file://" + target.replace(" ", "%20")
try:
    with sync_playwright() as pw:
        b = pw.chromium.launch(); pg = b.new_page(bypass_csp=True); pg.goto(url); pg.wait_for_function("window.CloakEngine", timeout=30000)
        for name, want in EXPECT.items():
            raw = open(f"{FIX}/fx/{name}", "rb").read()
            r = pg.evaluate(RUN, [name, base64.b64encode(raw).decode()])
            text = r["before"]["kind"] + " " + json.dumps(r["before"]["fields"])
            check(all(w in text for w in want), f"{name}: scan finds {', '.join(want)}" + ("" if all(w in text for w in want) else f" (missing {[w for w in want if w not in text]})"))
            out = base64.b64decode(r["out"])
            import zipfile, io
            blobs = [out]
            if name.endswith(("xlsx", "pptx")):
                z = zipfile.ZipFile(io.BytesIO(out)); blobs = [z.read(n) for n in z.namelist()]
            left = sorted({s for s in SECRETS for d in blobs for enc in ("utf-8", "utf-16-le") if s.encode(enc) in d})
            check(not left, f"{name}: no personal data left in the cleaned file" + (f" (found {left})" if left else ""))
            risky = [f for f in r["after"]["fields"] if f["risk"] in ("high", "medium") and f["group"] != "Check yourself"]
            check(not risky, f"{name}: scan of the cleaned copy is clear" + (f" ({risky[:3]})" if risky else ""))
            if name.endswith(("wav", "m4a")):
                check(r["plan"] and r["size"][0] == r["size"][1], f"{name}: cleaned without a copy, same size")
            open(f"{OUT}/clean_{name}", "wb").write(out)
        b.close()
finally:
    if srv: srv.terminate()
# the cleaned files must still open in other software
import shutil
if shutil.which("ffmpeg"):
    for n in ("sample.m4a", "sample.wav"):
        ok = subprocess.run(["ffmpeg", "-v", "error", "-i", f"{OUT}/clean_{n}", "-f", "null", "-"], capture_output=True).returncode == 0
        check(ok, f"{n}: cleaned copy plays")
try:
    import openpyxl, pptx
    a = openpyxl.load_workbook(f"{FIX}/fx/sample.xlsx"); c = openpyxl.load_workbook(f"{OUT}/clean_sample.xlsx")
    check(all([[x.value for x in row] for row in a[s].iter_rows()] == [[x.value for x in row] for row in c[s].iter_rows()] for s in a.sheetnames), "sample.xlsx: every cell unchanged")
    check(c["Budget"]["B3"].comment.text == "Check this before sending", "sample.xlsx: comment kept, author's name taken off it")
    p = pptx.Presentation(f"{OUT}/clean_sample.pptx"); check(p.slides[0].shapes.title.text == "Pitch", "sample.pptx: slides unchanged")
except ImportError:
    print("skip: pip install openpyxl python-pptx to check the cleaned Office files open")
print("PASSED" if not fails else f"{fails} FAILED")
