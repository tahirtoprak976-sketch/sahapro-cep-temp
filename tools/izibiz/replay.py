"""Offline replay of the five verified sandbox downloads, including a second import."""

from pathlib import Path
from tempfile import TemporaryDirectory
from run import run
from ledger import transaction
import json, shutil


class Replay:
    def __init__(self, kind, root):
        self.kind = kind
        self.path = root
        self.expected = json.loads((root / (kind + ".result.json")).read_text())

    def check(self, vkn):
        return self.kind[:2]

    def call(self, index, op, **kw):
        no = self.expected["no"]
        uid = self.expected["uid"]
        if op == "GetInvoiceStatus":
            return dict(INVOICE_STATUS=dict(UUID=uid, ID=no, STATUS="SEND - SUCCEED"))
        if op == "GetEArchiveInvoiceStatus":
            return dict(
                INVOICE=[
                    dict(
                        HEADER=dict(
                            UUID=uid, INVOICE_ID=no, STATUS=self.expected["state"][:3]
                        )
                    )
                ]
            )
        if op == "GetInvoiceWithType":
            fmt = kw["INVOICE_SEARCH_KEY"]["TYPE"]
        elif op == "ReadFromArchive":
            fmt = "XML"
        elif op == "GetEArchiveInvoiceList":
            fmt = "PDF"
        else:
            raise AssertionError(op)
        raw = {"_value_1": (self.path / (self.kind + "." + fmt.lower())).read_bytes()}
        if op == "ReadFromArchive":
            return dict(INVOICE=[raw])
        return dict(
            INVOICE=[
                dict(
                    UUID=uid,
                    CONTENT=raw,
                    HEADER=dict(UUID=uid, STATUS="SEND - SUCCEED"),
                )
            ]
        )


def replay():
    root = Path(__file__).parent / "solo-test-state"
    refs = json.loads(Path(__file__).with_name("fixtures.json").read_text())
    with TemporaryDirectory() as tmp:
        for round_id in range(2):
            folder = Path(tmp) / str(round_id)
            folder.mkdir()
            for kind, ref in refs.items():
                if not round_id:
                    (folder / (kind + ".json")).write_text(json.dumps(ref))
                api = Replay(kind, root)
                run(api, kind, folder, True, Path(tmp))
                assert (
                    json.loads((folder / (kind + ".result.json")).read_text())
                    == api.expected
                )
        with transaction(Path(tmp)) as db:
            assert db.execute(
                "SELECT count(*),sum(amount) FROM journal"
            ).fetchone() == (7, 14660000)
            assert db.execute("SELECT count(*) FROM jobs").fetchone()[0] == 8
            for (snapshot,) in db.execute("SELECT snapshot FROM bills"):
                d = json.loads(snapshot)["data"]
                assert len(d["documents"]) == 1
                assert all(
                    w["invoice_doc_id"] == d["documents"][0]["id"]
                    for w in d["work_records"]
                )
        print("Replay OK")


if __name__ == "__main__":
    replay()
