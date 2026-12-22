# buildlib.py — part of JoziSec Cloak. Copyright (C) 2026 the JoziSec Cloak contributors.
# SPDX-License-Identifier: GPL-3.0-or-later. See LICENSE in the repository root.
"""Shared build steps for both editions of the app."""
import base64, gzip, os, re

HERE = os.path.dirname(os.path.abspath(__file__))
P = lambda *a: os.path.join(HERE, *a)
FONTS = [("Orbitron", 800, "orbitron-latin-800-normal.woff2"), ("Exo 2", 400, "exo-2-latin-400-normal.woff2"),
         ("Exo 2", 600, "exo-2-latin-600-normal.woff2"), ("Share Tech Mono", 400, "share-tech-mono-latin-400-normal.woff2")]
# Tool components (loaded only when a tool needs them). Key -> file in vendor/
VENDOR = {"pdflib": "pdf-lib.min.js", "pdfjs": "pdf.min.js", "pdfworker": "pdf.worker.min.js", "heif": "libheif-bundle.js",
          "jsqr": "jsQR.js", "qpdf": "qpdf.js", "zxcvbn": "zxcvbn.js", "words": "eff-words.js"}

def inline_js(text):
    return text.replace("</script", "<\\/script")

def assemble(template, wasm_path, wasm_exec_path, embed_vendor):
    css = "/* Fonts: Orbitron (wordmark), Exo 2, Share Tech Mono. SIL Open Font License 1.1 (embedded, no download). */\n"
    for fam, w, f in FONTS:
        b = base64.b64encode(open(P("fonts", f), "rb").read()).decode()
        css += f"@font-face{{font-family:'{fam}';font-weight:{w};font-style:normal;font-display:swap;src:url(data:font/woff2;base64,{b}) format('woff2')}}\n"
    version = re.search(r'const VERSION = "np-([0-9.]+)"', open(P("sw.js")).read()).group(1)
    if embed_vendor:  # single-file edition: tool components built in, gzip + base64
        parts = ",".join(f'{k}:"{base64.b64encode(gzip.compress(open(P("vendor", f), "rb").read(), 9, mtime=0)).decode()}"' for k, f in VENDOR.items())
        vembed = f"<script>window.VEMBED={{{parts}}};</script>"
    else:
        vembed = ""
    page = open(P(template)).read()
    reps = [("__FONTS__", css), ("__VEMBED__", vembed), ("__TOOLS_CSS__", open(P("tools.css")).read()), ("__THEME_CSS__", open(P("theme.css")).read()),
            ("__TOOLS_HTML__", open(P("tools.html")).read()), ("__MEMFS__", inline_js(open(P("memfs.js")).read())),
            ("__QRLIB__", inline_js(open(P("vendor", "qrcode.js")).read())), ("__WASMEXEC__", inline_js(open(wasm_exec_path).read())),
            ("__TOOLS_JS__", inline_js(open(P("argon2.js")).read() + "\n" + open(P("tools.js")).read())), ("__APPVERSION__", version),
            ("__WASM__", base64.b64encode(gzip.compress(open(wasm_path, "rb").read(), 9, mtime=0)).decode())]
    for k, v in reps:
        assert page.count(k) >= 1, k
        page = page.replace(k, v)
    return page
