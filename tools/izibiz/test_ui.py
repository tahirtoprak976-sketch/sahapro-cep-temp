from pathlib import Path
from http.server import ThreadingHTTPServer, SimpleHTTPRequestHandler
from threading import Thread

import os


def main():
    from playwright.sync_api import sync_playwright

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
            assert cards.count() == 12
            for card in cards.all():
                card.locator("button").click()
                card.locator("a").first.wait_for(timeout=2500)
                text = card.inner_text()
                assert "Test cari alacağı" in text
                assert card.locator("a").count() == (4 if "iade" in text else 2)
                if "İptal" in text:
                    assert "24.000" in card.locator("[role=status]").inner_text()
                if "tam iade" in text.lower():
                    assert "0,00" in card.locator("[role=status]").inner_text()
            assert page.get_by_text("İptal · hakediş", exact=False).count() == 2
            assert page.get_by_text("Kısmi iade ·", exact=False).count() == 2
            assert page.get_by_text("Simüle edilmiş dış onay", exact=False).count() == 1
            assert (
                "27.600"
                in page.locator("[role=status]").filter(has_text="13.800").inner_text()
            )
            print(width, "OK")
        b.close()
    server.shutdown()


if __name__ == "__main__":
    main()
