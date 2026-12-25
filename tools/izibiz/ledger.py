"""One account-wide test registry, independent of the checkout and browser."""

from pathlib import Path
import sqlite3, uuid, json, datetime, os
from contextlib import contextmanager, closing
from zoneinfo import ZoneInfo

HOME = Path.home() / ".sahapro-solo" / "izibiz-sandbox"


@contextmanager
def transaction(home):
    home.mkdir(mode=0o700, parents=True, exist_ok=True)
    with closing(sqlite3.connect(home / "registry.db", timeout=15)) as db:
        db.execute("PRAGMA synchronous=FULL")
        db.execute("BEGIN IMMEDIATE")
        db.execute("""CREATE TABLE IF NOT EXISTS bills(
          claim TEXT PRIMARY KEY, uid TEXT UNIQUE NOT NULL, no TEXT UNIQUE NOT NULL,
          day TEXT NOT NULL, payload TEXT NOT NULL, receipt TEXT, snapshot TEXT)""")
        db.execute(
            "CREATE TABLE IF NOT EXISTS jobs(job TEXT PRIMARY KEY,claim TEXT NOT NULL)"
        )
        db.execute(
            "CREATE TABLE IF NOT EXISTS journal(id TEXT PRIMARY KEY,claim TEXT NOT NULL,amount INTEGER NOT NULL,kind TEXT NOT NULL,customer TEXT NOT NULL)"
        )
        yield db
        db.commit()


def reserve(home, kind, data, send, legacy=None):
    key = data["id"]
    jobs = data["workIds"]
    if not jobs or len(jobs) != len(data["lines"]) or any(not j for j in jobs):
        raise ValueError("Kaynak iş yok")
    payload = json.dumps([kind, data], sort_keys=True)
    with transaction(home) as db:
        row = db.execute(
            "SELECT uid,no,day,payload FROM bills WHERE claim=?", (key,)
        ).fetchone()
        if row:
            linked = [
                r[0]
                for r in db.execute(
                    "SELECT job FROM jobs WHERE claim=? ORDER BY rowid", (key,)
                )
            ]
            if jobs != linked:
                raise ValueError("Bağlı işler farklı")
            previous = json.loads(row[3])
            if "workIds" not in previous[1] and [
                previous[0],
                dict(previous[1], workIds=linked),
            ] == [kind, data]:
                db.execute("UPDATE bills SET payload=? WHERE claim=?", (payload, key))
            elif row[3] != payload:
                raise ValueError("Hakediş içeriği farklı")
            if legacy and (legacy["uid"], legacy["no"]) != row[:2]:
                raise ValueError("Çakışan hakediş")
            return (*row[:3], False)
        if not send and not legacy:
            raise ValueError("Test kaydı yok")
        day = datetime.datetime.now(ZoneInfo("Europe/Istanbul")).date().isoformat()
        uid = str(uuid.uuid4())
        prefix = "SAT" if kind.startswith("EA") else "SFT"
        no = prefix + day[:4] + str(int(uuid.UUID(uid)) % 900000000 + 100000000)
        if legacy:
            uid, no, day = legacy["uid"], legacy["no"], legacy["date"]
            if (
                str(uuid.UUID(uid)) != uid
                or not no.startswith(prefix)
                or len(no) != 16
                or not no[3:].isdigit()
            ):
                raise ValueError("Eski belge")
        db.execute(
            "INSERT INTO bills VALUES(?,?,?,?,?,NULL,NULL)",
            (key, uid, no, day, payload),
        )
        for job in jobs:
            db.execute("INSERT INTO jobs VALUES(?,?)", (job, key))
        db.execute(
            "INSERT INTO journal VALUES(?,?,?,?,?)",
            ("h:" + key, key, data["total"], "Hakedis", "demo-" + kind),
        )
        return uid, no, day, not legacy


def post(home, kind, data, receipt):
    import subprocess

    key = data["id"]
    encoded = json.dumps(receipt, sort_keys=True)
    with transaction(home) as db:
        row = db.execute(
            "SELECT uid,no,day,payload,receipt,snapshot FROM bills WHERE claim=?",
            (key,),
        ).fetchone()
        if (
            not row
            or row[:3] != (receipt["uid"], receipt["no"], receipt["day"])
            or json.loads(row[3]) != [kind, data]
        ):
            raise ValueError("Kayıt eşleşmedi")
        if row[4] and row[4] != encoded:
            old = json.loads(row[4])
            if not (
                old["state"] == "120 RAPORLANACAK"
                and dict(old, state="130 RAPORLANDI") == receipt
            ):
                raise ValueError("Değişen belge")
            db.execute("UPDATE bills SET receipt=? WHERE claim=?", (encoded, key))
        if row[4]:
            snapshot = json.loads(row[5])
            # Upgrade early test snapshots without creating a second posting.
            for work in snapshot["data"]["work_records"]:
                work.setdefault("invoice_doc_id", "sandbox:" + receipt["uid"])
                work.setdefault("invoice_date", receipt["day"])
            for doc in snapshot["data"]["documents"]:
                doc.setdefault("owner_type", "customer")
                doc.setdefault("owner_id", receipt["customer"])
                doc.setdefault("title", "Fatura")
            if snapshot != json.loads(row[5]):
                db.execute(
                    "UPDATE bills SET snapshot=? WHERE claim=?",
                    (json.dumps(snapshot), key),
                )
        else:
            snapshot = json.loads(
                subprocess.check_output(
                    ["node", Path(__file__).with_name("post.mjs")],
                    input=json.dumps(dict(kind=kind, receipt=receipt)).encode(),
                )
            )
            if receipt["withheld"]:
                db.execute(
                    "INSERT INTO journal VALUES(?,?,?,?,?)",
                    (
                        "tev:" + key,
                        key,
                        -receipt["withheld"],
                        "Duzeltme",
                        receipt["customer"],
                    ),
                )
            db.execute(
                "UPDATE bills SET receipt=?,snapshot=? WHERE claim=?",
                (encoded, json.dumps(snapshot), key),
            )
        rows = db.execute(
            "SELECT kind,amount,customer FROM journal WHERE claim=? AND kind IN ('Hakedis','Duzeltme') ORDER BY kind",
            (key,),
        ).fetchall()
        expected = sorted(
            (m["type"], round(m["amount"] * 100), m["customer_id"])
            for m in snapshot["data"]["cari_movements"]
        )
        if rows != expected or snapshot["after"] != receipt["payable"]:
            raise ValueError("Cari teyidi başarısız")
        return snapshot
