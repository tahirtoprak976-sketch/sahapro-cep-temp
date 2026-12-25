"""Isolated sandbox transitions. Only the coordinator may supply external evidence."""

from datetime import datetime, timedelta
from pathlib import Path
import json, subprocess, uuid
from ledger import transaction
from reconcile import ROOT
from partial import split, CASES, verify_credit


def setup(db):
    db.execute("""CREATE TABLE IF NOT EXISTS credit_events(
      id TEXT PRIMARY KEY, no TEXT UNIQUE, original TEXT NOT NULL, event TEXT NOT NULL,
      snapshot TEXT NOT NULL)""")
    db.execute("""CREATE TABLE IF NOT EXISTS approval(
      request TEXT PRIMARY KEY, original TEXT UNIQUE, requester TEXT NOT NULL,
      delivered TEXT NOT NULL, opened TEXT NOT NULL, status TEXT NOT NULL,
      evidence TEXT UNIQUE, decision TEXT)""")
    db.execute("""CREATE TABLE IF NOT EXISTS history(
      id INTEGER PRIMARY KEY, request TEXT, action TEXT, actor TEXT, stamp TEXT)""")


def source(db, uid):
    setup(db)
    row = db.execute(
        "SELECT claim,no,day,payload,snapshot FROM bills WHERE uid=? AND receipt IS NOT NULL",
        (uid,),
    ).fetchone()
    if (
        not row
        or not row[1].startswith("SFT")
        or db.execute("SELECT 1 FROM reversals WHERE original=?", (uid,)).fetchone()
    ):
        raise ValueError("Uygun temel fatura yok")
    claim, no, day, payload, snap = row
    data = json.loads(payload)[1]
    prior = db.execute(
        "SELECT event,snapshot FROM credit_events WHERE original=? ORDER BY rowid",
        (uid,),
    ).fetchall()
    return (
        claim,
        no,
        day,
        data,
        json.loads(prior[-1][1] if prior else snap),
        [json.loads(p[0]) for p in prior],
    )


def commit_event(db, claim, snapshot, event):
    updated = json.loads(
        subprocess.check_output(
            ["node", ROOT / "reverse.mjs"],
            input=json.dumps(dict(snapshot=snapshot, event=event)).encode(),
        )
    )
    delta = updated["after"] - updated["before"]
    db.execute(
        "INSERT INTO credit_events VALUES(?,?,?,?,?)",
        (
            event["id"],
            event.get("no"),
            event["original"],
            json.dumps(event),
            json.dumps(updated),
        ),
    )
    if delta:
        db.execute(
            "INSERT INTO journal VALUES(?,?,?,?,?)",
            ("rev:" + event["id"], claim, delta, event["type"], event["customer"]),
        )
    if (
        db.execute(
            "SELECT SUM(amount) FROM journal WHERE claim=?", (claim,)
        ).fetchone()[0]
        != updated["after"]
    ):
        raise ValueError("Cari tutarsız")
    return updated["after"]


def apply_partial(home, uid, ref):
    with transaction(home) as db:
        claim, no, day, data, snap, prior = source(db, uid)
        if db.execute(
            "SELECT 1 FROM approval WHERE original=? AND status NOT IN ('REJECTED','EXPIRED')",
            (uid,),
        ).fetchone():
            raise ValueError("İptal süreci açık")
        used = [0] * len(data["lines"])
        for e in prior:
            if e["type"] != "PARTIAL":
                raise ValueError("Kapalı")
            if e["id"] == ref["uid"]:
                if (e["units"], e["no"], e["payable"], e["day"]) != (
                    ref["units"],
                    ref["no"],
                    ref["amount"],
                    ref["date"],
                ):
                    raise ValueError("Çakışan ETTN")
                return snap["after"]
            used = [a + b for a, b in zip(used, e["units"], strict=True)]
        if (
            ref["date"] < day
            or db.execute(
                "SELECT 1 FROM bills WHERE uid=? OR no=?", (ref["uid"], ref["no"])
            ).fetchone()
            or db.execute(
                "SELECT 1 FROM reversals WHERE id=? OR number=?",
                (ref["uid"], ref["no"]),
            ).fetchone()
        ):
            raise ValueError("Belge çakışması")
        quote = split(data, ref["units"], used)
        amount = quote.get("tax", {}).get("payable", quote["total"])
        if ref["amount"] != amount:
            raise ValueError("Belge tutarı")
        event = dict(
            id=ref["uid"],
            no=ref["no"],
            original=uid,
            originalNo=no,
            type="PARTIAL",
            customer=snap["data"]["documents"][0]["customer_id"],
            units=ref["units"],
            day=ref["date"],
            invoiceType="TEVKIFATIADE" if "tax" in data else "IADE",
            state="PARTIAL_VERIFIED",
            payable=amount,
        )
        return commit_event(db, claim, snap, event)


def import_partial(home, folder, kind):
    from partial import ORIGINAL

    amount = verify_credit(
        kind,
        (folder / ("P" + kind + ".xml")).read_bytes(),
        (folder / ("P" + kind + ".pdf")).read_bytes(),
    )
    return apply_partial(home, ORIGINAL[kind]["uid"], dict(CASES[kind], amount=amount))


