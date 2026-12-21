import os, sys; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__))); from _paths import *  # noqa
# Every screen at many sizes: no sideways scrolling, nothing sticking out, tap targets big enough on touch screens, no errors.
import subprocess, time, sys
from playwright.sync_api import sync_playwright
PORT = 8823
srv = subprocess.Popen(["python3", "-m", "http.server", str(PORT), "--bind", "127.0.0.1", "-d", APP], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL); time.sleep(1)
VIEWS = ["home", "clean", "redact", "pdf", "lock", "convert", "qr", "pass"]
SIZES = [(320, 640, True), (360, 740, True), (390, 844, True), (430, 932, True), (844, 390, True), (768, 1024, True), (1280, 800, False), (1440, 900, False), (1920, 1080, False), (2560, 1440, False)]
issues = []
AUDIT = """(touch) => {
  const out = [], W = document.documentElement.clientWidth;
  if (document.documentElement.scrollWidth > W + 1) out.push('page scrolls sideways: ' + document.documentElement.scrollWidth + ' > ' + W);
  for (const el of document.querySelectorAll('body *')) {
    if (el.offsetParent === null || el.closest('dialog:not([open])') || el.closest('#rain')) continue;
    const r = el.getBoundingClientRect(); if (!r.width) continue;
    const z = parseFloat(getComputedStyle(document.body).zoom) || 1;
    if ((r.right) * 1 > W * 1 + 2 && !el.closest('.tabrow')) out.push('sticks out: ' + el.tagName + '#' + el.id + '.' + el.className + ' right=' + Math.round(r.right) + ' W=' + W);
    if (touch && el.matches('button, a.tile, a.btn, input[type=checkbox], select, summary') && !el.closest('.sr') && getComputedStyle(el).visibility !== 'hidden') {
      const h = r.height * z, w = r.width * z;
      if (h < 30 || w < 30) out.push('small tap target: ' + el.tagName + '#' + el.id + ' "' + (el.textContent || el.ariaLabel || '').trim().slice(0, 20) + '" ' + Math.round(w) + 'x' + Math.round(h));
    }
  }
  return [...new Set(out)].slice(0, 12);
}"""
try:
  with sync_playwright() as pw:
    br = pw.chromium.launch()
    for w, h, touch in SIZES:
        ctx = br.new_context(viewport={"width": w, "height": h}, is_mobile=touch, has_touch=touch, device_scale_factor=2 if touch else 1)
        pg = ctx.new_page(); errs = []
        pg.on("pageerror", lambda e: errs.append(str(e))); pg.on("console", lambda m: m.type == "error" and errs.append(m.text))
        pg.goto(f"http://127.0.0.1:{PORT}/"); pg.locator("#pick").filter(has_text="CHOOSE FILES").wait_for(state="attached", timeout=60000)
        for v in VIEWS:
            pg.evaluate(f"go('{v}')"); pg.wait_for_timeout(300)
            for x in pg.evaluate(AUDIT, touch): issues.append(f"{w}x{h} {v}: {x}")
        for e in errs: issues.append(f"{w}x{h}: error {e}")
        ctx.close()
    br.close()
finally: srv.terminate()
print("\n".join(issues) if issues else "no layout issues")
print(f"{len(issues)} issue lines")
