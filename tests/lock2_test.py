import os, sys; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__))); from _paths import *  # noqa
# Lock format 2 (Argon2id + AES-256-GCM in 1 MB pieces):
#  - the app locks and unlocks files, small and large (300 MB), byte-identical
#  - an independent Python decoder written from the format notes (reference argon2-cffi + cryptography) opens the file
#  - wrong password, a changed byte, a cut-off end and swapped pieces are all refused
#  - the self-opening file opens on its own, in a browser with no app
# Needs: pip install argon2-cffi cryptography
import subprocess, time, hashlib, struct, json, re
from playwright.sync_api import sync_playwright
import argon2.low_level as A
from cryptography.hazmat.primitives.ciphers.aead import AESGCM
SRC = sys.argv[1] if len(sys.argv) > 1 else APP
ok = True
def check(c, m):
    global ok; ok &= bool(c); print(("PASS " if c else "FAIL ") + m)

def py_unlock(b, pw):
    assert b[:8] == b"CLOAKLK2"
    m, t, p = struct.unpack(">III", b[8:20]); salt, prefix = b[20:36], b[36:44]; piece = struct.unpack(">I", b[44:48])[0]; head = b[:48]
    key = A.hash_secret_raw(pw.encode(), salt, time_cost=t, memory_cost=m, parallelism=p, hash_len=32, type=A.Type.ID, version=19)
    rec = piece + 16; body = b[48:]; n = -(-len(body) // rec); g = AESGCM(key); out = bytearray()
    for i in range(n):
        out += g.decrypt(prefix + struct.pack(">I", i), body[i * rec:(i + 1) * rec], head + struct.pack(">I", i) + bytes([1 if i == n - 1 else 0]))
    hl = struct.unpack(">I", out[:4])[0]; return json.loads(out[4:4 + hl]), bytes(out[4 + hl:]), (m, t, p, piece)

srv = None
if SRC.endswith(".html"): URL = "file://" + SRC.replace(" ", "%20")
else:
    srv = subprocess.Popen(["python3", "-m", "http.server", "8818", "--bind", "127.0.0.1", "-d", SRC], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL); time.sleep(1); URL = "http://127.0.0.1:8818/index.html"
tag = "single" if SRC.endswith(".html") else "pwa"
big = os.path.join(OUT, "lock_big.bin")
if not os.path.exists(big) or os.path.getsize(big) != 300_000_123:
    with open(big, "wb") as f:
        for i in range(300): f.write(hashlib.sha256(str(i).encode()).digest() * 31250)
        f.write(os.urandom(123))
try:
  with sync_playwright() as pw:
    br = pw.chromium.launch(); ctx = br.new_context(accept_downloads=True)
    ctx.add_init_script("window.showSaveFilePicker && (window.showSaveFilePicker = () => Promise.reject(new Error('no picker in test')))")
    pg = ctx.new_page(); errs = []; pg.on("pageerror", lambda e: errs.append(str(e)))
    pg.goto(URL); pg.wait_for_timeout(1500); pg.click("#tile-lock"); pg.wait_for_timeout(300)
    check(pg.inner_text("#t-lock h2") == "LOCK FILES" and pg.inner_text("#tool-title") == "LOCK FILES", "tool is called Lock Files")
    def lock(path, pw_, fmt):
        pg.click("#t-lock [data-lk=lock]"); pg.set_input_files("#lk-file", path); pg.fill("#lk-pw", pw_); pg.fill("#lk-pw2", pw_)
        pg.click(f"#lk-lock .seg [data-fmt={fmt}]"); t0 = time.time(); pg.click("#lk-go")
        btn = pg.locator("#lk-out button", has_text="SAVE TO…"); btn.wait_for(timeout=600000); secs = time.time() - t0
        with pg.expect_download(timeout=600000) as d: btn.click()
        p = os.path.join(OUT, f"l2_{tag}_" + d.value.suggested_filename); d.value.save_as(p); return p, secs
    def unlock(path, pw_):
        pg.click("#t-lock [data-lk=unlock]"); pg.set_input_files("#ul-file", path); pg.fill("#ul-pw", pw_); t0 = time.time(); pg.click("#ul-go")
        pg.wait_for_function("() => /UNLOCKED|Wrong|damaged|isn't/.test(document.querySelector('#ul-out').textContent)", timeout=600000)
        txt = pg.inner_text("#ul-out"); secs = time.time() - t0
        if "UNLOCKED" not in txt: return None, txt, secs
        with pg.expect_download(timeout=600000) as d: pg.locator("#ul-out button", has_text="SAVE TO…").click()
        p = os.path.join(OUT, f"l2_{tag}_back_" + d.value.suggested_filename); d.value.save_as(p); return p, txt, secs
    sample = FIX + "/fx/sample.pdf"; orig = open(sample, "rb").read(); pwd = "tänk correct horse battery"
    p, secs = lock(sample, pwd, "locked"); b = open(p, "rb").read()
    check(b[:8] == b"CLOAKLK2" and b"%PDF" not in b, f"new .locked file is format 2 and encrypted ({secs:.1f} s)")
    meta, data, params = py_unlock(b, pwd)
    check(data == orig and meta["n"] == "sample.pdf" and params == (65536, 3, 1, 1 << 20), f"independent Python decoder (reference Argon2id) opens it: {params}")
    back, txt, _ = unlock(p, "wrong password here"); check(back is None and "Wrong" in txt, f"wrong password refused: '{txt}'")
    back, txt, _ = unlock(p, pwd); check(back and open(back, "rb").read() == orig, "app unlocks it, identical")
    # a 3-piece file for tampering checks
    three = os.path.join(OUT, "three.bin"); open(three, "wb").write(os.urandom(2_500_000))
    p3, _ = lock(three, pwd, "locked"); b3 = open(p3, "rb").read(); rec = (1 << 20) + 16
    bad = bytearray(b3); bad[48 + rec + 500] ^= 1; open(OUT + "/t_flip.locked", "wb").write(bad)
    open(OUT + "/t_cut.locked", "wb").write(b3[:48 + 2 * rec])                                    # last piece removed
    sw = b3[:48] + b3[48 + rec:48 + 2 * rec] + b3[48:48 + rec] + b3[48 + 2 * rec:]; open(OUT + "/t_swap.locked", "wb").write(sw)
    for name, what in (("t_flip", "a changed byte"), ("t_cut", "a cut-off end"), ("t_swap", "two swapped pieces")):
        back, txt, _ = unlock(OUT + f"/{name}.locked", pwd); check(back is None and "damaged" in txt, f"{what} is refused: '{txt}'")
    back, _, _ = unlock(p3, pwd); check(back and open(back, "rb").read() == open(three, "rb").read(), "untouched 3-piece file opens, identical")
    # big file, streamed
    pb, ls = lock(big, pwd, "locked"); back, _, us = unlock(pb, pwd)
    same = back and hashlib.sha256(open(back, "rb").read()).digest() == hashlib.sha256(open(big, "rb").read()).digest()
    check(same, f"300 MB file: locked in {ls:.1f} s, unlocked in {us:.1f} s, identical")
    # self-opening file, opened on its own like the other person would
    ph, _ = lock(sample, pwd, "html"); h = open(ph).read()
    check("Argon2id" in h and "wasm-unsafe-eval" in h and "%PDF" not in h, "self-opening file made (Argon2id inside, no plain data)")
    p2 = ctx.new_page(); p2.goto("file://" + ph); p2.fill("#pw", "nope nope"); p2.click("#go")
    p2.wait_for_function("() => /Wrong/.test(document.querySelector('#m').textContent)", timeout=60000); check(True, "self-opening file: wrong password refused")
    p2.fill("#pw", pwd)
    with p2.expect_download(timeout=60000) as d: p2.click("#go")
    d.value.save_as(OUT + "/so_back.pdf"); check(open(OUT + "/so_back.pdf", "rb").read() == orig and d.value.suggested_filename == "sample.pdf", "self-opening file: unlocks on its own, identical")
    back, _, _ = unlock(ph, pwd); check(back and open(back, "rb").read() == orig, "app also opens the new self-opening file")
    check(not errs, f"no page errors {errs[:2]}")
    br.close()
finally:
    if srv: srv.terminate()
print("ALL PASSED" if ok else "SOME FAILED")
