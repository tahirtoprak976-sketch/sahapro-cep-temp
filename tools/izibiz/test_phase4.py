from reconcile import BASE
import json, tempfile, unittest, uuid, sqlite3, shutil
from concurrent.futures import ThreadPoolExecutor
from unittest.mock import patch, Mock
from phase4 import *
from partial import split, example, credit, verify_credit, submit_once
from workflow import apply_partial, expire


class Stage4(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.ref = tempfile.TemporaryDirectory()
        replay_all(FILES, Path(cls.ref.name))
        cls.addClassCleanup(cls.ref.cleanup)

    def setUp(self):
        t = tempfile.TemporaryDirectory()
        self.addCleanup(t.cleanup)
        self.home = Path(t.name)
        shutil.copy(Path(self.ref.name) / "registry.db", self.home)
        self.uid = BASE["EF3"]["uid"]
        self.ref4 = dict(CASES["EF3"], amount=1380000)

    def start(self):
        return request_cancel(
            self.home,
            self.uid,
            "issuer",
            "2026-12-25T10:00:00+03:00",
            "2026-12-25T11:00:00+03:00",
        )

    def proof(self):
        return dict(
            request=self.start(),
            actor="buyer",
            uid=self.uid,
            no=BASE["EF3"]["no"],
            source="SIMULATED_PORTAL",
            reference="test-ref",
            time="2026-12-26T10:00:00+03:00",
            status="APPROVED",
            customer="demo-EF3",
            amount=4140000,
        )

    def apply(self, ref=None):
        return apply_partial(self.home, self.uid, ref or self.ref4)

    def test_overflow(self):
        self.apply()
        for q in (
            [3000, 0],
            [0, 1500],
            [0, 0],
            [-1, 0],
            [True, 0],
            [0],
            [500, 0],
            [0, 1.5],
        ):
            with self.subTest(q=q), self.assertRaises(ValueError):
                self.apply(dict(self.ref4, uid=str(uuid.uuid4()), units=q))

    def test_xml(self):
        for k in CASES:
            xml = credit(k)
            for src, dst in [
                (CASES[k]["no"].encode(), b"X"),
                (b"IADE<", b"X<"),
                (b"10000.00<", b"11111.00<"),
            ]:
                with self.assertRaises(ValueError):
                    verify_credit(k, xml.replace(src, dst))

    def test_tampered(self):
        with self.assertRaises(ValueError):
            self.apply(dict(self.ref4, amount=5))
        self.apply()
        with self.assertRaises(ValueError):
            self.apply(dict(self.ref4, units=[0, 500]))

    def test_race(self):
        with ThreadPoolExecutor(8) as pool:
            self.assertEqual(
                list(pool.map(lambda _: self.apply(), range(24))), [2760000] * 24
            )
        with transaction(self.home) as db:
            self.assertEqual(
                db.execute("select count(*) from credit_events").fetchone()[0], 1
            )

    def test_final(self):
        for i in range(3):
            self.assertEqual(
                self.apply(
                    dict(
                        self.ref4, no="SFT202600000000" + str(i), uid=str(uuid.uuid4())
                    )
                ),
                2760000 - 1380000 * i,
            )
        with self.assertRaises(ValueError):
            self.apply()

    def test_rounding(self):
        d = dict(
            lines=[dict(unit="Saat", quantity=3, net=1001, vat=200)],
            tax=dict(code="601"),
        )
        self.assertEqual(
            sum(split(d, [1000], [p])["tax"]["payable"] for p in (0, 1000, 2000)), 1121
        )

    def test_partially_credited(self):
        self.apply()
        with self.assertRaises(ValueError):
            self.start()

    def test_pending(self):
        self.assertEqual(self.start(), self.start())
        with self.assertRaises(ValueError):
            self.apply()

    def test_reject(self):
        self.assertEqual(
            process_external(self.home, dict(self.proof(), status="REJECTED")),
            "REJECTED",
        )
        self.assertEqual(self.apply(), 2760000)

    def test_late(self):
        p = dict(self.proof(), time="2027-01-02T10:00:00+03:00")
        self.assertEqual(process_external(self.home, p), "EXPIRED")

    def test_expiry(self):
        p = self.proof()
        expire(self.home, "2027-01-03T10:00:00+03:00")
        with self.assertRaises(ValueError):
            process_external(self.home, p)

    def test_bad_response(self):
        p = self.proof()
        for key, v in dict(
            uid="other",
            no="other",
            actor="issuer",
            amount=0,
            customer="other",
            reference="",
            source="phone",
            time="2026-12-23T10:00:00+03:00",
            status="PENDING",
        ).items():
            with self.subTest(key=key), self.assertRaises(ValueError):
                process_external(self.home, dict(p, **{key: v}))

    def test_approved(self):
        p = scenario(self.home)
        with self.assertRaises(ValueError):
            process_external(self.home, dict(p, status="REJECTED"))
        self.assertEqual(
            next(r["after"] for r in summary(self.home) if r["kind"] == "EF603"),
            2400000,
        )

    def test_rollback(self):
        self.proof()
        with transaction(self.home) as db:
            db.execute(
                "create trigger fail before insert on history begin select raise(abort,'interrupted');end"
            )
        with self.assertRaises(sqlite3.IntegrityError):
            process_external(self.home, self.proof())
        with transaction(self.home) as db:
            self.assertEqual(
                db.execute("select status from approval").fetchone()[0], "PENDING"
            )

    def test_sandbox_pinned(self):
        api = Mock()
        api.check.return_value = "EF"
        with patch("partial.check", return_value=1380000):
            submit_once(api, "EF3", self.home)
        api.call.assert_not_called()
