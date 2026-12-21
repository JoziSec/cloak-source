# render_icons.py — part of JoziSec Cloak. Copyright (C) 2026 the JoziSec Cloak contributors.
# SPDX-License-Identifier: GPL-3.0-or-later. See LICENSE in the repository root.
"""Renders the app icons from the logo SVGs (run after make_logo_gold.py)."""
import os
from render_preview import render
HERE = os.path.dirname(os.path.abspath(__file__)); OUT = os.path.join(HERE, "..", "app-icons")
for svg, size, name in (("logo-full.svg", 512, "cloak-icon-512.png"), ("logo-full.svg", 192, "cloak-icon-192.png"), ("logo-square.svg", 180, "cloak-icon-apple-180.png"),
                        ("logo-maskable.svg", 512, "cloak-icon-maskable-512.png"), ("logo-small.svg", 64, "cloak-favicon.png")):
    render(svg, size, os.path.join(OUT, name)); print("made", name, size)
