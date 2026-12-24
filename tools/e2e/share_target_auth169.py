"""Exercise manifest credentials and the actual text-file share target on loopback."""
import json
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from threading import Thread
from urllib.parse import urlsplit

from playwright.sync_api import sync_playwright


ROOT = Path(__file__).resolve().parents[2]
SESSION_COOKIE = 'share_test=fixture'
CHAT = b'[12/12/2026 17:30] TEST Driver: TEST Akasya 1 sefer\n[13/12/2026 17:31] TEST Driver: TEST Akasya 2 sefer\n'


class ManifestServer(ThreadingHTTPServer):
    request_queue_size = 256

    def __init__(self):
        self.manifest_credentials = []
        super().__init__(('127.0.0.1', 0), partial(ManifestHandler, directory=ROOT))


class ManifestHandler(SimpleHTTPRequestHandler):
    def log_message(self, *args):
        pass

    def do_GET(self):
        path = urlsplit(self.path).path
        if path == '/before.html':
            # Render the same manifest link with the old credentials policy.
            html = (ROOT / 'index.html').read_text()
            before = html.replace(' crossorigin="use-credentials"', '').encode()
            self.send_response(200)
            self.send_header('Content-Type', 'text/html; charset=utf-8')
            self.send_header('Content-Length', str(len(before)))
            self.end_headers()
            self.wfile.write(before)
            return
        if path == '/manifest.webmanifest':
            has_session = self.headers.get('Cookie') == SESSION_COOKIE
            self.server.manifest_credentials.append(has_session)
            if not has_session:
                self.send_error(401)
                return
        super().do_GET()


def run(server):
    base = f'http://127.0.0.1:{server.server_port}/'
    with sync_playwright() as playwright:
        browser = playwright.chromium.launch(executable_path="/usr/bin/chromium", args=["--no-sandbox"])
        context = browser.new_context(viewport={'width': 390, 'height': 844}, is_mobile=True, has_touch=True)
        context.route('**/*', lambda route: route.continue_() if route.request.url.startswith(base) else route.abort())
        context.add_init_script("localStorage.setItem('sp_role','boss')")
        context.add_cookies([{'name': 'share_test', 'value': 'fixture', 'url': base}])
        page = context.new_page()
        devtools = context.new_cdp_session(page)
        page.goto(base + 'before.html')
        previous = devtools.send('Page.getAppManifest')
        assert server.manifest_credentials and not any(server.manifest_credentials)
        assert not previous.get('data')
        print('PASS previous link omits the session and receives HTTP 401', flush=True)

        page.goto(base + 'index.html')
        current = devtools.send('Page.getAppManifest')
        assert server.manifest_credentials[-1] and not current['errors']
        manifest = json.loads(current['data'])
        target = manifest['share_target']
        assert target['method'] == 'POST' and target['enctype'] == 'multipart/form-data'
        assert 'text/plain' in target['params']['files'][0]['accept']
        print('PASS credentialed manifest preserves the text-file share target', flush=True)

        page.locator('#screen[data-view-ready="1"]').wait_for()
        # Evaluate synchronously for each poll so the check also works under CSP.
        for _ in range(150):
            if page.evaluate('!!navigator.serviceWorker.controller'):
                break
            page.wait_for_timeout(100)
        else:
            raise AssertionError('The service worker did not take control')

        page.evaluate("""action=>{
          const form=document.createElement('form');
          form.id='test-share';
          form.method='POST';
          form.enctype='multipart/form-data';
          form.action=action;
          const file=document.createElement('input');
          file.type='file';
          file.name='photos';
          form.append(file);
          document.body.append(form);
        }""", target['action'])
        page.locator('#test-share input').set_input_files({
            'name': 'whatsapp-test.txt', 'mimeType': 'text/plain', 'buffer': CHAT,
        })
        page.evaluate("document.querySelector('#test-share').submit()")
        page.wait_for_url('**index.html#/whatsapp-toplu?shared=1')
        page.locator('[data-src]').get_by_text('whatsapp-test.txt · 2 mesaj', exact=False).wait_for()
        assert page.evaluate("async()=>!(await(await import('./js/db.js')).listActive('work_records')).length")
        print('PASS actual share POST opens both messages without writing work records', flush=True)
        browser.close()


if __name__ == '__main__':
    with ManifestServer() as server:
        Thread(target=server.serve_forever, daemon=True).start()
        try:
            run(server)
        finally:
            server.shutdown()
