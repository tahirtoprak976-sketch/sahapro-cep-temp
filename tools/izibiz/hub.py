"""Sandbox-only local center. This entry point does not have a provider password or a send path."""

import argparse, os, json, ssl, secrets, sqlite3, subprocess, sys, tempfile
from pathlib import Path
from contextlib import closing
from datetime import datetime
from zoneinfo import ZoneInfo
from workflow import summary, expire, request_cancel
from center import server
from reconcile import BASE, MORE
from ledger import transaction
from phase4 import load_test_set


class Hub:
    def __init__(self, home):
        self.home = home

    def issue(self, kind):
        ref = {**BASE, **MORE}[kind]
        row = next((r for r in summary(self.home) if r["kind"] == kind), None)
        if not row:
            raise ValueError()
        return dict(
            uid=ref["uid"],
            no=row["no"],
            first=False,
            state=row["action"],
            approval=row["approval"],
        )

    def command(self, path, data, actor):
        now = datetime.now(ZoneInfo("Europe/Istanbul")).isoformat()
        expire(self.home, now)
        if path == "/test/health" and not data:
            return dict(mode="SYNTHETIC", ready=len(summary(self.home)) == 12)
        if path == "/test/status" and not data:
            return summary(self.home)
        if path == "/test/request-cancel" and set(data) == {"kind"}:
            ref = {**BASE, **MORE}[data["kind"]]
            return dict(
                request=request_cancel(
                    self.home, ref["uid"], actor, ref["date"] + "T10:00:00+03:00", now
                ),
                state="PENDING",
            )
        raise ValueError()


def private_bind(address):
    from ipaddress import ip_address, ip_network

    host = ip_address(address)
    if host.version != 4 or not any(
        host in ip_network(n)
        for n in ("127.0.0.1/32", "10.0.0.0/8", "172.16.0.0/12", "192.168.0.0/16")
    ):
        raise ValueError("Özel test adresi gerekli")
    return str(host)


def init(root, bind="127.0.0.1"):
    bind = private_bind(bind)
    root.mkdir(mode=0o700, parents=True, exist_ok=True)
    if any(root.iterdir()):
        raise ValueError("Boş kurulum dizini gerekli")
    subprocess.run(
        [
            "openssl",
            "req",
            "-x509",
            "-newkey",
            "rsa:3072",
            "-nodes",
            "-days",
            "30",
            "-keyout",
            str(root / "key.pem"),
            "-out",
            str(root / "cert.pem"),
            "-subj",
            "/CN=SOLO-test",
            "-addext",
            "subjectAltName=IP:127.0.0.1,DNS:localhost"
            + (",IP:" + bind if bind != "127.0.0.1" else ""),
        ],
        check=True,
        stderr=subprocess.DEVNULL,
    )
    (root / "devices.json").write_text(
        json.dumps({d: secrets.token_urlsafe(40) for d in ("phone", "tablet")})
    )
    (root / "devices.json").chmod(0o600)
    (root / "address").write_text(bind)
    load_test_set(root)
    (root / "mode").write_text("SYNTHETIC-4")


def check(root):
    if (root / "mode").read_text() != "SYNTHETIC-4":
        raise ValueError("Test merkezi gerekli")
    if any((root / f).stat().st_mode & 0o077 for f in ["key.pem", "devices.json"]):
        raise ValueError("Dosya izni")
    with transaction(root) as db:
        if db.execute("PRAGMA integrity_check").fetchone() != ("ok",):
            raise ValueError("Veritabanı")
    if len(summary(root)) != 12:
        raise ValueError("Test belgeleri eksik")
    ctx = ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER)
    ctx.minimum_version = ssl.TLSVersion.TLSv1_2
    ctx.load_cert_chain(root / "cert.pem", root / "key.pem")
    return ctx


def backup(root):
    name = root / ("backup-" + secrets.token_hex(8) + ".db")
    name.touch(mode=0o600,exist_ok=False)
    with closing(sqlite3.connect(root / "registry.db")) as src, closing(
        sqlite3.connect(name)
    ) as dst:
        src.backup(dst)
        if dst.execute("PRAGMA integrity_check").fetchone() != ("ok",):
            raise ValueError("Yedek")
    return name


if __name__ == "__main__":
    os.umask(0o077)
    p = argparse.ArgumentParser()
    p.add_argument("command", choices=["init", "check", "backup", "serve"])
    p.add_argument("root", type=Path)
    p.add_argument("--port", type=int, default=8443)
    p.add_argument("--bind", default="127.0.0.1")
    args = p.parse_args()
    if args.command == "init":
        init(args.root, args.bind)
    ctx = check(args.root)
    if args.command == "backup":
        print(backup(args.root))
    if args.command == "serve":
        with server(
            Hub(args.root),
            json.loads((args.root / "devices.json").read_text()),
            (private_bind((args.root / "address").read_text()), args.port),
            ctx,
        ) as svc:
            print("SYNTHETIC", svc.server_port, flush=True)
            svc.serve_forever()
    else:
        print("SYNTHETIC OK")
