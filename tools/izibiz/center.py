"""Test-only coordinator. Allowlisted synthetic claims are rebuilt at the center."""

import json, ssl, secrets, sqlite3, threading
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import urlsplit
import requests
from ledger import reserve, transaction
from bill import example, build, submit, code_for
from client import PERSON, VKN


class Center:
    def __init__(self, home, api, allowed, known=None):
        self.home = home
        self.api = api
        self.claims = {k: example(k) for k in allowed}
        self.known = known or {}
        self.guard = threading.Lock()

    def issue(self, kind):
        data = self.claims[kind]
        uid, no, date, new = reserve(self.home, kind, data, True, self.known.get(kind))
        with transaction(self.home) as db:
            db.execute(
                "CREATE TABLE IF NOT EXISTS dispatch(uid TEXT PRIMARY KEY,result TEXT)"
            )
        if new:
            with self.guard:
                if self.api.check(PERSON if kind.startswith("EA") else VKN) != kind[:2]:
                    raise ValueError("Mükellef")
                xml = build(kind, data, uid, no, date)
                result = submit(self.api, kind, uid, xml)
                if result.get("INVOICE_ID") != no:
                    raise ValueError("Numara")
                with transaction(self.home) as db:
                    db.execute("INSERT INTO dispatch VALUES(?,?)", (uid, "SUBMITTED"))
        with transaction(self.home) as db:
            row = db.execute(
                "SELECT result FROM dispatch WHERE uid=?", (uid,)
            ).fetchone()
        return dict(uid=uid, no=no, first=new, state=row[0] if row else "CHECK_STATUS")


def server(center, keys, addr=("127.0.0.1", 0), tls=None):
    if not tls and addr[0] != "127.0.0.1":
        raise ValueError("TLS gerekli")
    if (
        not keys
        or len(set(keys.values())) != len(keys)
        or any(len(v) < 32 for v in keys.values())
    ):
        raise ValueError("Ayrı cihaz anahtarları gerekli")

    class Handler(BaseHTTPRequestHandler):
        def log_message(self, *args):
            pass

        def do_POST(self):
            key = keys.get(self.headers.get("X-Device"))
            if not key or not secrets.compare_digest(
                "Bearer " + key, self.headers.get("Authorization", "")
            ):
                return self.send_error(403)
            if self.path != "/test/issue" and not (
                self.path in ("/test/health", "/test/status", "/test/request-cancel")
                and hasattr(center, "command")
            ):
                return self.send_error(404)
            try:
                n = int(self.headers["Content-Length"])
                if not 0 < n <= 128:
                    raise ValueError()
                data = json.loads(self.rfile.read(n))
                if not isinstance(data, dict):
                    raise ValueError()
                if self.path != "/test/issue":
                    out = center.command(self.path, data, self.headers["X-Device"])
                elif set(data) != {"kind"}:
                    raise ValueError()
                else:
                    out = center.issue(data["kind"])
            except (KeyError, TypeError, ValueError, sqlite3.IntegrityError):
                return self.send_error(409)
            except Exception:
                return self.send_error(503)
            raw = json.dumps(out).encode()
            self.send_response(200)
            self.send_header("Content-Type", "application/json")
            self.send_header("Content-Length", str(len(raw)))
            self.end_headers()
            self.wfile.write(raw)

    class Pool(ThreadingHTTPServer):
        request_queue_size = 64

    svc = Pool(addr, Handler)
    if tls:
        svc.socket = tls.wrap_socket(svc.socket, server_side=True)
    return svc


def request_issue(url, device, key, kind, ca=True):
    u = urlsplit(url)
    if (
        not ca
        or u.username
        or u.password
        or u.path
        or u.query
        or u.fragment
        or not u.hostname
        or not (
            u.scheme == "https" or (u.scheme == "http" and u.hostname == "127.0.0.1")
        )
    ):
        raise ValueError("Merkez bağlantısı")
    r = requests.post(
        url + "/test/issue",
        headers={"X-Device": device, "Authorization": "Bearer " + key},
        json={"kind": kind},
        timeout=45,
        allow_redirects=False,
        verify=ca,
    )
    if r.status_code != 200:
        raise ConnectionError(r.status_code)
    return r.json()


def serve_test(addr, cert, key, device_keys, api):
    """Provision a single private test coordinator, never a per-device issuing DB."""
    from ledger import HOME
    from reconcile import BASE, MORE

    known = {k: v for k, v in {**BASE, **MORE}.items() if not k.startswith("R")}
    tls = ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER)
    tls.minimum_version = ssl.TLSVersion.TLSv1_2
    tls.load_cert_chain(cert, key)
    service = server(
        Center(HOME / "phase3-verified", api, known.keys(), known),
        device_keys,
        addr,
        tls,
    )
    try:
        service.serve_forever()
    finally:
        service.server_close()
