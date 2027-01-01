#!/bin/sh
# run_all.sh — runs the browser tests on both builds. Part of the test suite; GPL-3.0-or-later.
# Build first:  cd web-app && sh ./build.sh
# Needs: python3, pip install playwright pillow numpy openpyxl python-pptx argon2-cffi cryptography pikepdf pdfplumber, python3 -m playwright install chromium, and ffmpeg for the camera test.
cd "$(dirname "$0")" || exit 1
SINGLE="$(cd ../web-app && pwd)/$(cd ../web-app && ls *.html | grep -v -e '^aidc_' -e '^tools.html$' | head -1)"
fail=0
run() { printf '%-28s %s ... ' "$1" "${2:+(single file)}"
        if python3 "$1.py" ${2:+"$2"} > "out/$1${2:+_single}.log" 2>&1 && ! grep -q "FAIL" "out/$1${2:+_single}.log"; then echo ok; else echo FAILED; fail=1; fi; }
mkdir -p out
for t in home_test tk_func sig_thick_test scanner_test convert_exact_test redact_free_test redact_pdf_test video_plan_test new_types_test lock2_test; do run $t; run $t "$SINGLE"; done
for t in redact_many_test news_test scancam_test seo_test pulse_test donate_test footer_tabs_test redact_mobile_test saveto_test pwa_test pwa_pc_test sign_follow_test sign_mobile_test; do run $t; done
echo; [ $fail = 0 ] && echo "ALL PASSED" || echo "SOME FAILED: see tests/out/*.log"
exit $fail
