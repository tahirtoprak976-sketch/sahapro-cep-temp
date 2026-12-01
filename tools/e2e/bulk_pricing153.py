"""Explicit selected batch pricing, protected records, atomic stale rejection, no real data/API."""
import sys,json,uuid
from pathlib import Path
from playwright.sync_api import sync_playwright
U=sys.argv[1] if len(sys.argv)>1 else 'http://localhost:8870/'
with sync_playwright() as w:
 b=w.chromium.launch(executable_path='/usr/bin/chromium',args=['--no-sandbox']);c=b.new_context(viewport={'width':360,'height':800});c.add_init_script("localStorage.setItem('sp_role','boss')");p=c.new_page();p.set_default_timeout(30000);errors=[];p.on('pageerror',lambda e:errors.append(str(e)));url=U+'index.html?db=TEST_bulk153_'+uuid.uuid4().hex;p.goto(url+'#/daha');p.wait_for_selector('#screen[data-view-ready="1"]')
 wt=p.evaluate("""async()=>{const d=await import('./js/db.js'),{WORK_TYPES}=await import('./js/core.js');const wt=WORK_TYPES.find(t=>t.includes('Nak'))||WORK_TYPES[0];for(const c of [{id:'TEST_C',name:'TEST Alfa'},{id:'TEST_D',name:'TEST Beta'}])await d.put('customers',c);await d.put('vehicles',{id:'TEST_V',name:'TEST Kamyon',type:'TRUCK'});await d.put('sites',{id:'TEST_S',name:'TEST Şantiye',customer_id:'TEST_C'});for(const[id,fields]of [['TEST_W',{}],['TEST_W2',{quantity:3}],['TEST_PRICED',{price_snapshot:{unit_price:100,amount:200}}],['TEST_FREE',{price_snapshot:{unit_price:0,amount:0}}],['TEST_FUEL',{customer_fuel_allowance_l:20}],['TEST_CLAIM',{}],['TEST_PRIVATE',{customer_id:'TEST_D',site_id:null}]])await d.put('work_records',{id,customer_id:'TEST_C',vehicle_id:'TEST_V',site_id:'TEST_S',date:'2026-11-10',quantity:2,unit:'Sefer',work_type:wt,...fields});await d.put('hakedis',{id:'TEST_H',status:'Taslak',items:[{work_record_id:'TEST_CLAIM'}]});await d.put('price_book',{id:'TEST_P',customer_id:'TEST_D',unit:'Sefer',work_type:wt,price:7000,kdv_rate:20,kdv_included:false});return wt;}""")
 snap="async()=>{const x=await(await import('./js/db.js')).readSnapshot({meta:true,drafts:true,attachments:true});delete x.captured_at;return JSON.stringify(x)}";before=p.evaluate(snap)
 p.goto(url+'#/toplu-fiyat')
 try:p.wait_for_selector('[data-bulk-price-form]',timeout=5000)
 except Exception:raise AssertionError('BULK_PRICING_SCREEN_MISSING')
 # Reuse the existing finance catalogue entry: no thirtieth tool.
 p.goto(url+'#/finans');p.wait_for_selector('[data-finance-workspace]');assert p.locator('[data-finance-tool]').count()==29
 p.click('[data-finance-open-tools]');p.fill('[data-finance-search]','toplu');p.wait_for_function("()=>[...document.querySelectorAll('[data-finance-tool]')].filter(e=>e.checkVisibility()).length===1")
 target=p.locator('[data-finance-tool]:visible');assert target.get_attribute('href')=='#/fiyat';target.click();p.wait_for_selector('a[href="#/toplu-fiyat"]');p.locator('a[href="#/toplu-fiyat"]').click();p.wait_for_selector('[data-bulk-price-form]');assert p.evaluate(snap)==before
 def preview():
  p.select_option('[name=vehicle_id]','TEST_V');p.select_option('[name=unit]','Sefer');p.fill('[name=from]','2026-11-01');p.fill('[name=to]','2026-11-30');p.fill('[name=price]','4500');p.fill('[name=kdv_rate]','20');p.select_option('[name=kdv_included]','0');p.locator('[data-bulk-price-form] button[type=submit]').click();p.wait_for_selector('[data-bulk-apply]')
 preview();Path('/tmp/bulk153').mkdir(exist_ok=True);p.screenshot(path='/tmp/bulk153/preview.png',full_page=True);assert p.evaluate(snap)==before
 for id in ['TEST_PRICED','TEST_FREE','TEST_FUEL','TEST_CLAIM','TEST_PRIVATE']:assert p.locator('[data-bulk-id='+id+']').is_disabled(),id
 assert 'Özel müşteri / şantiye tarifesi korunuyor' in p.locator('label.card').filter(has=p.locator('[data-bulk-id=TEST_PRIVATE]')).inner_text()
 p.locator('[data-bulk-id=TEST_W]').check();p.click('[data-bulk-apply]');p.click('[data-x="0"]');p.wait_for_selector('.sheet',state='detached');assert p.evaluate(snap)==before
 # Leaving the page with an open confirmation cannot post the old form.
 preview();p.locator('[data-bulk-id=TEST_W]').check();p.click('[data-bulk-apply]');p.evaluate("location.hash='#/finans'");p.wait_for_selector('[data-bulk-price-form]',state='detached');p.click('[data-x="1"]');p.wait_for_selector('.sheet',state='detached');assert p.evaluate(snap)==before
 p.goto(url+'#/toplu-fiyat');p.wait_for_selector('[data-bulk-price-form]');preview()
 # Any input change invalidates the old preview and selection.
 p.fill('[name=price]','4600');assert p.locator('[data-bulk-apply]').count()==0
 preview();p.locator('[data-bulk-id=TEST_W]').check();p.locator('[data-bulk-id=TEST_W2]').check();p.click('[data-bulk-apply]')
 # Concurrent edit after confirmation opens: reject atomically, preserve the other work.
 p.evaluate("async()=>{const d=await import('./js/db.js'),r=await d.get('work_records','TEST_W2');await d.put('work_records',{...r,quantity:4});}");stale=p.evaluate(snap);p.click('[data-x="1"]');p.wait_for_function("()=>document.querySelector('[data-bulk-error]').textContent.includes('önizlemeden sonra')");assert p.evaluate(snap)==stale
 preview();p.locator('[data-bulk-id=TEST_W]').check();p.locator('[data-bulk-id=TEST_W2]').check();p.click('[data-bulk-apply]');p.click('[data-x="1"]');p.wait_for_selector('[data-bulk-receipt]');p.screenshot(path='/tmp/bulk153/receipt.png',full_page=True);assert '27.000' in p.locator('[data-bulk-receipt]').inner_text()
 proof=p.evaluate("""async()=>{const d=await import('./js/db.js'),all=await d.dumpAll(),meta=await d.getAll('meta'),op=meta.find(r=>r.key.startsWith('bulk_price:'));const cmd=JSON.parse(op.value.request),snap=async()=>{const x=await d.readSnapshot({meta:true,drafts:true,attachments:true});delete x.captured_at;return JSON.stringify(x);},before=await snap();const retry=await(await import('./js/bulk-pricing-db.js')).applyBulkPrices(cmd);let conflict=false;try{await(await import('./js/bulk-pricing-db.js')).applyBulkPrices({...cmd,ids:['TEST_W']})}catch(e){conflict=e.code==='OP_CONFLICT'}return {all,retry,conflict,retryPreserved:before===await snap(),op:op.value};}""")
 assert proof['retry']['existing'] and proof['conflict'] and proof['retryPreserved'];rows={r['id']:r for r in proof['all']['work_records']};assert rows['TEST_W']['price_snapshot']['amount']==9000 and rows['TEST_W2']['price_snapshot']['amount']==18000
 original=json.loads(stale)['data'];assert all(rows[r['id']]==r for r in original['work_records'] if r['id'] not in ['TEST_W','TEST_W2'])
 assert proof['all']['price_book']==original['price_book'];assert proof['all']['hakedis']==original['hakedis'];assert not proof['all']['cash_records'] and not proof['all']['cari_movements']
 p.goto(url+'#/musteriler/TEST_C');p.wait_for_selector('#screen[data-view-ready="1"]');assert p.locator('a[href*="toplu-fiyat?customer_id=TEST_C"]').count();p.locator('a[href*="toplu-fiyat?customer_id=TEST_C"]').first.click();p.wait_for_selector('[data-bulk-price-form]');assert p.locator('[name=customer_id]').input_value()=='TEST_C'
 for width in [320,360,390,768]:
  p.set_viewport_size({'width':width,'height':800});assert p.evaluate('document.documentElement.scrollWidth<=innerWidth')
 assert not errors,errors;print('bulk pricing153 PASS: actual mobile selection/preview, cancel zero writes, stale atomic rejection, selected2 only correct27000principal, protected prices/claims/fuel/private customer unchanged, no cash/cari writes, idempotent retry/conflict, customer link and responsive');b.close()
