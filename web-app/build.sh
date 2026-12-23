#!/bin/sh
# build.sh — part of JoziSec Cloak. Copyright (C) 2026 the JoziSec Cloak contributors.
# SPDX-License-Identifier: GPL-3.0-or-later. See LICENSE in the repository root.
# Builds "JoziSec Cloak.html" (one self-contained, offline file). Needs Go 1.24 and Python 3.
set -e
cd "$(dirname "$0")"
GOOS=js GOARCH=wasm go build -buildvcs=false -trimpath -ldflags "-s -w" -o engine.wasm .
python3 build.py engine.wasm "$(go env GOROOT)/lib/wasm/wasm_exec.js" "JoziSec Cloak.html"
rm engine.wasm
# Phone app (installable, offline): builds the app/ folder to upload to any static host.
mkdir -p app
GOOS=js GOARCH=wasm go build -buildvcs=false -trimpath -ldflags "-s -w" -o engine.wasm .
python3 build_pwa.py engine.wasm "$(go env GOROOT)/lib/wasm/wasm_exec.js" app/index.html
rm -f app/*.png && cp sw.js manifest.webmanifest app-icons/*.png app/ && cp seo/robots.txt seo/sitemap.xml app/ && cp ../LICENSE app/
mkdir -p app/vendor && cp vendor/pdf-lib.min.js vendor/pdf.min.js vendor/pdf.worker.min.js vendor/libheif-bundle.js vendor/jsQR.js vendor/qpdf.js vendor/zxcvbn.js vendor/eff-words.js vendor/README.md app/vendor/
rm -rf app/vendor/licenses && cp -r vendor/licenses app/vendor/licenses
rm engine.wasm
