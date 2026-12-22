# make_fixtures.py — sample Excel, PowerPoint, M4A and WAV files full of made-up personal data, laid out the way
# Microsoft Office and phones/recorders write them. Part of the JoziSec Cloak test suite; GPL-3.0-or-later.
import io, os, struct, subprocess, sys, zipfile
from datetime import datetime
OUT = sys.argv[1] if len(sys.argv) > 1 else "."
NAME, MAIL = "Alex Example", "alex.example@example.com"

def rezip(src, dst, edits, extra):
    """Copy a zip, replacing parts (edits: name -> function(bytes) -> bytes) and adding parts (extra: name -> bytes)."""
    zin = zipfile.ZipFile(src); zout = zipfile.ZipFile(dst, "w", zipfile.ZIP_DEFLATED)
    for it in zin.infolist():
        d = zin.read(it.filename)
        if it.filename in edits: d = edits[it.filename](d)
        zout.writestr(it, d)
    for n, d in extra.items(): zout.writestr(n, d)
    zout.close()

def devmode(printer):  # the start of a Windows DEVMODE: the printer's name in UTF-16, 32 characters
    return printer.encode("utf-16-le").ljust(64, b"\0") + struct.pack("<HHHH", 0x0401, 0x0401, 220, 0) + b"\0" * 140

def photo_with_gps():
    from PIL import Image
    im = Image.new("RGB", (64, 48), (90, 140, 200)); exif = Image.Exif()
    exif[0x010F] = "Apple"; exif[0x0110] = "iPhone 15 Pro"
    exif.get_ifd(0x8825).update({1: "N", 2: (53.0, 3.0, 30.0), 3: "W", 4: (9.0, 30.0, 52.0)})
    b = io.BytesIO(); im.save(b, "JPEG", exif=exif); return b.getvalue()

CORE = f'''<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/" xmlns:dcmitype="http://purl.org/dc/dcmitype/" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"><dc:title>Q4 budget</dc:title><dc:creator>{NAME}</dc:creator><cp:lastModifiedBy>Sam Reviewer</cp:lastModifiedBy><cp:lastPrinted>2026-11-30T09:12:00Z</cp:lastPrinted><dcterms:created xsi:type="dcterms:W3CDTF">2026-11-01T08:00:00Z</dcterms:created><dcterms:modified xsi:type="dcterms:W3CDTF">2026-12-01T17:45:00Z</dcterms:modified><cp:keywords>confidential</cp:keywords></cp:coreProperties>'''
def app(appname):
    return f'''<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Properties xmlns="http://schemas.openxmlformats.org/officeDocument/2006/extended-properties" xmlns:vt="http://schemas.openxmlformats.org/officeDocument/2006/docPropsVTypes"><Application>{appname}</Application><Company>Example Ltd</Company><Manager>Jordan Boss</Manager><TotalTime>347</TotalTime><AppVersion>16.0300</AppVersion></Properties>'''
CUSTOM = '''<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Properties xmlns="http://schemas.openxmlformats.org/officeDocument/2006/custom-properties" xmlns:vt="http://schemas.openxmlformats.org/officeDocument/2006/docPropsVTypes"><property fmtid="{D5CDD505-2E9C-101B-9397-08002B2CF9AE}" pid="2" name="Client"><vt:lpwstr>Example Bank</vt:lpwstr></property></Properties>'''
def add_ct(ct, parts):
    s = ct.decode()
    for name, typ in parts:
        if f'PartName="/{name}"' not in s:
            s = s.replace("</Types>", f'<Override PartName="/{name}" ContentType="{typ}"/></Types>')
    if 'Extension="bin"' not in s:
        s = s.replace("</Types>", '<Default Extension="bin" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.printerSettings"/></Types>')
    return s.encode()
def add_rel(rels, rid, typ, target):
    return rels.decode().replace("</Relationships>", f'<Relationship Id="{rid}" Type="{typ}" Target="{target}"/></Relationships>').encode()
R = "http://schemas.openxmlformats.org/officeDocument/2006/relationships"

