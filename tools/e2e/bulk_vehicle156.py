"""Direct vehicle/unit pricing across work types; synthetic IndexedDB only."""
import sys,uuid,json
from pathlib import Path
from playwright.sync_api import sync_playwright
U=sys.argv[1] if len(sys.argv)>1 else 'http://localhost:8872/'
with sync_playwright() as pw:
 b=pw.chromium.launch(executable_path='/usr/bin/chromium',args=['--no-sandbox']);c=b.new_context(viewport={'width':360,'height':800});c.add_init_script("localStorage.setItem('sp_role','boss')");p=c.new_page();p.set_default_timeout(30000);errors=[];p.on('pageerror',lambda e:errors.append(str(e)));url=U+'index.html?db=TEST_vehicle156_'+uuid.uuid4().hex;p.goto(url+'#/daha');p.wait_for_selector('#screen[data-view-ready="1"]')
 p.evaluate("""async()=>{const d=await import('./js/db.js');await d.put('customers',{id:'TEST_C',name:'TEST Müşteri'});for(const v of [{id:'TEST_V',name:'TEST Makine'},{id:'TEST_OTHER',name:'TEST Diğer'},{id:'TEST_EMPTY',name:'TEST Kayıtsız Birim'}])await d.put('vehicles',v);for(const[id,f]of [['TEST_W1',{}],['TEST_W2',{work_type:'Kırıcı Çalışması',quantity:3}],['TEST_OTHER_W',{vehicle_id:'TEST_OTHER'}],['TEST_TRIP',{unit:'Sefer'}],['TEST_FREE',{price_snapshot:{unit_price:0,amount:0}}],['TEST_CLAIM',{}]])await d.put('work_records',{id,date:'2026-11-10',customer_id:'TEST_C',vehicle_id:'TEST_V',work_type:'Makine Çalışması',unit:'Saat',quantity:2,...f});await d.put('hakedis',{id:'TEST_H',status:'Taslak',items:[{work_record_id:'TEST_CLAIM'}]});}""")
 snap="async()=>{const d=await(await import('./js/db.js')).readSnapshot({meta:true,drafts:true,attachments:true});delete d.captured_at;return JSON.stringify(d)}";before=p.evaluate(snap);p.goto(url+'#/toplu-fiyat');p.wait_for_selector('[data-bulk-price-form]')
 assert p.locator('[name=vehicle_id]').count()==1,'BULK_VEHICLE_SCOPE_MISSING'
 assert p.locator('[name=vehicle_group]').count()==0 and p.locator('[name=work_type]').count()==0,'Obsolete filters must not remain hidden'
 assert p.locator('[name=unit]').is_disabled()
 p.select_option('[name=vehicle_id]','TEST_OTHER');assert p.locator('[name=unit]').input_value()=='Saat'
 p.select_option('[name=vehicle_id]','TEST_EMPTY');assert p.locator('[name=unit]').input_value()=='';assert 'Birimi siz seçin' in p.locator('[data-bulk-unit-help]').inner_text()
 p.select_option('[name=vehicle_id]','TEST_V');assert p.locator('[name=unit]').input_value()=='';assert 'Sefer, Saat' in p.locator('[data-bulk-unit-help]').inner_text()
 p.select_option('[name=unit]','Saat');p.fill('[name=from]','2026-11-01');p.fill('[name=to]','2026-11-30');p.fill('[name=price]','2500');p.fill('[name=kdv_rate]','20');p.select_option('[name=kdv_included]','0');p.locator('[data-bulk-price-form] button[type=submit]').click();p.wait_for_selector('[data-bulk-apply]')
 assert p.locator('[data-bulk-id]').count()==4;assert p.locator('[data-bulk-id=TEST_W1]').is_enabled() and p.locator('[data-bulk-id=TEST_W2]').is_enabled();assert p.locator('[data-bulk-id=TEST_OTHER_W]').count()==0 and p.locator('[data-bulk-id=TEST_TRIP]').count()==0
 assert p.locator('[data-bulk-id=TEST_FREE]').is_disabled() and p.locator('[data-bulk-id=TEST_CLAIM]').is_disabled();assert 'Kırıcı Çalışması' in p.locator('[data-bulk-preview]').inner_text();assert p.evaluate(snap)==before
 # Switching to another vehicle removes the old scope and restores that vehicle's one recorded unit.
 p.select_option('[name=vehicle_id]','TEST_OTHER');assert p.locator('[data-bulk-apply]').count()==0;assert p.locator('[name=unit]').input_value()=='Saat'
 p.select_option('[name=vehicle_id]','TEST_V');p.select_option('[name=unit]','Saat');p.locator('[data-bulk-price-form] button[type=submit]').click();p.wait_for_selector('[data-bulk-apply]');p.locator('[data-bulk-id=TEST_W1]').check();p.locator('[data-bulk-id=TEST_W2]').check();p.click('[data-bulk-apply]');assert 'TEST Makine' in p.locator('.sheet').inner_text() and 'Saat birimi' in p.locator('.sheet').inner_text();p.click('[data-x="1"]');p.wait_for_selector('[data-bulk-receipt]');p.wait_for_selector('.sheet',state='detached');assert '12.500' in p.locator('[data-bulk-receipt]').inner_text()
 after=json.loads(p.evaluate(snap));old=json.loads(before);rows={w['id']:w for w in after['data']['work_records']}
 assert rows['TEST_W1']['price_snapshot']['amount']==5000 and rows['TEST_W2']['price_snapshot']['amount']==7500
 for row in old['data']['work_records']:
  if row['id'] not in ['TEST_W1','TEST_W2']:assert rows[row['id']]==row
  else:assert rows[row['id']]['work_type']==row['work_type'] and rows[row['id']]['vehicle_id']==row['vehicle_id'] and rows[row['id']]['unit']==row['unit']
 for store in old['data']:
  if store not in ['work_records','audit_log']:assert after['data'][store]==old['data'][store],store
 Path('/tmp/bulk156').mkdir(exist_ok=True);p.screenshot(path='/tmp/bulk156/receipt.png',full_page=True)
 for width in [320,360,390,768]:
  p.set_viewport_size({'width':width,'height':800});assert p.evaluate('document.documentElement.scrollWidth<=innerWidth')
 assert not errors,errors;print('bulk vehicle156 PASS: direct recorded vehicle, no work/group fields; unique/multiple/unknown unit choices; exact vehicle/unit and mixed work types; preview invalidation; only2works12500; free/claim/other vehicle/unit untouched; no cash/cari; responsive');b.close()
