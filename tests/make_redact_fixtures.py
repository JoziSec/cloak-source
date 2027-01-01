# make_redact_fixtures.py — makes the PDFs for redact_pdf_test.py (invented people and numbers). Part of the test suite; GPL-3.0-or-later.
# Needs: pip install reportlab pikepdf
import io, os, pikepdf
from reportlab.pdfgen import canvas
from reportlab.lib.pagesizes import A4
D = os.path.join(os.path.dirname(os.path.abspath(__file__)), "fixtures", "pdf"); os.makedirs(D, exist_ok=True)
W, H = A4; b = io.BytesIO(); c = canvas.Canvas(b, pagesize=A4, invariant=1); c.bookmarkPage("p1")
c.setTitle("Statement THANDI"); c.setAuthor("SECRETAUTHOR")
c.setFont("Times-Roman", 20); c.drawString(50, H - 60, "Example Bank statement")
c.setFont("Times-Roman", 11); c.drawString(50, H - 100, "Account holder: Mrs Thandi Example, 12 Sample Street, Randburg, reference illicit-WWW-9001019999088 end of line")
c.setFont("Helvetica", 11); c.drawString(50, H - 120, "ID number 9001019999088   Date 2026-12-01   Account 62 0000 1234 5")
c.drawString(50, H - 140, "Call 082 555 0123 or +27 11 555 0199, or write to thandi.example@mail.example today")
for i in range(12):
    y = H - 200 - i * 20; c.drawString(50, y, f"2026-12-{i+1:02d}"); c.drawString(140, y, "Card purchase at Sample Shop"); c.drawRightString(540, y, f"{1200 + i * 37}.50")
c.linkRect("", "p2", (50, H - 70, 200, H - 40)); c.acroForm.textfield(name="idno", value="9001019999088", x=50, y=100, width=200, height=20)
c.showPage(); c.bookmarkPage("p2")
c.setFont("Courier", 11); c.drawString(50, H - 60, "Page two: THANDI EXAMPLE paid rent."); c.saveState(); c.translate(300, 300); c.rotate(90); c.drawString(0, 0, "sideways Thandi note"); c.restoreState(); c.linkRect("", "p1", (50, 60, 200, 90)); c.showPage()
c.setFont("Helvetica", 14); c.drawString(50, 300, "Turned page for Thandi"); c.setPageRotation(90); c.showPage()
c.setFillGray(.2); c.rect(80, 500, 300, 60, fill=1); c.showPage(); c.save()
p = pikepdf.open(io.BytesIO(b.getvalue())); p.attachments["secret.txt"] = b"9001019999088"
p.save(os.path.join(D, "statement.pdf"), deterministic_id=True); p.save(os.path.join(D, "locked.pdf"), encryption=pikepdf.Encryption(owner="o", user="1234", R=4))
b = io.BytesIO(); c = canvas.Canvas(b, pagesize=A4, invariant=1)
for i in range(60):
    c.setFont("Helvetica", 11)
    for j in range(45): c.drawString(50, H - 50 - j * 16, f"Line {j+1} of page {i+1}, client number {10000000 + i * 100 + j}, plain words to fill the line")
    c.showPage()
c.save(); open(os.path.join(D, "long.pdf"), "wb").write(b.getvalue()); open(os.path.join(D, "broken.pdf"), "wb").write(b"%PDF-1.4 nothing here")
