"""Reconcile the dedicated synthetic test set. Only import verified downloads."""

import json, subprocess
from pathlib import Path
from bill import example
from verify import verify_xml, verify_pdf
from ledger import HOME, reserve, transaction, post

ROOT = Path(__file__).resolve().parent
BASE = json.loads((ROOT / "fixtures.json").read_text())
MORE = json.loads((ROOT / "phase3.json").read_text())
FILES = ROOT / "solo-test-state"


def validate(folder, key, kind, ref, original=None):
    xml = (folder / (key + ".xml")).read_bytes()
    pdf = (folder / (key + ".pdf")).read_bytes()
    verify_xml(xml, ref["uid"], ref["no"], kind, original)
    verify_pdf(pdf, ref["uid"], ref["no"], kind, original)


def reversal(home, event):
    with transaction(home) as db:
        row = db.execute(
            "SELECT claim,snapshot FROM bills WHERE uid=? AND receipt IS NOT NULL",
            (event["original"],),
        ).fetchone()
        if not row:
            raise ValueError("Kaynak belge")
        prior = db.execute(
            "SELECT event,result FROM reversals WHERE original=?", (event["original"],)
        ).fetchone()
        if prior:
            if json.loads(prior[0]) != event:
                raise ValueError("Çakışan işlem")
            return json.loads(prior[1])
        if db.execute(
            "SELECT 1 FROM sqlite_master WHERE type='table' AND name='credit_events'"
        ).fetchone():
            if (
                db.execute(
                    "SELECT 1 FROM credit_events WHERE original=?", (event["original"],)
                ).fetchone()
                or db.execute(
                    "SELECT 1 FROM approval WHERE original=? AND status='PENDING'",
                    (event["original"],),
                ).fetchone()
            ):
                raise ValueError("Kısmi iade veya açık iptal talebi")
        snap = json.loads(row[1])
        result = json.loads(
            subprocess.check_output(
                ["node", ROOT / "reverse.mjs"],
                input=json.dumps(dict(snapshot=snap, event=event)).encode(),
            )
        )
        delta = result["after"] - result["before"]
        db.execute(
            "INSERT INTO reversals VALUES(?,?,?,?,?)",
            (
                event["id"],
                event["original"],
                event.get("no"),
                json.dumps(event),
                json.dumps(result),
            ),
        )
        if delta:
            db.execute(
                "INSERT INTO journal VALUES(?,?,?,?,?)",
                ("rev:" + event["id"], row[0], delta, event["type"], event["customer"]),
            )
        if (
            db.execute(
                "SELECT SUM(amount) FROM journal WHERE claim=?", (row[0],)
            ).fetchone()[0]
            != result["after"]
        ):
            raise ValueError("Cari farkı")
        return result


def reconcile(home, folder, cancelled=False):
    with transaction(home) as db:
        db.execute(
            """CREATE TABLE IF NOT EXISTS reversals(
          id TEXT PRIMARY KEY, original TEXT UNIQUE NOT NULL, number TEXT UNIQUE, event TEXT, result TEXT)"""
        )
    report = []
    for kind, ref in {**BASE, **MORE}.items():
        if kind.startswith("R"):
            continue
        validate(folder, kind, kind, ref)
        data = example(kind)
        reserve(home, kind, data, False, ref)
        cut = data.get("tax", {}).get("withheld", 0)
        receipt = dict(
            claim=data["id"],
            customer="demo-" + kind,
            uid=ref["uid"],
            no=ref["no"],
            day=ref["date"],
            xmlVerified=True,
            pdfVerified=True,
            gross=data["total"],
            withheld=cut,
            payable=data["total"] - cut,
            state="120 RAPORLANACAK" if kind.startswith("EA") else "SEND - SUCCEED",
        )
        snapshot = post(home, kind, data, receipt)
        result = snapshot
        action = "SALE"
        ret = MORE.get("R" + kind)
        context = dict(
            original=ref["uid"],
            originalNo=ref["no"],
            customer=receipt["customer"],
            day=ref["date"],
        )
        if ret:
            validate(folder, "R" + kind, kind, ret, ref)
            action = "TEVKIFATIADE" if cut else "IADE"
            event = dict(
                context,
                type="RETURN",
                id=ret["uid"],
                no=ret["no"],
                invoiceType=action,
                state="RETURN_VERIFIED",
                payable=receipt["payable"],
            )
            result = reversal(home, event)
        if kind == "EA601" and cancelled:
            action = "CANCEL"
            result = reversal(
                home,
                dict(
                    context,
                    type=action,
                    id="cancel:" + ref["uid"],
                    state="ARCHIVE_CONFIRMED",
                ),
            )
        with transaction(home) as db:
            prior = db.execute(
                "select result from reversals where original=?", (ref["uid"],)
            ).fetchone()
            if prior and action == "SALE":
                result = json.loads(prior[0])
                action = "CANCEL"
        report.append(
            dict(
                kind=kind,
                no=ref["no"],
                action=action,
                before=snapshot["after"],
                after=result["after"],
                returned=ret["no"] if ret else None,
            )
        )
    return report
