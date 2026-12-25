from pathlib import Path
from http.server import ThreadingHTTPServer, SimpleHTTPRequestHandler
from threading import Thread
from playwright.sync_api import sync_playwright
import os


def main():
    os.chdir(Path(__file__).resolve().parents[2])
    server = ThreadingHTTPServer(("127.0.0.1", 0), SimpleHTTPRequestHandler)
    Thread(target=server.serve_forever, daemon=True).start()
    with sync_playwright() as p:
        b = p.chromium.launch(executable_path=os.getenv("SOLO_CHROMIUM"))
        for width in [360, 1280]:
            page = b.new_page(viewport={"width": width, "height": 800})
            page.goto(
                "http://127.0.0.1:"
                + str(server.server_port)
                + "/tools/izibiz/fixture.html"
            )
            page.evaluate("""async()=>{document.body.innerHTML='<main></main>';
            const {screen}=await import('/js/invoice-ui.js');
            await screen({root:document.querySelector('main'),parts:['fatura','izibiz-test'],
              db:{dumpAll(){throw Error('Forbidden')}}});}""")
            cards = page.locator("[data-claims] section")
            assert cards.count() == 5
            for card in cards.all():
                card.locator("button").click()
                card.locator("a").first.wait_for(timeout=2500)
                assert card.locator("a").count() == 2
                assert "Test cari alacağı" in card.inner_text()
                if "Tevkifat" in card.inner_text():
                    assert "23.200" in card.locator("[role=status]").inner_text()
            print(width, "OK")
        b.close()
    server.shutdown()


if __name__ == "__main__":
    main()
