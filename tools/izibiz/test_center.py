import unittest, subprocess, tempfile, threading, secrets, ssl
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from unittest.mock import Mock
from center import Center, server, request_issue
from ledger import transaction


class Devices(unittest.TestCase):
    def setUp(self):
        t = tempfile.TemporaryDirectory()
        self.addCleanup(t.cleanup)
        self.dir = Path(t.name)
        self.crt = str(self.dir / "tls.crt")
        key = str(self.dir / "tls.key")
        subprocess.run(
            [
                "openssl",
                "req",
                "-x509",
                "-newkey",
                "rsa:2048",
                "-nodes",
                "-keyout",
                key,
                "-out",
                self.crt,
                "-days",
                "1",
                "-subj",
                "/CN=localhost",
                "-addext",
                "subjectAltName=IP:127.0.0.1",
            ],
            check=True,
            stderr=subprocess.DEVNULL,
        )
        self.tls = ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER)
        self.tls.load_cert_chain(self.crt, key)
        self.keys = {n: secrets.token_urlsafe(32) for n in ["tablet", "phone"]}
        self.api = Mock()
        self.api.check.return_value = "EF"

        def accept(*args, **kw):
            with transaction(self.dir) as db:
                return dict(INVOICE_ID=db.execute("select no from bills").fetchone()[0])

        self.api.call.side_effect = accept
        self.start()

    def start(self):
        self.s = server(Center(self.dir, self.api, ["EF601"]), self.keys, tls=self.tls)
        self.url = "https://127.0.0.1:" + str(self.s.server_port)
        threading.Thread(target=self.s.serve_forever, daemon=True).start()
        self.addCleanup(self.s.server_close)
        self.addCleanup(self.s.shutdown)

    def issue(self, i):
        device = list(self.keys)[i % 2]
        return request_issue(self.url, device, self.keys[device], "EF601", self.crt)

    def test_devices(self):
        with ThreadPoolExecutor(max_workers=8) as pool:
            results = list(pool.map(self.issue, range(32)))
        self.assertEqual(sum(x["first"] for x in results), 1)
        self.assertEqual(len(set(x["uid"] for x in results)), 1)
        self.api.call.assert_called_once()
        self.s.shutdown()
        self.start()
        self.assertFalse(self.issue(1)["first"])
        self.api.call.assert_called_once()

    def test_lost_response(self):
        self.api.call.side_effect = TimeoutError()
        with self.assertRaises(ConnectionError):
            self.issue(0)
        self.assertEqual(self.issue(1)["state"], "CHECK_STATUS")
        self.api.call.assert_called_once()

    def test_wrong_key(self):
        with self.assertRaises(ConnectionError):
            request_issue(self.url, "phone", self.keys["tablet"], "EF601", self.crt)
        self.api.call.assert_not_called()

    def test_unknown(self):
        with self.assertRaises(ConnectionError):
            request_issue(self.url, "phone", self.keys["phone"], "EA", self.crt)
        self.api.call.assert_not_called()

    def test_offline(self):
        self.s.shutdown()
        self.s.server_close()
        with self.assertRaises(OSError):
            self.issue(1)
        self.api.call.assert_not_called()
