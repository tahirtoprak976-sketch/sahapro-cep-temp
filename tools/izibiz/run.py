import sys, datetime, os, uuid, json
from zoneinfo import ZoneInfo
from pathlib import Path
from client import API, PERSON, VKN, Fault
from verify import status, download, verify_pdf, verify_xml
from bill import example, build, submit


def run(api, kind, folder, send):
    data = example(kind)
    if api.check(VKN if kind != "EA" else PERSON) != ("EA" if kind == "EA" else "EF"):
        raise ValueError("Alıcı")
    (folder / (kind + ".result.json")).unlink(missing_ok=True)
    path = folder / (kind + ".json")
    if not path.exists():
        if not send:
            raise ValueError("Test kaydı yok")
        date = datetime.datetime.now(ZoneInfo("Europe/Istanbul")).date().isoformat()
        uid = str(uuid.uuid4())
        no = (
            ("SFT" if kind != "EA" else "SAT")
            + date[:4]
            + str(int(uuid.UUID(uid)) % 900000000 + 100000000)
        )
        xml = build(kind, data, uid, no, date)
        with path.open("x") as f:
            json.dump(dict(uid=uid, no=no, date=date), f)
            f.flush()
            os.fsync(f.fileno())
        result = submit(api, kind, uid, xml)
        if result.get("INVOICE_ID") != no:
            raise ValueError("Yanıt numarası")
    record = json.loads(path.read_text())
    uid, no = record["uid"], record["no"]
    if str(uuid.UUID(uid)) != uid or not no.startswith(
        "SFT" if kind != "EA" else "SAT"
    ):
        raise ValueError("Kimlik")
    state = status(api, kind, uid, no)
    print(kind, no, uid, state)
    if state not in (
        ("SEND - SUCCEED", "RECEIVE - SUCCEED") if kind != "EA" else ("120",)
    ):
        raise ValueError("Durum inceleme gerekli")
    xml = download(api, kind, uid, "XML")
    verify_xml(xml, uid, no, kind)
    (folder / (kind + ".xml")).write_bytes(xml)
    print(kind, "XML OK")
    pdf = download(api, kind, uid, "PDF")
    verify_pdf(pdf, uid, no, kind)
    (folder / (kind + ".pdf")).write_bytes(pdf)
    print(kind, "PDF OK")
    report = dict(
        id=data["id"],
        total=data["total"],
        no=no,
        uid=uid,
        state="SEND - SUCCEED" if kind != "EA" else "120 RAPORLANACAK",
    )
    (folder / (kind + ".result.json")).write_text(json.dumps(report))


def main():
    folder = Path(__file__).resolve().parent / "solo-test-state"
    folder.mkdir(mode=0o700, exist_ok=True)
    from getpass import getpass

    api = API(
        sys.stdin.readline().strip() if "--stdin" in sys.argv else getpass("TEST: ")
    )
    failed = False
    try:
        for kind in ["EF", "EA", "EF3"]:
            try:
                run(api, kind, folder, "--send" in sys.argv)
            except Exception as e:
                print(
                    kind,
                    str(e) if isinstance(e, ValueError) else "",
                    type(e).__name__,
                    "Kontrol gerekli. Otomatik tekrar yok.",
                )
                failed = True
    finally:
        api.call(0, "Logout")
    return int(failed)


if __name__ == "__main__":
    try:
        sys.exit(main())
    except Exception as e:
        print("Test bağlantısı:", type(e).__name__)
        sys.exit(1)
