import unittest, tempfile, json
from unittest.mock import Mock
from requests import Request
from client import Sandbox, API, VKN, PERSON, PK
from pathlib import Path
from run import run
from bill import build, example, submit, ET, ns
from verify import verify_xml, verify_pdf, download, status


class Cases(unittest.TestCase):
    def test_only_sandbox(self):
        for url in [
            "https://example.org/AuthenticationWS",
            "http://efaturatest.izibiz.com.tr/EInvoiceWS",
            "https://efaturatest.izibiz.com.tr/other",
        ]:
            with self.assertRaises(ValueError):
                Sandbox().send(Request("POST", url).prepare())

    def test_wrong_alias(self):
        api = Mock()
        api.call.return_value = {
            "USER": [dict(IDENTIFIER=VKN, ALIAS="other", UNIT="PK")]
        }
        with self.assertRaises(ValueError):
            API.check(api, VKN)

    def test_wrong_person(self):
        api = Mock()
        api.call.return_value = {"USER": [dict(IDENTIFIER=PERSON, ALIAS=PK, UNIT="PK")]}
        with self.assertRaises(ValueError):
            API.check(api, PERSON)

    def test_empty_response(self):
        api = Mock()
        api.call.return_value = {"USER": None}
        with self.assertRaises((ValueError, TypeError)):
            API.check(api, PERSON)

    def test_unexpected_id(self):
        with self.assertRaises(ValueError):
            API.check(Mock(), "123")

    def test_timeout_no_repeat(self):
        api = Mock()
        api.check.return_value = "EA"
        api.call.side_effect = TimeoutError()
        with tempfile.TemporaryDirectory() as tmp:
            for _ in range(2):
                with self.assertRaises(TimeoutError):
                    run(api, "EA", Path(tmp), True)
            self.assertEqual(
                [x.args[1] for x in api.call.call_args_list],
                ["WriteToArchiveExtended", "GetEArchiveInvoiceStatus"],
            )

    def test_read_only(self):
        api = Mock()
        api.check.return_value = "EF"
        with tempfile.TemporaryDirectory() as tmp:
            with self.assertRaises(ValueError):
                run(api, "EF", Path(tmp), False)
        api.call.assert_not_called()

    def test_templates(self):
        for kind in ["EF", "EA"]:
            xml = build(kind, example(kind), "uuid", "TEST", "2026-12-25")
            verify_xml(xml, "uuid", "TEST", kind)
            with self.assertRaises(ValueError):
                verify_xml(xml, "other", "TEST", kind)
            with self.assertRaises(ValueError):
                verify_xml(xml.replace(b"29400.00", b"29400.01"), "uuid", "TEST", kind)
            self.assertNotIn(b"password", xml.lower())
            if kind == "EA":
                self.assertIn(b"SendingType", xml)
                api = Mock()
                submit(api, kind, "uuid", xml)
                flags = api.call.call_args.kwargs["ArchiveInvoiceExtendedContent"][
                    "INVOICE_PROPERTIES"
                ][0]["EARSIV_PROPERTIES"]
                self.assertEqual(
                    (flags["EARSIV_EMAIL_FLAG"], flags["EARSIV_SMS_FLAG"]), ("N", "N")
                )

    def test_invalid_pdf(self):
        with self.assertRaises(ValueError):
            verify_pdf(b"no", "id", "no")

    def test_empty_zip(self):
        api = Mock()
        api.call.return_value = {"INVOICE": [{"_value_1": b"PK\x05\x06" + bytes(18)}]}
        with self.assertRaises(ValueError):
            download(api, "EA", "uid", "XML")

    def test_mismatch(self):
        api = Mock()
        api.call.return_value = {
            "INVOICE_STATUS": dict(ID="ok", UUID="other", STATUS="ok")
        }
        with self.assertRaises(ValueError):
            status(api, "EF", "uid", "ok")

    def test_no_bulk_read(self):
        api = Mock()
        api.call.return_value = {"INVOICE": [{}, {}]}
        with self.assertRaises(ValueError):
            download(api, "EA", "uid", "PDF")