# ---- Excel ----
from openpyxl import Workbook
from openpyxl.comments import Comment
from openpyxl.drawing.image import Image as XLImage
wb = Workbook(); ws = wb.active; ws.title = "Budget"
ws.append(["Item", "Cost"]); ws.append(["Rent", 1200]); ws.append(["Salary - Alex", 4100])
ws["B3"].comment = Comment(f"{NAME}:\nCheck this before sending", NAME)
hid = wb.create_sheet("Old notes"); hid["A1"] = "home address: 1 Example Street"; hid.sheet_state = "hidden"
open("gps.jpg", "wb").write(photo_with_gps()); ws.add_image(XLImage("gps.jpg"), "D2")
wb.save("tmp.xlsx")
person = f'''<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<personList xmlns="http://schemas.microsoft.com/office/spreadsheetml/2018/threadedcomments" xmlns:x="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><person displayName="{NAME}" id="{{5D4A2B6E-1111-4C3B-9A20-0000000000AA}}" userId="{MAIL}" providerId="AD"/></personList>'''
def wbx(d):  # Excel stores the folder the workbook was saved in
    s = d.decode()
    s = s.replace("<workbookPr", '<mc:AlternateContent xmlns:mc="http://schemas.openxmlformats.org/markup-compatibility/2006"><mc:Choice Requires="x15"><x15ac:absPath xmlns:x15ac="http://schemas.microsoft.com/office/spreadsheetml/2010/11/ac" url="C:\\Users\\alex.example\\OneDrive - Example Ltd\\Finance\\"/></mc:Choice></mc:AlternateContent><workbookPr', 1)
    return s.encode()
z = zipfile.ZipFile("tmp.xlsx"); ct = z.read("[Content_Types].xml"); wbrels = z.read("xl/_rels/workbook.xml.rels"); shrels = z.read("xl/worksheets/_rels/sheet1.xml.rels") if "xl/worksheets/_rels/sheet1.xml.rels" in z.namelist() else None
sheet1 = z.read("xl/worksheets/sheet1.xml").decode(); z.close()
sheet1 = sheet1.replace("</worksheet>", '<pageSetup paperSize="9" orientation="portrait" r:id="rIdPS" xmlns:r="' + R + '"/></worksheet>') if "<pageSetup" not in sheet1 else sheet1
shrels = add_rel(shrels, "rIdPS", R + "/printerSettings", "../printerSettings/printerSettings1.bin")
rezip("tmp.xlsx", os.path.join(OUT, "sample.xlsx"), {
    "docProps/core.xml": lambda d: CORE.encode(), "docProps/app.xml": lambda d: app("Microsoft Excel").encode(),
    "xl/workbook.xml": wbx, "xl/worksheets/sheet1.xml": lambda d: sheet1.encode(), "xl/worksheets/_rels/sheet1.xml.rels": lambda d: shrels,
    "xl/_rels/workbook.xml.rels": lambda d: add_rel(wbrels, "rIdP1", "http://schemas.microsoft.com/office/2017/10/relationships/person", "persons/person.xml"),
    "[Content_Types].xml": lambda d: add_ct(d, [("docProps/custom.xml", "application/vnd.openxmlformats-officedocument.custom-properties+xml"), ("xl/persons/person.xml", "application/vnd.ms-excel.person+xml")]),
    "_rels/.rels": lambda d: add_rel(d, "rIdC", R + "/custom-properties", "docProps/custom.xml"),
}, {"docProps/custom.xml": CUSTOM, "xl/persons/person.xml": person, "xl/printerSettings/printerSettings1.bin": devmode("\\\\EXAMPLE-SRV\\HR-Printer-2F")})

