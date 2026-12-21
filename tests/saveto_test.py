import os, sys; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__))); from _paths import *  # noqa
import hashlib, os, base64
from playwright.sync_api import sync_playwright
PAGE = SINGLE_URL; ok = True
STUB = """window.__written = {}; window.showSaveFilePicker = async ({suggestedName}) => ({ name: suggestedName,
  createWritable: async () => { const parts = []; return { write: async (b) => parts.push(b), close: async () => {
    const buf = new Uint8Array(await new Blob(parts).arrayBuffer()); let s=''; for (let i=0;i<buf.length;i+=32768) s+=String.fromCharCode.apply(null, buf.subarray(i,i+32768));
    window.__written[suggestedName] = btoa(s); } }; } });"""
def run(stub, label):
    global ok
    with sync_playwright() as pw:
        br = pw.chromium.launch(); ctx = br.new_context(viewport={"width": 390, "height": 844}, is_mobile=True, accept_downloads=True, bypass_csp=True)
        pg = ctx.new_page(); errs = []; pg.on("pageerror", lambda e: errs.append(str(e)))
        if stub == "picker": pg.add_init_script(STUB)
        if stub == "none": pg.add_init_script("delete window.showSaveFilePicker; window.showSaveFilePicker = undefined;")
        pg.goto(PAGE); pg.wait_for_function("document.querySelector('#pick').textContent==='CHOOSE FILES'", timeout=30000); pg.evaluate("document.body.classList.contains('in-tool') || go('clean','push')")
        names = ["sample.heic", "sample.docx", "sample.mov"]
        pg.set_input_files("#file", [f"{FIX}/fx/{n}" for n in names])
        pg.wait_for_function(f"document.querySelectorAll('.orow').length=={len(names)}", timeout=60000)
        pg.click("#cleanall", force=True); pg.wait_for_function(f"document.querySelectorAll('.res').length>={len(names)}", timeout=120000)
        buttons = pg.evaluate("[...document.querySelectorAll('.acts')][0].innerText.replace(/\\n/g,' | ')")
        print(f"[{label}] buttons on each file: {buttons}")
        for i, n in enumerate(names):
            base, ext = os.path.splitext(n); want = open(f"{FIX}/expected/{base}_clean{ext}", "rb").read()
            if stub == "picker":
                pg.query_selector_all("[data-a=saveto]")[i].click(force=True)
                pg.wait_for_function(f"Object.keys(window.__written).length=={i+1}", timeout=30000)
                got = base64.b64decode(pg.evaluate(f"window.__written['{base}_clean{ext}']") or "")
            else:
                with pg.expect_download() as d: pg.query_selector_all("[data-a=save]")[i].click(force=True)
                p = f"/tmp/st_{d.value.suggested_filename}"; d.value.save_as(p); got = open(p, "rb").read()
            same = hashlib.sha256(got).digest() == hashlib.sha256(want).digest(); ok &= same
            print(f"   {'PASS' if same else 'FAIL'} {n} -> {base}_clean{ext}")
        msg = pg.evaluate("[...document.querySelectorAll('.res')].map(e=>e.textContent).filter(t=>t.startsWith('Saved')).length")
        print(f"   'Saved as …' confirmations shown: {msg}  | errors: {errs or 'none'}"); ok &= not errs
        br.close()
run("picker", "Chrome/Edge: Save to… picker")
run("none", "browser without picker (e.g. Brave default)")
print("ALL PASSED" if ok else "SOME FAILED")
