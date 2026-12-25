"""Read-only vehicle margin with synthetic IndexedDB, no real bank or AI."""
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
    app=base+'index.html?db=TEST_fleet185_'+uuid.uuid4().hex[:10]
    p.goto(app+'#/daha')
    p.wait_for_selector('#screen[data-view-ready="1"]')
    p.evaluate("""async()=>{
      const db=await import('./js/db.js'),C=await import('./js/core.js'),today=C.todayStr();
      const put=(s,row)=>db.put(s,{...C.newRecord({}),...row});
      await put('customers',{id:'c',name:'TEST Yapı'});
      for(const [id,name,type,value,total] of [
        ['a','TEST 01','Kamyon',19000,3100],['b','TEST 02','Ekskavatör',null,2200],
        ['c3','TEST 03','Mobil Vinç',5000,6200],['u','TEST 04','Kamyon',null,null]]){
        const r={date:today,vehicle_id:id};
        await put('vehicles',{id,name,type,plate:id==='a'?'34 TEST 01':''});
        if(total==null)continue;
        await put('work_records',{...r,id:'w'+id,customer_id:'c',unit:id==='a'?'Sefer':'Saat',quantity:5,price_snapshot:value?{amount:value,kdv_included:false}:null});
        await put('fuel_records',{...r,id:'f'+id,liters:100,total});
      }
      await put('maintenance_records',{date:today,vehicle_id:'a',cost:900,id:'repair'});
    }""")
    p.set_default_timeout(8000)
    p.goto(app+'&mode=test#/filo')
    p.click('[data-profit-entry]')
    p.wait_for_selector('[data-closing]')
    snap="""async()=>{const db=await import('./js/db.js'),s=await db.readSnapshot({attachments:true,meta:true,drafts:true});delete s.captured_at;return JSON.stringify(s)}"""
    before=p.evaluate(snap)
    assert '1 araçta eksik bilgi' in p.inner_text('[data-closing]')
    assert p.locator('[data-row]').count()==4
    assert '15.000,00' in p.inner_text('[data-row=a]')
    assert '-1.200,00' in p.inner_text('[data-row=c3]')
    def fits():
        assert p.evaluate('document.documentElement.scrollWidth<=innerWidth'),p.viewport_size
    p.screenshot(path=out/'filo.png')
    p.click('[data-row=b]>summary')
    assert p.get_attribute('[data-row=b] .fp-issue','href')=='#/isler/wb'
    p.select_option('[data-filter]','negative')
    assert p.locator('[data-row]').count()==1
    assert '-1.200,00' in p.inner_text('[data-closing]')
    p.select_option('[data-filter]','all')
    p.fill('[data-search]','34test01')
    p.locator('[data-row=a]>summary').click()
    assert '3.000,00' in p.inner_text('[data-row=a]')
    assert p.locator('[data-row]').count()==1
    p.evaluate('scrollTo(0,0)')
    p.set_viewport_size({'width':360,'height':1260})
    p.screenshot(path=out/'arac.png')
    p.select_option('[data-period]','last')
    p.wait_for_selector('[data-state=idle]')
    assert 'Hareket yok' in p.inner_text('[data-closing]')
    p.select_option('[data-period]','custom')
    p.fill('[data-from]','2099-01-01')
    assert not p.locator('[data-closing]').count()
    p.select_option('[data-period]','month')
    p.wait_for_selector('[data-state=ready]')
    if not p.locator('[data-row=a][open]').count():
        p.locator('[data-row=a]>summary').click()
    for width in [320,360,390,768,1024]:
        p.set_viewport_size({'width':width,'height':800})
        fits()
    assert p.evaluate(snap)==before
    p.click('[data-row=a] a[href="#/filo/a"]')
    p.click('[data-fleet-desk] a[href^="#/filo-kar"]')
    p.wait_for_selector('[data-row=a][open]')
    assert p.locator('[data-row]').count()==1
    p.click('[data-reset]')
    p.wait_for_selector('[data-row=b]')
    assert not errors,errors
    assert not external,external
    print("PASS Filo, seçili araç, dönem, eksik fiyat, filtre, salt okuma ve 5 genişlik")
    b.close()
