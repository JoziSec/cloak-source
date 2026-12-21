import os, sys; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__))); from _paths import *  # noqa
import subprocess, time, cv2
from playwright.sync_api import sync_playwright
EXPECT = {"Bitcoin": "bc1qygkv9fgf2g9s09nqykhxy8vej7akxgv74z4fa8", "Ethereum": "0xed11514d7ad8f51398bde5f435a8b89b01aaf1f9", "Solana": "5RBtxPPoEU1ocseyDfqSNaoAUZjx5L5JdV4eNw7Hb81C"}
srv = subprocess.Popen(["python3", "-m", "http.server", "8768", "--bind", "127.0.0.1", "-d", APP], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
time.sleep(1); URL = "http://127.0.0.1:8768/"; ok = True
try:
    with sync_playwright() as pw:
        br = pw.chromium.launch()
        for label, vp, mobile in (("pc", (1280, 900), False), ("phone", (390, 844), True)):
            ctx = br.new_context(viewport={"width": vp[0], "height": vp[1]}, is_mobile=mobile, device_scale_factor=2)
            ctx.grant_permissions(["clipboard-read", "clipboard-write"], origin=URL.rstrip("/"))
            pg = ctx.new_page(); errs = []; pg.on("pageerror", lambda e: errs.append(str(e)))
            pg.goto(URL); pg.locator("#pick").filter(has_text="CHOOSE FILES").wait_for(state="attached", timeout=30000)
            pg.wait_for_timeout(1200); pg.screenshot(path=f"{OUT}/donate_{label}_header.png")
            ok &= pg.locator("#donate").count() == 0; print("header donate removed:", pg.locator("#donate").count() == 0); pg.locator("#donate2").scroll_into_view_if_needed(); pg.click("#donate2"); pg.locator("#coins .coin").first.wait_for()
            pg.wait_for_timeout(400); pg.screenshot(path=f"{OUT}/donate_{label}.png")
            for i, coin in enumerate(pg.locator("#coins .coin").all()):
                name = coin.locator("h3").inner_text().split(" ·")[0]
                shown = coin.locator("code").inner_text().strip()
                qr = coin.locator(".qr"); qr.screenshot(path=f"/tmp/qr_{label}_{i}.png")
                img = cv2.imread(f"/tmp/qr_{label}_{i}.png"); img = cv2.copyMakeBorder(img, 40, 40, 40, 40, cv2.BORDER_CONSTANT, value=(255, 255, 255))
                decoded, _, _ = cv2.QRCodeDetector().detectAndDecode(img)
                coin.locator("[data-copy]").click(); pg.wait_for_timeout(150)
                clip = pg.evaluate("navigator.clipboard.readText()")
                good = shown == decoded == clip == EXPECT[name]; ok &= good
                print(f"[{label}] {'PASS' if good else 'FAIL'} {name:8} shown={shown == EXPECT[name]} QR-scans-to-address={decoded == EXPECT[name]} copied={clip == EXPECT[name]}")
            pg.keyboard.press("Escape"); pg.wait_for_timeout(200)
            closed = not pg.evaluate("document.querySelector('#dlg').open"); ok &= closed
            print(f"[{label}] closes with Esc: {closed} | footer button opens it too: ", end="")
            pg.click("#donate2"); opened = pg.evaluate("document.querySelector('#dlg').open"); ok &= opened; print(opened)
            print(f"[{label}] errors: {errs or 'none'}"); ok &= not errs
            ctx.close()
        br.close()
finally:
    srv.terminate()
print("ALL PASSED" if ok else "SOME FAILED")
