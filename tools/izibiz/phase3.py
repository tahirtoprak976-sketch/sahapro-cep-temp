"""Read-only provider checks by pinned sandbox identifiers. No credentials in output."""

from reconcile import *
from client import API
from verify import status, download
from cancel import cancel_fixture
from getpass import getpass
import sys


def refresh(api, folder):
    for key, ref in MORE.items():
        kind = key.removeprefix("R")
        if key == "EA601":
            continue
        state = status(api, kind, ref["uid"], ref["no"])
        if state not in ("SEND - SUCCEED", "RECEIVE - SUCCEED"):
            raise ValueError("Gönderim tamamlanmadı")
        original = BASE[kind] if key.startswith("R") else None
        xml = download(api, kind, ref["uid"], "XML")
        verify_xml(xml, ref["uid"], ref["no"], kind, original)
        pdf = download(api, kind, ref["uid"], "PDF")
        verify_pdf(pdf, ref["uid"], ref["no"], kind, original)
        (folder / (key + ".xml")).write_bytes(xml)
        (folder / (key + ".pdf")).write_bytes(pdf)
        print(key, "XML PDF OK")


def confirm_cancel(api, folder):
    code, description = cancel_fixture(api, HOME / "phase3" / "standard", folder)
    if code != "201" or description != "İPTAL":
        raise ValueError("İptal teyit edilmedi")
    proof = dict(MORE["EA601"], status=code, description=description)
    (folder / "EA601.cancel.json").write_text(json.dumps(proof, ensure_ascii=False))
    print("EA601", code, description)


def replay_all(folder, home):
    proof = json.loads((folder / "EA601.cancel.json").read_text())
    if proof != dict(MORE["EA601"], status="201", description="İPTAL"):
        raise ValueError("İptal belgesi uyuşmuyor")
    rows = reconcile(home, folder, True)
    if rows != reconcile(home, folder, True):
        raise ValueError("İkinci kayıt farklı")
    with transaction(home) as db:
        if db.execute("pragma integrity_check").fetchone() != ("ok",):
            raise ValueError("SQLite")
        if db.execute("select sum(amount) from journal").fetchone()[0] != sum(
            row["after"] for row in rows
        ):
            raise ValueError("Cari farkı")
    (folder / "phase3.result.json").write_text(json.dumps(rows, indent=2))
    print("Verified", len(rows), "claims", sum(row["after"] for row in rows), "kurus")


if __name__ == "__main__":
    if "--refresh" in sys.argv or "--check-cancel" in sys.argv:
        a = API(
            sys.stdin.readline().strip()
            if "--stdin" in sys.argv
            else getpass("İZİBİZ TEST ")
        )
        try:
            confirm_cancel(a, FILES)
            if "--refresh" in sys.argv:
                refresh(a, FILES)
        finally:
            a.call(0, "Logout")
    replay_all(FILES, HOME / "phase3-verified")
