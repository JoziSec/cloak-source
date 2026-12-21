# make_logo_gold.py — part of JoziSec Cloak. Copyright (C) 2026 the JoziSec Cloak contributors.
# SPDX-License-Identifier: GPL-3.0-or-later. See LICENSE in the repository root.
"""The JoziSec mark: a faceted gold hexagon with a J cut out of it.
Writes the icon SVGs (render_icons.py turns them into PNGs) and puts the emblem into the header of both page templates."""
import os, re
HERE = os.path.dirname(os.path.abspath(__file__))
BG = "#05070e"
HEX = [(50, 8), (86, 29), (86, 71), (50, 92), (14, 71), (14, 29)]
GOLD = ["#ffe7a3", "#f6bd4f", "#d98a1f", "#b06a14", "#e39a33", "#ffd27a"]   # one shade per facet, lit from the top right
J = "M57 30 L57 57 C57 66 52 70 46 70 C40 70 36 66 36 60"

def mark(p, glow=True, cut=BG, edge=True):
    """The hexagon and its J, on a 100x100 grid. p prefixes the ids so several copies can share a page."""
    out = ""
    if glow:
        out += (f'<defs><filter id="{p}glow" x="-30%" y="-30%" width="160%" height="160%"><feGaussianBlur stdDeviation="2.2" result="b"/>'
                f'<feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge></filter></defs><g filter="url(#{p}glow)">')
    for i in range(6):
        a, b = HEX[i], HEX[(i + 1) % 6]
        out += f'<path d="M50 50 L{a[0]} {a[1]} L{b[0]} {b[1]} Z" fill="{GOLD[i]}" stroke="{GOLD[i]}" stroke-width=".4"/>'
    if glow:
        out += "</g>"
    if edge:
        out += '<path d="M50 8 L86 29 L86 71 L50 92 L14 71 L14 29 Z" fill="none" stroke="#fff3cf" stroke-width="1.2" stroke-linejoin="round" opacity=".7"/>'
    return out + f'<path d="{J}" fill="none" stroke="{cut}" stroke-width="10" stroke-linecap="round"/>'

def tile(p, rx):
    """The dark-blue starry background of the app icon."""
    stars = "".join(f'<circle cx="{x}" cy="{y}" r="{r}" fill="#fff" opacity="{o}"/>' for x, y, r, o in
                    ((14, 16, .6, .5), (82, 12, .5, .4), (90, 84, .6, .35), (10, 80, .45, .4), (30, 90, .4, .3)))
    return (f'<defs><radialGradient id="{p}bg" cx=".5" cy=".38" r=".75"><stop offset="0" stop-color="#1b2450"/><stop offset="1" stop-color="{BG}"/></radialGradient></defs>'
            f'<rect width="100" height="100" rx="{rx}" fill="url(#{p}bg)"/>{stars}')

def svg(body, scale=.84):
    return (f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100">{body[0]}'
            f'<g transform="translate(50 50) scale({scale}) translate(-50 -50)">{body[1]}</g></svg>\n')

FILES = {
    "logo-full.svg": svg((tile("f", 22), mark("f"))),          # app icon (Android, desktop)
    "logo-square.svg": svg((tile("s", 0), mark("s"))),         # Apple touch icon: iOS rounds the corners itself
    "logo-maskable.svg": svg((tile("m", 0), mark("m")), .66),  # Android adaptive icon: the mark stays inside the safe circle
    "logo-small.svg": svg(("", mark("t", glow=False, edge=False)), 1.0),   # favicon: no glow or fine edge, so it stays crisp at 16 px
}
if __name__ == "__main__":
    for name, text in FILES.items():
        open(os.path.join(HERE, name), "w").write(text); print("wrote", name)
    emblem = f'<svg class="logo" viewBox="0 0 100 100" aria-hidden="true">{mark("jz-")}</svg>'
    for page in ("aidc_pwa.html", "aidc_page.html"):
        path = os.path.join(HERE, "..", page); html = open(path).read()
        html, n = re.subn(r'<svg class="logo".*?</svg>', lambda m: emblem, html, count=1, flags=re.S)
        assert n == 1, page
        open(path, "w").write(html); print("header emblem in", page)
