"""Local synthetic quote and two-site contract checks. No network outside localhost."""
import sys
from urllib.parse import urlsplit
from playwright.sync_api import sync_playwright

url = (sys.argv[1] if len(sys.argv) > 1 else "http://localhost:8841/").rstrip("/") + "/"
assert urlsplit(url).hostname in ("localhost", "127.0.0.1")
with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path="/usr/bin/chromium", args=["--no-sandbox"])
    ctx = browser.new_context(viewport={"width":360, "height":800}, timezone_id="Europe/Istanbul")
    ctx.add_init_script("localStorage.setItem('sp_role','boss'); window.testShares=[]; Object.defineProperty(navigator,'share',{value:async data=>testShares.push(data.text)})")
    ctx.route("**/*", lambda r: r.continue_() if r.request.url.startswith(url) else r.abort())
    p = ctx.new_page()
    errors = []
    p.on("pageerror",lambda e:errors.append(str(e)))
    p.goto(url+"#/teklif-hesap")
    p.wait_for_selector('[name=fuel_by]')
    setup = p.evaluate("""async()=>{
      const db=await import('./js/db.js'), {todayStr}=await import('./js/core.js'), date=todayStr();
      const {id:customer_id}=await db.saveNew('customers',{name:'TEST Teklif 181'},'TEST');
      const sites=[];
      for(const name of ['TEST A','TEST B']){
        const s=await db.saveNew('sites',{name,customer_id,deal:{basis:'Götürü',price:10000,kdv_rate:0,kdv_included:false,start_date:date,status:'Açık'}},'TEST');
        sites.push(s.id);
      }
      await db.saveCashEvent({customer_id,date,cash_type:'Müşteriden Para Alındı',cash_status:'KASAYA_TESLIM_EDILDI',payment_method:'Nakit',amount:6000});
      const snap=async()=>{const d=await db.dumpAll(); return Object.fromEntries(['customers','work_records','cash_records','cari_movements','hakedis','settlement_allocations','receivable_plans','sites'].map(k=>[k,d[k]]))};
      window.testSnapshot=snap;
      return {customer_id,sites,before:await snap()};
    }""")
    for site in setup["sites"]:
        p.evaluate("s=>location.hash='#/is-sozlesmesi/'+s",site)
        p.wait_for_selector("[data-site-collections]")
        p.wait_for_function("name=>document.body.innerText.includes(name)",arg="TEST A" if site==setup["sites"][0] else "TEST B")
        assert "Hesaplanamadı" in p.locator("[data-hero]").inner_text()
        hero=p.locator("[data-hero]").inner_text()
        assert "Kalan ≈" not in hero and "6.000,00" in hero and "Doğrulanmış eşleşme yok" in hero,hero
        p.screenshot(path="/tmp/contract181.png")
        assert p.evaluate("document.documentElement.scrollWidth<=innerWidth")
    p.goto(url+"#/teklif-hesap")
    select=lambda k,v:p.select_option("[name="+k+"]",v)
    fill=lambda k,v:p.fill("[name="+k+"]",v)
    select('customer_id',setup['customer_id'])
    create=p.locator('[data-create]')
    assert create.is_disabled() and p.locator('[data-share]').is_disabled()
    assert len(p.locator('[name=unit] option:not([value=""])').all())==6
    select('unit','Saat')
    fill('quantity','2')
    fill('extra','1000')
    assert create.is_disabled()
    select('fuel_by','company')
    assert create.is_disabled()
    fill('fuel_l','10')
    fill('fuel_price','50')
    assert create.is_enabled() and '1.800' in p.locator('[data-result]').inner_text()
    select('unit','Adet')
    assert create.is_disabled() and p.input_value('[name=fuel_l]')=='' and p.input_value('[name=extra]')==''
    select('fuel_by','customer')
    fill('extra','1000')
    assert '1.200' in p.locator('[data-result]').inner_text()
    select('margin_mode','target')
    assert '1.250' in p.locator('[data-result]').inner_text()
    fill('quantity','1.5')
    assert create.is_disabled()
    fill('quantity','2')
    p.click('[data-share]')
    shared=p.evaluate('testShares')
    assert "2.500,01" in shared[0],shared
    assert shared and 'Mazot müşteriye ait' in shared[0] and 'adet' in shared[0] and 'Mazot dahil' not in shared[0],shared
    assert p.evaluate("document.documentElement.scrollWidth<=innerWidth")
    p.locator('[data-result]').evaluate('(e)=>e.scrollIntoView({block:"center"})')
    p.screenshot(path='/tmp/quote181.png')
    create.click()
    p.wait_for_url("**/#/teklif/*")
    items=p.evaluate("async()=>(await import('./js/db.js')).getAll('quotes')")
    assert len(items)==1 and items[0]['status']=='Taslak' and items[0]['fuel_terms']=='Mazot müşteriye ait'
    assert items[0]['items'][0]['unit']=='Adet' and items[0]['items'][0]['quantity']==2
    assert p.evaluate("testSnapshot()")==setup["before"]
    assert not errors,errors
    print('PASS mobile two-site preview, quote gates, margin, WhatsApp mock, draft and unchanged ledgers')
    browser.close()