# ---- PowerPoint ----
from pptx import Presentation
from pptx.util import Inches
pr = Presentation(); s = pr.slides.add_slide(pr.slide_layouts[1]); s.shapes.title.text = "Pitch"; s.placeholders[1].text = "Our plan"
s.notes_slide.notes_text_frame.text = "Don't mention the layoffs. Call Alex on 087 000 0000 after."
s.shapes.add_picture("gps.jpg", Inches(6), Inches(4))
pr.save("tmp.pptx")
authors_legacy = f'''<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<p:cmAuthorLst xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main"><p:cmAuthor id="1" name="{NAME}" initials="AE" lastIdx="1" clrIdx="0"/></p:cmAuthorLst>'''
comment1 = '''<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<p:cmLst xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main"><p:cm authorId="1" dt="2026-12-01T10:00:00.000" idx="1"><p:pos x="10" y="10"/><p:text>Fix the numbers on this slide</p:text></p:cm></p:cmLst>'''
authors_modern = f'''<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<p188:authorLst xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="{R}" xmlns:p188="http://schemas.microsoft.com/office/powerpoint/2018/8/main"><p188:author id="{{AAAA0000-1111-2222-3333-444455556666}}" name="{NAME}" initials="AE" userId="{MAIL}" providerId="AD"/></p188:authorLst>'''
z = zipfile.ZipFile("tmp.pptx"); prels = z.read("ppt/_rels/presentation.xml.rels"); s1rels = z.read("ppt/slides/_rels/slide1.xml.rels"); z.close()
rezip("tmp.pptx", os.path.join(OUT, "sample.pptx"), {
    "docProps/core.xml": lambda d: CORE.replace("Q4 budget", "Investor pitch").encode(), "docProps/app.xml": lambda d: app("Microsoft Office PowerPoint").encode(),
    "ppt/_rels/presentation.xml.rels": lambda d: add_rel(add_rel(prels, "rIdCA", R + "/commentAuthors", "commentAuthors.xml"), "rIdAU", "http://schemas.microsoft.com/office/2018/10/relationships/authors", "authors.xml"),
    "ppt/slides/_rels/slide1.xml.rels": lambda d: add_rel(s1rels, "rIdCM", R + "/comments", "../comments/comment1.xml"),
    "[Content_Types].xml": lambda d: add_ct(d, [("ppt/commentAuthors.xml", "application/vnd.openxmlformats-officedocument.presentationml.commentAuthors+xml"), ("ppt/comments/comment1.xml", "application/vnd.openxmlformats-officedocument.presentationml.comments+xml"), ("ppt/authors.xml", "application/vnd.ms-powerpoint.authors+xml")]),
}, {"ppt/commentAuthors.xml": authors_legacy, "ppt/comments/comment1.xml": comment1, "ppt/authors.xml": authors_modern})

# ---- M4A (phone voice memo style) and WAV (recorder style) ----
ff = ["ffmpeg", "-loglevel", "error", "-y", "-f", "lavfi", "-i", "sine=frequency=330:duration=3"]
subprocess.run(ff + ["-c:a", "aac", "-metadata", "title=Meeting with landlord", "-metadata", f"artist={NAME}", "-metadata", "comment=Recorded at 1 Example Street",
                     "-metadata", "location=+53.0583-009.5146/", "-metadata", "creation_time=2026-12-01T10:00:00Z", "-metadata", "encoder=iPhone Voice Memos",
                     "-movflags", "+use_metadata_tags", os.path.join(OUT, "sample.m4a")], check=True)
subprocess.run(ff + ["-c:a", "pcm_s16le", "-write_bext", "1", "-metadata", f"artist={NAME}", "-metadata", "title=Interview take 3", "-metadata", "comment=Source: confidential",
                     "-metadata", "date=2026-12-01", "-metadata", "encoded_by=Zoom H5", "-metadata", f"originator={NAME}", "-metadata", "origination_date=2026-12-01",
                     "-metadata", "origination_time=10:00:00", "-metadata", "description=Interview with whistleblower", "tmp.wav"], check=True)
w = open("tmp.wav", "rb").read()
xmp = b'<x:xmpmeta xmlns:x="adobe:ns:meta/"><rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#"><rdf:Description xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:xmp="http://ns.adobe.com/xap/1.0/"><dc:creator><rdf:Seq><rdf:li>' + NAME.encode() + b'</rdf:li></rdf:Seq></dc:creator><xmp:CreatorTool>Adobe Audition 2026</xmp:CreatorTool></rdf:Description></rdf:RDF></x:xmpmeta>'
ixml = '<?xml version="1.0"?><BWFXML><PROJECT>Exposé</PROJECT><NOTE>Recorded in Alex\'s flat</NOTE><TAKE>3</TAKE></BWFXML>'.encode()
def chunk(cid, body): return cid + struct.pack("<I", len(body)) + body + (b"\0" if len(body) % 2 else b"")
w = w[:12] + w[12:] + chunk(b"_PMX", xmp) + chunk(b"iXML", ixml)
w = w[:4] + struct.pack("<I", len(w) - 8) + w[8:]
open(os.path.join(OUT, "sample.wav"), "wb").write(w)
for f in ("tmp.xlsx", "tmp.pptx", "tmp.wav", "gps.jpg"): os.remove(f)
print("made sample.xlsx sample.pptx sample.m4a sample.wav in", OUT)
