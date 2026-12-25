from bill import *
from verify import verify_xml
import unittest, uuid


class Matrix(unittest.TestCase):
    def test_matrix(self):
        matrix = json.loads(
            subprocess.check_output(["node", Path(__file__).with_name("matrix.mjs")])
        )
        self.assertEqual(set(matrix), {ch + c for ch in ["EA", "EF"] for c in RATES})
        for kind, data in matrix.items():
            with self.subTest(kind=kind):
                n = RATES[kind[2:]]
                self.assertEqual(data["tax"]["withheld"], 40000 * n)
                self.assertEqual(data["tax"]["rate"], str(n) + "/10")
                for ref in [
                    None,
                    dict(
                        no="SFT2026000000001", date="2026-12-24", uid=str(uuid.uuid4())
                    ),
                ]:
                    uid = str(uuid.uuid4())
                    no = ("SAT" if kind.startswith("EA") else "SFT") + "2026000000002"
                    xml = build(kind, data, uid, no, "2026-12-25", ref)
                    verify_xml(xml, uid, no, kind, ref)
                    root = ET.fromstring(xml)
                    out = ET.XSLT(ET.parse(str(Path(__file__).with_name("test.xslt"))))(
                        root
                    )
                    self.assertIn(str(24000 - 400 * n) + ".00", str(out))
                    if ref:
                        with self.assertRaises(ValueError):
                            verify_xml(xml, uid, no, kind, dict(ref, no="X"))
