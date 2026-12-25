"""Only the dedicated EA601 sandbox invoice is eligible for this test."""

from ledger import transaction
from verify import verify_xml, verify_pdf
from pathlib import Path
import json


def cancel_fixture(api, home, folder, request=False):
    ref = json.loads(Path(__file__).with_name("phase3.json").read_text())["EA601"]
    uid, no = ref["uid"], ref["no"]
    verify_xml((folder / "EA601.xml").read_bytes(), uid, no, "EA601")
    verify_pdf((folder / "EA601.pdf").read_bytes(), uid, no, "EA601")

    def read():
        items = api.call(2, "GetEArchiveInvoiceStatus", UUID=[uid])["INVOICE"]
        if len(items) != 1:
            raise ValueError("Sayı")
        h = items[0]["HEADER"]
        if h["UUID"] != uid or h["INVOICE_ID"] != no:
            raise ValueError("ETTN uyuşmuyor")
        return h["STATUS"], h["STATUS_DESC"]

    state = read()
    if request and state[0] in ("120", "130"):
        with transaction(home) as db:
            db.execute(
                "CREATE TABLE IF NOT EXISTS cancel_requests(uid TEXT PRIMARY KEY)"
            )
            fresh = db.execute(
                "INSERT OR IGNORE INTO cancel_requests VALUES(?)", (uid,)
            ).rowcount
        if fresh:
            api.call(
                2,
                "CancelEArchiveInvoice",
                CancelEArsivInvoiceContent=[
                    dict(
                        FATURA_UUID=uid,
                        FATURA_ID=no,
                        IPTAL_NOTU="SAHAPRO SOLO SENTETIK TEST",
                    )
                ],
            )
            state = read()
    return state
