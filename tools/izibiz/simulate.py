"""Only an operator-side synthetic portal simulator. No provider calls."""

import argparse
from datetime import datetime
from zoneinfo import ZoneInfo
from ledger import transaction
from workflow import process_external
from hub import check
from pathlib import Path


def decide(home, request, decision):
    check(home)
    with transaction(home) as db:
        row = db.execute(
            "SELECT a.original,b.no,b.snapshot FROM approval a JOIN bills b ON a.original=b.uid WHERE a.request=?",
            (request,),
        ).fetchone()
        if not row:
            raise ValueError("Bilinmeyen talep")
        import json

        s = json.loads(row[2])
    return process_external(
        home,
        dict(
            request=request,
            uid=row[0],
            no=row[1],
            amount=s["after"],
            customer=s["data"]["documents"][0]["customer_id"],
            actor="portal-simulator",
            reference="demo-" + request,
            status=decision,
            source="SIMULATED_PORTAL",
            time=datetime.now(ZoneInfo("Europe/Istanbul")).isoformat(),
        ),
    )


if __name__ == "__main__":
    p = argparse.ArgumentParser()
    p.add_argument("root", type=Path)
    p.add_argument("request")
    p.add_argument("decision", choices=["APPROVED", "REJECTED"])
    args = p.parse_args()
    print("SIMULATED", decide(args.root, args.request, args.decision))
