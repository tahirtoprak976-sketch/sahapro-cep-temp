"""Synthetic site/customer margin journey. Never write in an installed or remote database."""
from pathlib import Path
from urllib.parse import urlparse
from playwright.sync_api import sync_playwright
import sys,uuid

base=sys.argv[1].rstrip('/')+'/'
assert urlparse(base).hostname in ('localhost','127.0.0.1')
out=Path(sys.argv[2]) if len(sys.argv)>2 else Path('/tmp/site-profit186')
out.mkdir(parents=True,exist_ok=True)
with sync_playwright() as w:
    b=w.chromium.launch(executable_path='/usr/bin/chromium',args=['--no-sandbox'])
    c=b.new_context(viewport={'width':360,'height':820},locale='tr-TR',timezone_id='Europe/Istanbul',service_workers='block')
    c.add_init_script("localStorage.setItem('sp_role','boss')")
    external=[]
    def guard(r):
        if r.request.url.startswith(base): r.continue_()
        else:
            external.append(r.request.url.split('?')[0])
            r.abort()
    c.route('**/*',guard)
    p=c.new_page()
    errors=[]
    p.on('pageerror',lambda e:errors.append(str(e)))
    app=base+'index.html?db=TEST_site186_'+uuid.uuid4().hex[:10]
    p.goto(app+'#/daha')
    p.wait_for_selector('#screen[data-view-ready="1"]')
    p.goto(app+'&mode=test#/finans')
    p.wait_for_selector('#screen[data-view-ready="1"]')
    assert p.locator('a[href="#/santiye-kar"]').count(), 'Finans içinde Şantiye ve Müşteri Kârlılığı girişi yok'
    p.set_default_timeout(12000)
    p.evaluate("""async()=>{
      const db=await import('./js/db.js'),C=await import('./js/core.js'),date=C.todayStr();
      const put=(s,row)=>db.put(s,{...C.newRecord({}),...row});
      await put('customers',{id:'a',name:'TEST Yapı'});
      await put('customers',{id:'b',name:'TEST İnşaat'});
      for(const [id,name,cid,value,cost] of [
        ['n','Kuzey Blok','a',45000,32500],['g','Güney Blok','a',15500,6000],['s','Sahil','b',7000,9500],['t','Tepe','b',null,2600]]){
        const r={date,customer_id:cid,site_id:id};
        await put('sites',{id,customer_id:cid,name});
        await put('vehicles',{id,name:'TEST '+id,type:'Kamyon'});
        await put('work_records',{...r,id:'w'+id,vehicle_id:id,unit:'Sefer',quantity:10,work_type:'Nakliye',price_snapshot:value?{amount:value,kdv_included:false,kdv_rate:20}:null});
        await put('fuel_records',{...r,id:'f'+id,vehicle_id:id,liters:100,total:cost,kdv_rate:0});
        await put('expense_records',{...r,id:'p'+id,category:'Personel',amount:6000,kdv_rate:0});
      }
      await db.metaSet('collect_notes',{a:{promise_date:C.addDays(date,-1),promise_amount:5000,note:'TEST INTERNAL'}});
    }""")
    snap="""async()=>{const db=await import('./js/db.js'),d=await db.readSnapshot({attachments:true,meta:true,drafts:true});delete d.captured_at;return JSON.stringify(d)}"""
    p.locator('[data-finance-more-tasks]>summary').click()
    p.click('a[href="#/santiye-kar"]')
    p.wait_for_selector('[data-closing]')
    before=p.evaluate(snap)
    assert p.locator('[data-item]').count()==4
    assert 'eksik bilgi' in p.inner_text('[data-closing]')
    assert p.locator('[data-item]').first.get_attribute('data-state')=='loss'
    p.screenshot(path=out/'merkez.png')
    p.click('[data-view=clients]')
    assert p.locator('[data-item]').count()==2
    assert '10.000,00' in p.inner_text('[data-results]')
    assert 'TEST INTERNAL' not in p.inner_text('body')
    p.screenshot(path=out/'musteriler.png')
    p.select_option('[data-state]','late')
    assert p.locator('[data-item]').count()==1
    p.locator('[data-item]>summary').click()
    p.locator('[data-site]').filter(has_text='Kuzey Blok').click()
    assert '5.133,34' in p.inner_text('[data-scenario]')
    p.set_viewport_size({'width':360,'height':1350})
    p.evaluate('scrollTo(0,0)')
    p.wait_for_timeout(300)
    p.screenshot(path=out/'santiye.png')
    p.click('.sp-settings>summary')
    p.fill('[data-margin]','30')
    assert '5.500,00' in p.inner_text('[data-scenario]')
    p.click('[data-clear]')
    p.fill('[data-find]','Güney')
    assert p.locator('[data-item]').count()==1
    p.fill('[data-find]','')
    p.select_option('[data-state]','review')
    assert not p.locator('[data-scenario]').count()
    assert p.locator('.fp-issue').first.get_attribute('href')=='#/isler/wt'
    p.select_option('[data-period]','last')
    p.wait_for_selector('[data-info] .notice')
    p.select_option('[data-period]','custom')
    p.fill('[data-from]','2099-01-02')
    assert 'Gelecek' in p.inner_text('[data-info]')
    p.select_option('[data-period]','month')
    p.select_option('[data-state]','all')
    p.select_option('[data-order]','best')
    assert p.locator('[data-item]').first.get_attribute('data-state')=='low'
    assert 'Kuzey Blok' in p.locator('[data-item]').first.inner_text()
    p.fill('[data-margin]','10')
    assert p.locator('[data-item]').first.get_attribute('data-state')=='good'
    p.locator('[data-item]>summary').first.click()
    for width in [320,360,390,768,1024]:
        p.set_viewport_size({'width':width,'height':800})
        assert p.evaluate('document.documentElement.scrollWidth<=innerWidth'),width
    assert p.evaluate(snap)==before
    for route,scope in [('santiyeler/n','site_id=n'),('musteriler/a','customer_id=a')]:
        p.goto(app+'&mode=test#/'+route)
        p.click('a[href="#/santiye-kar?'+scope+'"]')
        p.wait_for_selector('[data-item][open]')
        assert p.locator('[data-item]').count()==1
    assert not errors and not external,(errors,external)
    print('PASS Finance, site and customer, late promise, source, sort, scope, margin, five widths, no writes or external calls')
    b.close()
