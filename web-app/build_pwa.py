# build_pwa.py — part of JoziSec Cloak. Copyright (C) 2026 the JoziSec Cloak contributors.
# SPDX-License-Identifier: GPL-3.0-or-later. See LICENSE in the repository root.
import sys
from buildlib import assemble
page = assemble("aidc_pwa.html", sys.argv[1], sys.argv[2], embed_vendor=False)
open(sys.argv[3], "w").write(page)
print(len(page), "bytes")
