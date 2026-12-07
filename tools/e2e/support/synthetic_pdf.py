"""Valid deterministic TEST PDF bytes; no external files or owner documents."""
import io
from reportlab.pdfgen.canvas import Canvas

def test_pdf(variant="default"):
    stream=io.BytesIO();pdf=Canvas(stream,invariant=1)
    pdf.drawString(30,780,'TEST source document / synthetic rows only / '+variant)
    pdf.drawString(30,760,'11.05.2026 TEST work 2 hours; TEST fuel 210 litres')
    pdf.showPage();pdf.save();return stream.getvalue()
