"""Offline, test-only recovery and approval replay."""

import json, sys
from pathlib import Path
from phase3 import replay_all
from reconcile import MORE, FILES
from workflow import summary, import_partial, request_cancel, process_external
from ledger import HOME, transaction
from partial import CASES


def load_test_set(home, folder=FILES):
    # Populate the original ledger only once. Never reset a center on restart.
    with transaction(home) as db:
        db.execute("CREATE TABLE IF NOT EXISTS migrations(stage INTEGER PRIMARY KEY)")
        seeded = db.execute("SELECT 1 FROM migrations WHERE stage=3").fetchone()
    if not seeded:
        replay_all(folder, home)
        with transaction(home) as db:
            db.execute("INSERT INTO migrations VALUES(3)")
    for kind in CASES:
        import_partial(home, folder, kind)
    rows = summary(home)
    if len(rows) != 12:
        raise ValueError("Test kayıtları eksik")
    return rows


def scenario(home):
    ref = MORE["EF603"]
    req = request_cancel(
        home,
        ref["uid"],
        "test-satici",
        "2026-12-25T10:00:00+03:00",
        "2026-12-25T11:00:00+03:00",
    )
    proof = dict(
        source="SIMULATED_PORTAL",
        reference="SYNTHETIC-APPROVAL-603",
        status="APPROVED",
        actor="test-alici",
        request=req,
        uid=ref["uid"],
        no=ref["no"],
        amount=2120000,
        customer="demo-EF603",
        time="2026-12-25T12:00:00+03:00",
    )
    for _ in range(2):
        process_external(home, proof)
    return proof


if __name__ == "__main__":
    import tempfile

    with tempfile.TemporaryDirectory() as root:
        home = Path(root)
        rows = load_test_set(home)
        if sum(r["after"] for r in rows) != 22180000:
            raise ValueError("İade kontrolü")
        scenario(home)
        final = summary(home)
        if sum(r["after"] for r in final) != 22460000:
            raise ValueError("Onay kontrolü")
        (FILES / "phase4.result.json").write_text(json.dumps(final, indent=2))
        print("TEST OK: partial 22180000, simulated approval 22460000 kurus")
