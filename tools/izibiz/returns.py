"""Full return of a pinned synthetic e-invoice in the sandbox only."""

import uuid
from bill import build, example, submit
from reconcile import BASE, MORE, validate
from ledger import transaction
from client import VKN
from verify import verify_xml


def return_invoice(api, home, folder, kind):
    if kind not in ("EF", "EFT"):
        raise ValueError("İade profili")
    ref = BASE[kind]
    validate(folder, kind, kind, ref)
    if api.check(VKN) != "EF":
        raise ValueError("Alıcı")
    existing = MORE.get("R" + kind)
    with transaction(home) as db:
        db.execute(
            "CREATE TABLE IF NOT EXISTS return_requests(original TEXT PRIMARY KEY, uid TEXT UNIQUE, no TEXT UNIQUE)"
        )
        row = db.execute(
            "SELECT uid,no FROM return_requests WHERE original=?", (ref["uid"],)
        ).fetchone()
        if row:
            return row
        uid = existing["uid"] if existing else str(uuid.uuid4())
        no = (
            existing["no"]
            if existing
            else "SFT"
            + ref["date"][:4]
            + str(100000000 + uuid.UUID(uid).int % 900000000)
        )
        db.execute("INSERT INTO return_requests VALUES(?,?,?)", (ref["uid"], uid, no))
    if not existing:
        xml = build(kind, example(kind), uid, no, ref["date"], ref)
        verify_xml(xml, uid, no, kind, ref)
        if submit(api, kind, uid, xml).get("INVOICE_ID") != no:
            raise ValueError("İade numarası")
    return uid, no
