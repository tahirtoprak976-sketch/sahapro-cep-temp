"""Real Chromium, local TEST WhatsApp file and explicit acknowledgement."""
import sys
from urllib.parse import urlparse

from playwright.sync_api import sync_playwright

base = (sys.argv[1] if len(sys.argv) > 1 else "http://127.0.0.1:8841/").rstrip("/") + "/"
assert urlparse(base).hostname in {"localhost", "127.0.0.1"}

with sync_playwright() as playwright:
    browser = playwright.chromium.launch(executable_path="/usr/bin/chromium")
    context = browser.new_context(viewport={"width": 390, "height": 844})
    context.add_init_script("localStorage.setItem('sp_role','boss')")
    page = context.new_page()
    errors = []
    page.on("pageerror", lambda error: errors.append(str(error)))
    context.route("https://generativelanguage.googleapis.com/**", lambda route: route.abort())
    page.goto(base + "index.html#/daha")
    page.wait_for_selector('#screen[data-view-ready="1"]')
    page.wait_for_function("()=>!!navigator.serviceWorker.controller")
    date = page.evaluate("""async()=>{
      const db=await import('./js/db.js'),{todayStr}=await import('./js/core.js');
      const driver=await db.saveNew('personnel',{name:'TEST Operatör'},'TEST');
      await db.saveNew('vehicles',{name:'TEST Manitou',type:'Manitou',assignee_id:driver.id},'TEST');
      await db.saveNew('customers',{name:'TEST Merkez'},'TEST');
      await db.saveNew('price_book',{unit:'Saat',price:100,kdv_rate:20,active:true},'TEST');
      return todayStr();
    }""")
    snapshot = """async()=>{const d=await import('./js/db.js');return {
      data:await d.dumpAll(), done:await d.metaGet('wa_bulk_done')
    }}"""
    before = page.evaluate(snapshot)
    day = ".".join(reversed(date.split("-")))
    source = (f"[{day} 09:00] TEST Operatör: TEST Merkez TEST Manitou 2 saat çalıştı\n"
              f"[{day} 09:30] TEST Ekip: [SAHAPRO-EKIP-BILGI]\n"
              "Miktar: 5 Saat\n"
              f"[{day} 10:00] TEST Operatör: TEST Merkez TEST Manitou 3 saat çalıştı")
    page.goto(base + "index.html#/whatsapp-toplu")
    page.locator("[data-file]").set_input_files(
        {"name": "TEST-export.txt", "mimeType": "text/plain", "buffer": source.encode()})
    page.get_by_text("2 yeni mesaj", exact=False).wait_for()
    page.get_by_text("1 SAHAPRO Ekip bilgilendirmesi kayıt oluşturulmadan ayrıldı", exact=False).wait_for()
    page.locator("[data-go-ai]").click()
    page.wait_for_function("()=>document.querySelector('[data-msg]')?.value.includes('3 saat')")
    assert "SAHAPRO-EKIP-BILGI" not in page.locator("[data-msg]").input_value()
    page.locator("[data-ask]").click()
    page.wait_for_selector("[data-hybrid-coverage]")
    assert page.locator("[data-kind=work]").count() == 2
    assert page.evaluate(snapshot) == before
    page.locator("[data-kind=work] [data-pick]").nth(1).evaluate(
        "(el)=>{el.checked=false;el.dispatchEvent(new Event('change',{bubbles:true}));}")
    page.locator("[data-kind=work] [data-pick]").nth(0).evaluate(
        "(el)=>{el.checked=true;el.dispatchEvent(new Event('change',{bubbles:true}));}")
    page.locator("[data-save]").click()
    page.get_by_text("Toplu listeye dön", exact=True).wait_for()
    after = page.evaluate(snapshot)
    assert after["done"] == before["done"]
    assert [row["quantity"] for row in after["data"]["work_records"]] == [2]
    page.get_by_text("Toplu listeye dön", exact=True).click()
    page.get_by_text("2 yeni mesaj", exact=False).wait_for()
    page.get_by_text("1 SAHAPRO Ekip bilgilendirmesi kayıt oluşturulmadan ayrıldı", exact=False).wait_for()
    page.locator("[data-skip]").click()
    page.locator('.sheet [data-x="0"]').click()
    assert page.evaluate(snapshot) == after
    page.locator("[data-skip]").click()
    page.locator('.sheet [data-x="1"]').click()
    page.get_by_text("Yeni mesaj yok", exact=False).wait_for()
    final = page.evaluate(snapshot)
    assert len(final["done"]) == 2 and final["data"] == after["data"]
    assert all(key.startswith("wa2:") and len(key) == 68 for key in final["done"])
    assert not errors, errors
    browser.close()

print("PASS WhatsApp: Ekip notice filtered, 2 drafts, 0 writes before approval, 1 work after partial Save, 2 sources retained until explicit completion")
