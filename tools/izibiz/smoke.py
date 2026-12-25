"""Offline installation check with an ephemeral loopback service and disposable DB."""

import sys, tempfile, subprocess, json, shutil
from pathlib import Path
import requests
from hub import backup, check
from workflow import summary
from simulate import decide
from unittest.mock import patch
from datetime import datetime


def main(root):
    check(root)
    with tempfile.TemporaryDirectory() as tmp:
        folder = Path(tmp) / "copy"
        folder.mkdir(mode=0o700)
        for n in ["cert.pem", "key.pem", "mode", "devices.json"]:
            shutil.copy(root / n, folder / n)
        (folder / "address").write_text("127.0.0.1")
        db = backup(root)
        shutil.copy(db, folder / "registry.db")
        check(folder)
        if summary(folder) != summary(root):
            raise ValueError("Yedek uyuşmazlığı")
        keys = json.loads((folder / "devices.json").read_text())
        proc = subprocess.Popen(
            [
                sys.executable,
                str(Path(__file__).with_name("hub.py")),
                "serve",
                str(folder),
                "--port",
                "0",
            ],
            stdout=subprocess.PIPE,
            text=True,
        )
        try:
            port = int(proc.stdout.readline().split()[-1])

            def call(path, device, payload):
                r = requests.post(
                    "https://127.0.0.1:" + str(port) + "/test/" + path,
                    json=payload,
                    headers={
                        "X-Device": device,
                        "Authorization": "Bearer " + keys[device],
                    },
                    verify=str(folder / "cert.pem"),
                    timeout=6,
                )
                r.raise_for_status()
                return r.json()

            if not call("health", "phone", {})["ready"]:
                raise ValueError("Merkez")
            if call("status", "tablet", {}) != summary(folder):
                raise ValueError("Durum")
            if call("issue", "phone", {"kind": "EF3"})["first"]:
                raise ValueError("Tekrar")
            print(
                "TLS • health • tablet • phone • existing receipt • backup restore OK"
            )
        finally:
            proc.terminate()
            proc.wait(timeout=10)


if __name__ == "__main__":
    main(Path(sys.argv[1]))
