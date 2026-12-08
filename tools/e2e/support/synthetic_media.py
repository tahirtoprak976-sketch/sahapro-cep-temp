"""Valid local TEST images, independent of owner files."""
import io
from PIL import Image
def png_bytes(color='white', size=(12,12)):
    out=io.BytesIO();Image.new('RGB',size,color).save(out,'PNG');return out.getvalue()
