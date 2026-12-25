import sys, json
from ledger import reserve, HOME, post
from zoneinfo import ZoneInfo
from pathlib import Path
from client import API, PERSON, VKN, Fault
from verify import status, download, verify_pdf, verify_xml
from bill import example, build, submit


def run(api, kind, folder, send, home=None):
    data = example(kind)
    if api.check(VKN if not kind.startswith("EA") else PERSON) != (
        "EA" if kind.startswith("EA") else "EF"
    ):
        raise ValueError("Alıcı")
    (folder / (kind + ".result.json")).unlink(missing_ok=True)
    path = folder / (kind + ".json")
    legacy = json.loads(path.read_text()) if path.exists() else None
    if home == HOME:
        known = json.loads(Path(__file__).with_name("fixtures.json").read_text())[kind]
        if legacy and legacy != known:
            raise ValueError("Test referansı farklı")
        legacy = known
    uid, no, date, fresh = reserve(home or folder, kind, data, send, legacy)
    if fresh:
        xml = build(kind, data, uid, no, date)
        result = submit(api, kind, uid, xml)
        if result.get("INVOICE_ID") != no:
            raise ValueError("Yanıt numarası")
    state = status(api, kind, uid, no)
    print(kind, no, uid, state)
    if state not in (
        ("SEND - SUCCEED", "RECEIVE - SUCCEED")
        if not kind.startswith("EA")
        else ("120", "130")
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
    cut = data.get("tax", {}).get("withheld", 0)
    receipt = dict(
        claim=data["id"],
        customer="demo-" + kind,
        uid=uid,
        no=no,
        day=date,
        xmlVerified=True,
        pdfVerified=True,
        gross=data["total"],
        withheld=cut,
        payable=data["total"] - cut,
        state=(
            ("130 RAPORLANDI" if state == "130" else "120 RAPORLANACAK")
            if kind.startswith("EA")
            else "SEND - SUCCEED"
        ),
    )
    snapshot = post(home or folder, kind, data, receipt)
    print(kind, "Cari", snapshot["before"], snapshot["after"])
    report = dict(
        withheld=cut,
        balance=snapshot["after"],
        id=data["id"],
        total=data["total"],
        no=no,
        uid=uid,
        state=(
            "SEND - SUCCEED"
            if not kind.startswith("EA")
            else ("130 RAPORLANDI" if state == "130" else "120 RAPORLANACAK")
        ),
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
        for kind in (
            ["EFT", "EAT"]
            if "--withholding" in sys.argv
            else ["EF", "EA", "EF3", "EFT", "EAT"]
        ):
            try:
                run(api, kind, folder, "--send" in sys.argv, HOME)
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
