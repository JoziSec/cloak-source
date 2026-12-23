#!/usr/bin/env python3
"""App icons for JoziSec apps, from brand/logo-artwork.png: the name under the J, and a colour for each app."""
import sys,os,colorsys,numpy as np
from PIL import Image,ImageDraw
from playwright.sync_api import sync_playwright
ART=sys.argv[1];OUT=sys.argv[2]
a=Image.open(ART).convert("RGB");m=Image.new("L",(4096,4096),0);ImageDraw.Draw(m).polygon([(x*4,y*4) for x,y in((512,158),(819,335),(819,692),(512,866),(205,692),(205,335))],fill=255);a.putalpha(m.resize((1024,1024),Image.LANCZOS));h=a.crop((200,152,824,872));h.save("hex-cloak.png")
# Voiceover: the blue and teal turn violet, the gold and white stay as they are.
v=np.array(h.convert("RGB").convert("HSV")).astype(int);H,S=v[...,0],v[...,1];cool=np.clip((H-100)/14,0,1)*np.clip((200-H)/14,0,1);v[...,0]=(H+cool*(H*0+58)).astype(int)%256
w=Image.fromarray(v.astype(np.uint8),"HSV").convert("RGB");w.putalpha(h.getchannel("A"));w.save("hex-voiceover.png")
APP={"cloak":dict(name="CLOAK",bg="#0d3a63,#061225 60%,#030813",c="#5fe9ff",fs=148),"voiceover":dict(name="VOICEOVER",bg="#5a1a78,#210a3a 60%,#0d0418",c="#ff9bf0",fs=112)}
def page(k,kind):
    A=APP[k];sc={"any":1,"mask":.76,"small":1}[kind];txt=kind!="small"
    bars="".join(f'<i style="left:{x}px;height:{hh}px"></i>' for x,hh in((38,120),(82,230),(126,150),(1024-38-24,120),(1024-82-24,230),(1024-126-24,150))) if k=="voiceover" and txt else ""
    hx='left:206px;top:58px;width:612px' if txt else 'left:92px;top:28px;width:840px'
    return f'''<style>@font-face{{font-family:O;src:url(orbitron-latin-800-normal.woff2)}}*{{margin:0}}body{{width:1024px;height:1024px;background:transparent;overflow:hidden}}#b{{position:absolute;inset:0;background:radial-gradient(circle at 50% 38%,{A["bg"]});border-radius:{0 if kind=="mask" else 225}px;overflow:hidden}}#s{{position:absolute;inset:0;transform:scale({sc})}}
img{{position:absolute;{hx};filter:drop-shadow(0 0 34px {A["c"]}88)}}i{{position:absolute;width:24px;border-radius:12px;top:408px;transform:translateY(-50%);background:{A["c"]};box-shadow:0 0 22px {A["c"]}}}
p{{position:absolute;left:0;right:0;top:790px;text-align:center;font:800 {A["fs"]}px/1.25 O;letter-spacing:.02em;color:#fff;text-shadow:0 0 26px {A["c"]},0 4px 0 #0008}}</style><div id=b><div id=s>{bars}<img src="hex-{k}.png">{f"<p>{A['name']}</p>" if txt else ""}</div></div>'''
with sync_playwright() as p:
    b=p.chromium.launch();g=b.new_page(viewport={"width":1024,"height":1024})
    for k in APP:
        os.makedirs(f"{OUT}/{k}",exist_ok=True)
        for kind in("any","mask","small"):
            open("t.html","w").write(page(k,kind));g.goto("file://"+os.path.abspath("t.html"));g.evaluate("document.fonts.ready.then(()=>Promise.all([...document.images].map(i=>i.decode())))");g.screenshot(path="t.png",omit_background=True);i=Image.open("t.png").convert("RGBA")
            for n,z in {"any":(("icon-512",512),("icon-192",192)),"mask":(("icon-maskable-512",512),),"small":(("favicon",64),)}[kind]:
                o=i.resize((z,z),Image.LANCZOS);(o.convert("RGB") if kind=="mask" else o).save(f"{OUT}/{k}/{n}.png")
            if kind=="any":
                o=Image.new("RGBA",i.size,(4,8,20,255));open("t.html","w").write(page(k,"any").replace("border-radius:225px","border-radius:0"));g.reload();g.evaluate("document.fonts.ready");g.wait_for_timeout(150);g.screenshot(path="t.png");Image.open("t.png").convert("RGB").resize((180,180),Image.LANCZOS).save(f"{OUT}/{k}/icon-apple-180.png")
    # the same mark without a background, for the top of each app
    for k,fs in(("cloak",176),("voiceover",124)):
        A=APP[k];open("t.html","w").write(f'''<style>@font-face{{font-family:O;src:url(orbitron-latin-800-normal.woff2)}}*{{margin:0}}body{{width:1024px;height:1024px;background:transparent;overflow:hidden}}img{{position:absolute;left:170px;top:8px;width:684px}}p{{position:absolute;left:0;right:0;top:808px;text-align:center;font:800 {fs}px/1.3 O;color:#fff;text-shadow:0 0 22px {A["c"]},0 5px 0 #000a}}</style><img src="hex-{k}.png"><p>{A["name"]}</p>''')
        g.goto("file://"+os.path.abspath("t.html"));g.evaluate("document.fonts.ready.then(()=>Promise.all([...document.images].map(i=>i.decode())))");g.screenshot(path="t.png",omit_background=True);Image.open("t.png").convert("RGBA").resize((288,288),Image.LANCZOS).save(f"{OUT}/{k}/logo.webp",quality=92)
    b.close()
