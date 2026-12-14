"""Run the 16 isolated legacy UI regressions; a printed failed check is a failure.
Start a loopback static server on 8841 first. No real model service is used.
"""
import argparse, concurrent.futures, json, os, subprocess, sys, time
from pathlib import Path
from urllib.parse import urlparse

FILES = ('bos_sonuc critic_photos denetim field_stream gorunum geri_donus is_pano '
         'research_integrity review_consistency sim ses t105 ultimate ultimate_offline '
         'yedek_matris yonetim').split()

def main():
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument('--base', default='http://localhost:8841/')
    ap.add_argument('--report', default='/tmp/solo-legacy-regressions/results.json')
    args = ap.parse_args()
    if urlparse(args.base).hostname not in ('localhost', '127.0.0.1'):
        ap.error('Only loopback TEST environments are supported')
    # Some legacy files intentionally retain their original fixed loopback port.
    if args.base.rstrip('/') != 'http://localhost:8841':
        ap.error('The full legacy suite requires http://localhost:8841/')
    root = Path(__file__).resolve().parents[1]
    report = Path(args.report).resolve(); report.parent.mkdir(parents=True, exist_ok=True)
    def run(name):
        start = time.monotonic(); log = report.parent / (name + '.log')
        cmd = [sys.executable, '-u', str(root / 'tools/e2e' / (name + '.py')),
               '7' if name == 'sim' else args.base]
        with log.open('w') as stream:
            try:
                code = subprocess.run(cmd, cwd=root, stdout=stream, stderr=subprocess.STDOUT,
                                      timeout=1200, env=os.environ.copy()).returncode
            except subprocess.TimeoutExpired:
                code = 124
        output = log.read_text()
        failed_check = '✗' in output or ('SONUÇ:' in output and ' SORUN' in output)
        return {'file': name + '.py', 'exit': code, 'failedChecks': failed_check,
                'pass': code == 0 and not failed_check,
                'seconds': round(time.monotonic() - start, 3), 'log': str(log)}
    rows = []
    with concurrent.futures.ThreadPoolExecutor(max_workers=2) as pool:
        for row in pool.map(run, FILES):
            rows.append(row); report.write_text(json.dumps(rows, indent=2) + '\n')
            print(('PASS ' if row['pass'] else 'FAIL ') + row['file'], flush=True)
            if not row['pass']:
                lines = Path(row['log']).read_text().splitlines()
                print('\n'.join(lines[-18:]), flush=True)

    return int(any(not row['pass'] for row in rows))

if __name__ == '__main__':
    raise SystemExit(main())