def instant(s):
    t = datetime.fromisoformat(s)
    if t.tzinfo is None:
        raise ValueError("Saat dilimi")
    return t


def request_cancel(home, uid, actor, delivered, opened):
    if not actor or not timedelta(0) <= instant(opened) - instant(
        delivered
    ) < timedelta(days=8):
        raise ValueError("Teslim veya süre")
    with transaction(home) as db:
        claim, no, day, data, snap, prior = source(db, uid)
        if prior or instant(delivered).date().isoformat() < day:
            raise ValueError("Uygun değil")
        row = db.execute(
            "SELECT request,requester,delivered,status FROM approval WHERE original=?",
            (uid,),
        ).fetchone()
        if row:
            if row[1:] != (actor, delivered, "PENDING"):
                raise ValueError("Mevcut talep")
            return row[0]
        req = str(uuid.uuid4())
        db.execute(
            "INSERT INTO approval VALUES(?,?,?,?,?,'PENDING',NULL,NULL)",
            (req, uid, actor, delivered, opened),
        )
        db.execute(
            "INSERT INTO history(request,action,actor,stamp) VALUES(?,?,?,?)",
            (req, "PENDING", actor, opened),
        )
        return req


def process_external(home, proof):
    # Test adapter only. No client-supplied approval flag is accepted via HTTP.
    if (
        proof.get("source") != "SIMULATED_PORTAL"
        or not proof.get("reference")
        or not proof.get("actor")
    ):
        raise ValueError("Kaynak doğrulanmadı")
    req = proof["request"]
    with transaction(home) as db:
        setup(db)
        row = db.execute(
            "SELECT original,requester,delivered,opened,status,decision FROM approval WHERE request=?",
            (req,),
        ).fetchone()
        if not row:
            raise ValueError("Talep bulunamadı")
        uid, user, delivered, opened, status, decision = row
        if status != "PENDING":
            if decision and json.loads(decision) == proof:
                return status
            raise ValueError("Talep kapalı")
        claim, no, day, data, snap, prior = source(db, uid)
        actual = (proof["uid"], proof["no"], proof["amount"], proof["customer"])
        if (
            user == proof["actor"]
            or prior
            or actual
            != (uid, no, snap["after"], snap["data"]["documents"][0]["customer_id"])
        ):
            raise ValueError("Onay eşleşmiyor")
        at = instant(proof["time"])
        result = proof["status"]
        if at < instant(opened) or result not in ("APPROVED", "REJECTED"):
            raise ValueError("Yanıt")
        if at >= instant(delivered) + timedelta(days=8):
            result = "EXPIRED"
        if result == "APPROVED":
            event = dict(
                id="cancel:" + uid,
                original=uid,
                originalNo=no,
                type="CANCEL",
                customer=proof["customer"],
                day=at.date().isoformat(),
                state="EXTERNAL_CONFIRMED",
            )
            commit_event(db, claim, snap, event)
        db.execute(
            "UPDATE approval SET status=?,evidence=?,decision=? WHERE request=?",
            (result, proof["reference"], json.dumps(proof), req),
        )
        db.execute(
            "INSERT INTO history(request,action,actor,stamp) VALUES(?,?,?,?)",
            (req, result, proof["actor"], proof["time"]),
        )
        return result


def expire(home, now):
    with transaction(home) as db:
        setup(db)
        for req, delivered in db.execute(
            "SELECT request,delivered FROM approval WHERE status='PENDING'"
        ).fetchall():
            if instant(now) >= instant(delivered) + timedelta(days=8):
                db.execute(
                    "UPDATE approval SET status='EXPIRED' WHERE request=?", (req,)
                )
                db.execute(
                    "INSERT INTO history(request,action,actor,stamp) VALUES(?,?,?,?)",
                    (req, "EXPIRED", "clock", now),
                )


def summary(home):
    with transaction(home) as db:
        setup(db)
        rows = []
        for claim, no, uid, snap in db.execute(
            "SELECT claim,no,uid,snapshot FROM bills ORDER BY claim"
        ):
            before = json.loads(snap)["after"]
            after = db.execute(
                "SELECT sum(amount) FROM journal WHERE claim=?", (claim,)
            ).fetchone()[0]
            rev = db.execute(
                "SELECT event,result FROM reversals WHERE original=?", (uid,)
            ).fetchone()
            changes = db.execute(
                "SELECT event,snapshot FROM credit_events WHERE original=? ORDER BY rowid",
                (uid,),
            ).fetchall()
            events = changes or ([rev] if rev else [])
            if rev and changes:
                raise ValueError("Yinelenen işlem")
            event = json.loads(events[-1][0]) if events else {}
            if after != (json.loads(events[-1][1])["after"] if events else before):
                raise ValueError("Cari kayıt")
            approval = db.execute(
                "SELECT status FROM approval WHERE original=?", (uid,)
            ).fetchone()
            action = event.get("type", "SALE")
            if action == "RETURN":
                action = event["invoiceType"]
            rows.append(
                dict(
                    kind=claim[5:],
                    no=no,
                    before=before,
                    after=after,
                    action=action,
                    approval=approval[0] if approval else None,
                    returned=event.get("no"),
                    units=event.get("units"),
                )
            )
        return rows
