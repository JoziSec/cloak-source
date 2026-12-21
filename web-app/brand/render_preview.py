import sys, os
from playwright.sync_api import sync_playwright
HERE = os.path.dirname(os.path.abspath(__file__))
def render(svg_file, size, out, radius=0):
    svg = open(os.path.join(HERE, svg_file)).read()
    html = f'<html><body style="margin:0;background:transparent"><div style="width:{size}px;height:{size}px;border-radius:{radius}px;overflow:hidden">{svg.replace("<svg ", f"<svg width={size} height={size} ", 1)}</div></body></html>'
    with sync_playwright() as pw:
        br = pw.chromium.launch(); pg = br.new_page(viewport={"width": size, "height": size}, device_scale_factor=1)
        pg.set_content(html); pg.wait_for_timeout(100); pg.screenshot(path=out, omit_background=True); br.close()
if __name__ == "__main__":
    render(sys.argv[1], int(sys.argv[2]), sys.argv[3], int(sys.argv[4]) if len(sys.argv) > 4 else 0)
