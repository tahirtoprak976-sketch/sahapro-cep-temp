import unittest, tempfile, sqlite3, json
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from ledger import reserve, transaction, post
from bill import example, build
from verify import verify_xml


class Registry(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.home = Path(tmp.name)
        self.data = example("EFT")

    def reserve(self, *args):
        return reserve(self.home, "EFT", self.data, True)

    def receipt(self):
        uid, no, day, _ = self.reserve()
        return dict(
            claim="test-EFT",
            customer="demo-EFT",
            uid=uid,
            no=no,
            day=day,
            xmlVerified=True,
            pdfVerified=True,
            gross=2400000,
            withheld=80000,
            payable=2320000,
            state="SEND - SUCCEED",
        )

    def test_simultaneous(self):
        with ThreadPoolExecutor(max_workers=8) as pool:
            rows = list(pool.map(self.reserve, range(32)))
        self.assertEqual(len(set(row[0] for row in rows)), 1)
        self.assertEqual(sum(row[3] for row in rows), 1)

    def test_reopen(self):
        first = self.reserve()
        self.assertEqual(self.reserve(), (*first[:3], False))

    def test_changed_price(self):
        self.reserve()
        self.data["total"] += 1
        with self.assertRaises(ValueError):
            self.reserve()

    def test_work_reuse(self):
        self.reserve()
        with self.assertRaises(sqlite3.IntegrityError):
            reserve(
                self.home,
                "EFT",
                dict(self.data, id="new", workIds=["test-EFT-0"]),
                True,
            )
        with transaction(self.home) as db:
            self.assertEqual(db.execute("select count(*) from bills").fetchone()[0], 1)

    def test_uid_reuse(self):
        r = self.receipt()
        for field in ["no", "uid"]:
            old = dict(uid=r["uid"], no=r["no"], date=r["day"])
            old[field] = (
                "SFT2026000000001"
                if field == "no"
                else "11111111-2222-3333-4444-555555555555"
            )
            with self.assertRaises(sqlite3.IntegrityError):
                reserve(self.home, "EFT", dict(self.data, id="other"), True, old)

    def test_concurrent_post(self):
        r = self.receipt()
        with ThreadPoolExecutor(max_workers=6) as pool:
            rows = list(
                pool.map(lambda _: post(self.home, "EFT", self.data, r), range(16))
            )
        self.assertTrue(all(s == rows[0] for s in rows))
        with transaction(self.home) as db:
            self.assertEqual(
                db.execute("select count(*),sum(amount) from journal").fetchone(),
                (2, 2320000),
            )

    def test_rollback(self):
        r = self.receipt()
        with transaction(self.home) as db:
            db.execute(
                "CREATE TRIGGER stop BEFORE UPDATE ON bills BEGIN SELECT RAISE(ABORT,'test'); END"
            )
        with self.assertRaises(sqlite3.IntegrityError):
            post(self.home, "EFT", self.data, r)
        with transaction(self.home) as db:
            self.assertEqual(
                db.execute("select count(*),sum(amount) from journal").fetchone(),
                (1, 2400000),
            )
            db.execute("DROP TRIGGER stop")
        self.assertEqual(post(self.home, "EFT", self.data, r)["after"], 2320000)

    def test_receipt_conflict(self):
        r = self.receipt()
        post(self.home, "EFT", self.data, r)
        with self.assertRaises(ValueError):
            post(self.home, "EFT", self.data, dict(r, payable=1))

    def test_tamper(self):
        for kind in ["EAT", "EFT"]:
            xml = build(kind, example(kind), "uid", "no", "2026-12-25")
            verify_xml(xml, "uid", "no", kind)
            for a, b in [
                (b"624<", b"625<"),
                (b"800.00<", b"900.00<"),
                (b"23200.00<", b"23201.00<"),
                (b"TEVKIFAT<", b"SATIS<"),
            ]:
                with self.assertRaises(ValueError):
                    verify_xml(xml.replace(a, b), "uid", "no", kind)


class ReceiptTransitions(unittest.TestCase):
    def test_reported_no_second_charge(self):
        with tempfile.TemporaryDirectory() as t:
            root = Path(t)
            data = example("EAT")
            u, n, day, _ = reserve(root, "EAT", data, True)
            r = dict(
                claim=data["id"],
                customer="demo-EAT",
                uid=u,
                no=n,
                day=day,
                xmlVerified=True,
                pdfVerified=True,
                gross=2400000,
                withheld=80000,
                payable=2320000,
                state="120 RAPORLANACAK",
            )
            before = post(root, "EAT", data, r)
            self.assertEqual(
                post(root, "EAT", data, dict(r, state="130 RAPORLANDI")), before
            )
            with self.assertRaises(ValueError):
                post(root, "EAT", data, r)
