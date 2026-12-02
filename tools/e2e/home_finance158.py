import json,sys,pathlib
from datetime import datetime,timezone
from playwright.sync_api import sync_playwright
url=sys.argv[1] if len(sys.argv)>1 else 'http://127.0.0.1:8793/'
with sync_playwright() as p:
 b=p.chromium.launch(executable_path='/usr/bin/chromium',args=['--no-sandbox']);c=b.new_context(viewport={'width':390,'height':844},service_workers='block');c.add_init_script("localStorage.setItem('sp_role','boss')")
 page=c.new_page();page.clock.set_fixed_time(datetime(2026,1,31,12,tzinfo=timezone.utc));errors=[];page.on('pageerror',lambda e:errors.append(str(e)))
 page.goto(url+'index.html#/');page.wait_for_selector('[data-home-day]')
 ids=page.evaluate('''async()=>{const db=await import('./js/db.js');const owner=await db.saveNew('contractors',{name:'TEST Kiralayan',active:true});const customer=await db.saveNew('customers',{name:'TEST Müşteri',active:true});const vehicle=await db.saveNew('vehicles',{name:'TEST Kiralık JCB',type:'JCB',ownership:'Taşeron',contractor_id:owner.id,active:true});const w=await db.saveNew('work_records',{date:'2026-01-05',vehicle_id:vehicle.id,customer_id:customer.id,contractor_id:owner.id,quantity:1,unit:'Saat',work_type:'JCB Çalışması',price_snapshot:{amount:10000,unit_price:10000,kdv_rate:20,kdv_included:false}});await db.saveNew('work_records',{date:'2026-01-06',vehicle_id:vehicle.id,customer_id:customer.id,quantity:1,unit:'Saat',work_type:'JCB Çalışması'});await db.saveNew('work_records',{date:'2026-02-01',vehicle_id:vehicle.id,customer_id:customer.id,quantity:1,unit:'Saat',work_type:'JCB Çalışması'});await db.saveNew('fuel_records',{date:'2026-01-05',vehicle_id:vehicle.id,liters:100,total:null,fuel_source:'Akaryakıt İstasyonu'});await db.saveNew('cash_records',{date:'2026-01-05',cash_type:'Müşteriden Para Alındı',amount:3000,cash_status:'KASADA',customer_id:customer.id});await db.saveNew('cash_records',{date:'2026-02-01',cash_type:'Müşteriden Para Alındı',amount:999,cash_status:'KASADA',customer_id:customer.id});return {owner:owner.id,customer:customer.id,vehicle:vehicle.id,work:w.id}}''')
 def source():return page.evaluate("async()=>{const d=await(await import('./js/db.js')).dumpAll();return Object.fromEntries(['work_records','fuel_records','cash_records','contractors','payables','supplier_payments'].map(k=>[k,d[k]]))}")
 before=source()
 def nav(h):page.goto(url+'index.html#/'+h);page.wait_for_timeout(400)
 nav('');page.wait_for_selector('[data-home-day]');assert page.locator('a[href="#/isler/new"]').first.bounding_box()['y']<844
 assert page.evaluate('document.documentElement.scrollWidth')==390
 assert not page.locator('[data-operation-desk]').count()
 page.screenshot(path='/tmp/home158-mobile.png',full_page=True)
 nav('finans?month=2026-01');page.wait_for_selector('[data-finance-quality]',state='attached');page.locator('[data-finance-quality-panel] > summary').click()
 assert 'Hesaplanamadı' in page.locator('[data-month-profit]').inner_text()
 assert 'yakıtın tutarı eksik' in page.locator('[data-finance-quality]').inner_text()
 assert 'kiralık işin maliyeti' in page.locator('[data-finance-quality]').inner_text()
 page.screenshot(path='/tmp/finance158-mobile.png',full_page=True)
 page.locator('[data-finance-tasks] a.finance-task').first.click();page.wait_for_timeout(300);assert 'from=2026-01-01' in page.evaluate('location.hash') and 'to=2026-01-31' in page.evaluate('location.hash');assert '01 ŞUBAT' not in page.locator('body').inner_text()
 nav('finans?month=2026-01');page.locator('[data-finance-period] a[href^="#/gider?"]').click();page.wait_for_timeout(300);assert '01.01.2026' in page.locator('body').inner_text();assert '31.01.2026' in page.locator('body').inner_text()
 nav('finans?month=2026-01');page.locator('[data-finance-period] a[href^="#/kasa?"]').click();page.wait_for_timeout(300);assert '999' not in page.locator('[data-list]').inner_text();assert '3.000' in page.locator('[data-list]').inner_text()
 assert source()==before,'Read-only screens changed business records'
 assert not errors,errors
 print('PASS mobile home+finance: primary actions visible, no overflow, missing-cost blocking, exact period links, cash range and unchanged records');b.close()
