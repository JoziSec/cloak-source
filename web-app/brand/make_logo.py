# make_logo.py — part of JoziSec Cloak. Copyright (C) 2026 the JoziSec Cloak contributors.
# SPDX-License-Identifier: GPL-3.0-or-later. See LICENSE in the repository root.
"""Superseded by make_icons.py, which adds the app name. Kept for reference. Made the app icons and the header emblem from logo-artwork.png: the JoziSec gold J on a circuit-board hexagon
with a fingerprint (1024x1024, made with an AI image generator and chosen by the project owner)."""
import base64, io, os, re
from PIL import Image, ImageDraw
HERE = os.path.dirname(os.path.abspath(__file__)); ICONS = os.path.join(HERE, "..", "app-icons")
src = Image.open(os.path.join(HERE, "logo-artwork.png")).convert("RGB")
HEX = [(512, 158), (818, 330), (818, 694), (512, 868), (205, 694), (205, 330)]   # the gold hexagon's corners, with its rim

def rounded(img, r=.22):
    n = img.size[0]; S = 4; m = Image.new("L", (n * S, n * S), 0)
    ImageDraw.Draw(m).rounded_rectangle((0, 0, n * S - 1, n * S - 1), radius=int(n * S * r), fill=255)
    out = img.convert("RGBA"); out.putalpha(m.resize((n, n), Image.LANCZOS)); return out

def hexagon():
    """The hexagon alone, background removed: for the header and the browser tab."""
    S = 4; m = Image.new("L", (1024 * S, 1024 * S), 0)
    ImageDraw.Draw(m).polygon([(x * S, y * S) for x, y in HEX], fill=255)
    g = src.copy(); g.putalpha(m.resize((1024, 1024), Image.LANCZOS)); g = g.crop((200, 150, 824, 874))
    side = max(g.size); sq = Image.new("RGBA", (side, side), (0, 0, 0, 0))
    sq.paste(g, ((side - g.size[0]) // 2, (side - g.size[1]) // 2)); return sq

if __name__ == "__main__":
    # The artwork's background reaches every edge and the hexagon sits inside Android's safe circle, so the whole
    # picture works as the normal, Apple and maskable icon.
    for name, img in (("jozisec-icon-512.png", rounded(src.resize((512, 512), Image.LANCZOS))),
                      ("jozisec-icon-192.png", rounded(src.resize((192, 192), Image.LANCZOS))),
                      ("jozisec-icon-apple-180.png", src.resize((180, 180), Image.LANCZOS)),
                      ("jozisec-icon-maskable-512.png", src.resize((512, 512), Image.LANCZOS)),
                      ("jozisec-favicon.png", hexagon().resize((64, 64), Image.LANCZOS))):
        img.save(os.path.join(ICONS, name)); print("made", name)
    buf = io.BytesIO(); hexagon().resize((192, 192), Image.LANCZOS).save(buf, "WEBP", quality=90)
    emblem = f'<img class="logo" alt="" src="data:image/webp;base64,{base64.b64encode(buf.getvalue()).decode()}">'
    for page in ("aidc_pwa.html", "aidc_page.html"):
        path = os.path.join(HERE, "..", page); html = open(path).read()
        html, n = re.subn(r'<svg class="logo".*?</svg>|<img class="logo"[^>]*>', lambda m: emblem, html, count=1, flags=re.S)
        assert n == 1, page; open(path, "w").write(html); print("header emblem in", page, len(buf.getvalue()), "bytes")
