import unittest, tempfile, json, threading, ssl, sqlite3, requests, os, shutil
from pathlib import Path
from hub import init, check, backup, Hub, server
from workflow import summary


class HubTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.tmp = tempfile.TemporaryDirectory()
        cls.addClassCleanup(cls.tmp.cleanup)
        cls.home = Path(cls.tmp.name) / "center"
        init(cls.home)
        cls.keys = json.loads((cls.home / "devices.json").read_text())
        cls.s = server(Hub(cls.home), cls.keys, tls=check(cls.home))
        cls.addClassCleanup(cls.s.server_close)
        cls.addClassCleanup(cls.s.shutdown)
        threading.Thread(target=cls.s.serve_forever, daemon=True).start()

    def req(self, path, d={}, device="phone"):
        return requests.post(
            "https://127.0.0.1:" + str(self.s.server_port) + "/test/" + path,
            json=d,
            verify=str(self.home / "cert.pem"),
            timeout=10,
            headers={
                "X-Device": device,
                "Authorization": "Bearer " + self.keys[device],
            },
        )

    def test_health(self):
        self.assertEqual(self.req("health").json(), dict(mode="SYNTHETIC", ready=True))

    def test_block_forged_approval(self):
        self.assertEqual(self.req("approve", {"status": "APPROVED"}).status_code, 404)
        self.assertEqual(
            self.req(
                "request-cancel", {"kind": "EF603", "status": "APPROVED"}
            ).status_code,
            409,
        )

    def test_duplicate_issue(self):
        for dev in self.keys:
            self.assertFalse(self.req("issue", dict(kind="EF3"), dev).json()["first"])

    def test_restore(self):
        path = backup(self.home)
        dst = self.home / "recovered"
        dst.mkdir()
        shutil.copy(path, dst / "registry.db")
        self.assertEqual(summary(dst), summary(self.home))

    def test_reinstall(self):
        with self.assertRaises(ValueError):
            init(self.home)

    def test_client(self):
        rows = self.req("status", device="tablet").json()
        self.assertEqual(len(rows), 12)
        self.assertEqual(sum(r["after"] for r in rows), 22180000)

    def test_z_external_decision(self):
        from unittest.mock import patch
        from datetime import datetime
        from simulate import decide

        at = datetime.fromisoformat("2026-12-25T12:00:00+03:00")
        with patch("hub.datetime") as now, patch("simulate.datetime") as external:
            now.now.return_value = at
            external.now.return_value = at
            request = self.req("request-cancel", {"kind": "EF603"}).json()
            self.assertEqual(request["state"], "PENDING")
            self.assertEqual(
                self.req("request-cancel", {"kind": "EF603"}).json(), request
            )

            def read():
                return next(
                    r
                    for r in self.req("status", device="tablet").json()
                    if r["kind"] == "EF603"
                )

            self.assertEqual(read()["after"], 2120000)
            self.assertEqual(
                decide(self.home, request["request"], "APPROVED"), "APPROVED"
            )
            self.assertEqual(read()["after"], 2400000)
            self.assertEqual(read()["approval"], "APPROVED")


class Binding(unittest.TestCase):
    def test_public_disabled(self):
        from hub import private_bind

        for host in ["0.0.0.0", "::", "8.8.8.8"]:
            with self.assertRaises(ValueError):
                private_bind(host)
        self.assertEqual(private_bind("192.168.10.10"), "192.168.10.10")
