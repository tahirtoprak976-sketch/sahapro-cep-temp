"""Valid deterministic TEST PDF bytes; no external files or owner documents."""
import io
from reportlab.pdfgen.canvas import Canvas

def test_pdf(variant="default"):
    stream=io.BytesIO();pdf=Canvas(stream,invariant=1)
    pdf.drawString(30,780,'TEST source document / synthetic rows only / '+variant)
    pdf.drawString(30,760,'11.05.2026 TEST work 2 hours; TEST fuel 210 litres')
    pdf.showPage();pdf.save();return stream.getvalue()


def large_test_pdf(variant, size=250000):
    """A valid incompressible PDF for split-backup tests, never fake PDF bytes."""
    import base64, random
    stream=io.BytesIO(); pdf=Canvas(stream,invariant=1,pageCompression=0)
    pdf.drawString(30,780,'TEST split backup / '+variant)
    noise=random.Random(variant).randbytes(size)
    pdf.drawString(30,760,base64.b64encode(noise).decode('ascii'))
    pdf.showPage();pdf.save();return stream.getvalue()
