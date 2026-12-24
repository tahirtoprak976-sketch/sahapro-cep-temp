"""Read-only cash scenarios with synthetic IndexedDB, no real bank or AI."""
from pathlib import Path
from urllib.parse import urlparse
import sys,uuid
from playwright.sync_api import sync_playwright

base=sys.argv[1].rstrip('/')+'/'
assert urlparse(base).hostname in ('localhost','127.0.0.1')
out=Path(sys.argv[2])
out.mkdir(parents=True,exist_ok=True)
with sync_playwright() as w:
    b=w.chromium.launch(executable_path='/usr/bin/chromium',args=['--no-sandbox'])
    c=b.new_context(viewport={'width':360,'height':820},timezone_id='Europe/Istanbul',locale='tr-TR',service_workers='block')
    c.add_init_script("localStorage.setItem('sp_role','boss')")
    external=[]
    def route(r):
        if r.request.url.startswith(base):
            r.continue_()
        else:
            external.append(r.request.url.split('?')[0])
            r.abort()
    c.route('**/*',route)
    p=c.new_page()
    errors=[]
    p.on('pageerror',lambda e:errors.append(str(e)))
    app=base+'index.html?db=TEST_cash184_'+uuid.uuid4().hex[:10]
    p.goto(app+'#/daha')
    p.wait_for_selector('#screen[data-view-ready="1"]')
    p.evaluate("""async()=>{
      const db=await import('./js/db.js'),C=await import('./js/core.js'),today=C.todayStr();
      const put=(s,row)=>db.put(s,{...C.newRecord({}),...row});
      await put('customers',{id:'c',name:'TEST Yapı'});
      await put('suppliers',{id:'s',name:'TEST Akaryakıt'});
      await put('cari_movements',{id:'m',customer_id:'c',type:'Duzeltme',date:today,amount:100500});
      await put('cari_movements',{id:'paid',customer_id:'c',type:'Tahsilat',date:today,amount:-500});
      await put('cash_records',{id:'k',customer_id:'c',cash_type:'Müşteriden Para Alındı',amount:500,date:today,cash_status:'PERSONELDE'});
      await put('payables',{id:'p',date:today,party_type:'supplier',party_id:'s',gross_total:80000,due_date:C.addDays(today,1),status:'Onaylandı'});
      await db.metaSet('collect_notes',{c:{promise_date:C.addDays(today,3),promise_amount:100000,note:'TEST ÖZEL'}});
      await db.metaSet('cash_on_hand',{date:C.addDays(today,-1),amount:50000});
    }""")
    p.goto(app+'&mode=test#/finans')
    p.click('[data-plan-entry]')
    p.wait_for_selector('[data-closing]')
    assert 'Beyan gerekli' in p.inner_text('[data-closing]')
    assert not p.locator('[data-gap]').count()
    p.click('[data-coh]')
    p.fill('.sheet [data-p]','50.000,00')
    p.click('.sheet [data-x="1"]')
    p.wait_for_selector('[data-gap]')
    def snapshot():
        return p.evaluate("""async()=>{const db=await import('./js/db.js'),s=await db.readSnapshot({attachments:true,meta:true,drafts:true});delete s.captured_at;return JSON.stringify(s)}""")
    def fits():
        for width in (320,390,768,360):
            p.set_viewport_size({'width':width,'height':820})
            assert p.evaluate("document.documentElement.scrollWidth<=innerWidth"),width
    def closing(value):
        assert value in p.inner_text('[data-closing]'),p.inner_text('[data-cp-summary]')
    before=snapshot()
    closing('70.000,00')
    assert '30.000,00' in p.inner_text('[data-gap]') and '500,00' in p.inner_text('.cp-held')
    assert 'TEST ÖZEL' not in p.inner_text('#screen')
    fits()
    p.screenshot(path=out/'nakit.png')
    p.select_option('[data-days]','7')
    p.click('[data-rate="0"]')
    closing('-30.000,00')
    p.click('[data-rate="50"]')
    closing('20.000,00')
    p.click('[data-sim] summary')
    p.select_option('[data-delay]','0')
    p.fill('[data-portion]','30.000,00')
    p.fill('[data-extra]','20000')
    closing('-15.000,00')
    assert '35.000,00' in p.inner_text('[data-in]')
    fits()
    p.evaluate('window.scrollTo(0,0)')
    p.screenshot(path=out/'senaryo.png')
    p.fill('[data-extra]','1,123')
    assert not p.locator('[data-closing]').count()
    p.click('[data-reset]')
    closing('70.000,00')
    p.click('[data-calendar] summary')
    assert p.locator('[data-day]').count()==2
    p.locator('[data-day] summary').first.click()
    assert 'TEST Akaryakıt' in p.inner_text('[data-calendar]')
    assert snapshot()==before and not external and not errors,(external,errors)
    p.click('[data-coh]')
    p.evaluate("""async()=>{const db=await import('./js/db.js'),C=await import('./js/core.js');await db.metaSet('cash_on_hand',{amount:222,date:C.todayStr()})}""")
    p.click('.sheet [data-x="1"]')
    p.get_by_text('Gün veya nakit beyanı değişti.',exact=False).wait_for()
    assert p.evaluate("async()=> (await (await import('./js/db.js')).metaGet('cash_on_hand')).amount")==222
    print('PASS 320/360/390/768px, stale declaration, daily gap, 0/50/100%, partial delay, expense, reset, concurrent update, exact snapshot equality, no external network')
    b.close()
