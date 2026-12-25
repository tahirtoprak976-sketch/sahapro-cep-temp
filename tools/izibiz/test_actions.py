import unittest, tempfile
from unittest.mock import Mock, patch
from pathlib import Path
from cancel import cancel_fixture
from returns import return_invoice
from reconcile import MORE, BASE
from client import VKN


class Actions(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.dir = Path(tmp.name)
        (self.dir / "EA601.xml").touch()
        (self.dir / "EA601.pdf").touch()
        self.api = Mock()
        self.api.check.return_value = "EF"
        for name in [
            "cancel.verify_xml",
            "cancel.verify_pdf",
            "returns.validate",
        ]:
            ctx = patch(name)
            ctx.start()
            self.addCleanup(ctx.stop)

    def test_cancel(self):
        ref = MORE["EA601"]
        self.api.call.return_value = {
            "INVOICE": [
                {
                    "HEADER": dict(
                        UUID=ref["uid"],
                        INVOICE_ID=ref["no"],
                        STATUS="120",
                        STATUS_DESC="RAPORLANACAK",
                    )
                }
            ]
        }
        for _ in range(2):
            cancel_fixture(self.api, self.dir, self.dir, True)
        calls = [
            c
            for c in self.api.call.call_args_list
            if c.args[1] == "CancelEArchiveInvoice"
        ]
        self.assertEqual(len(calls), 1)
        params = calls[0].kwargs["CancelEArsivInvoiceContent"][0]
        self.assertEqual(set(params), {"FATURA_UUID", "FATURA_ID", "IPTAL_NOTU"})

    def test_wrong_cancel(self):
        self.api.call.return_value = {"INVOICE": [{"HEADER": dict(UUID="other")}]}
        with self.assertRaises(ValueError):
            cancel_fixture(self.api, self.dir, self.dir, True)
        self.api.call.assert_called_once()

    def test_known(self):
        for k in ["EF", "EFT"]:
            self.assertEqual(
                return_invoice(self.api, self.dir, self.dir, k)[0], MORE["R" + k]["uid"]
            )
        self.api.call.assert_not_called()

    @patch("returns.MORE", {})
    def test_timeout(self):
        self.api.call.side_effect = TimeoutError()
        with self.assertRaises(TimeoutError):
            return_invoice(self.api, self.dir, self.dir, "EFT")
        return_invoice(self.api, self.dir, self.dir, "EFT")
        self.api.call.assert_called_once()
