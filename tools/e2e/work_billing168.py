"""Synthetic local IndexedDB: extra customer fees never duplicate physical operations."""
import json,sys,uuid
from pathlib import Path
from playwright.sync_api import sync_playwright
U=sys.argv[1] if len(sys.argv)>1 else 'http://127.0.0.1:8868/'
with sync_playwright() as pw:
 b=pw.chromium.launch(executable_path='/usr/bin/chromium',args=['--no-sandbox'])
 c=b.new_context(viewport={'width':390,'height':850},service_workers='block');c.add_init_script("localStorage.setItem('sp_role','boss')")
 errors=[];external=[]
 def route(r):
  if r.request.url.startswith(U):r.continue_()
  else:external.append(r.request.url);r.abort()
 c.route('**/*',route);p=c.new_page();p.on('pageerror',lambda e:errors.append(str(e)))
 url=U+'index.html?db=TEST_billing_'+uuid.uuid4().hex[:10]
 p.goto(url+'#/daha');p.wait_for_selector('#screen[data-view-ready="1"]')
 p.evaluate('''async()=>{const d=await import('./js/db.js');for(const r of [{id:'TEST_A',name:'TEST Kaynak'},{id:'TEST_B',name:'TEST Varış'},{id:'TEST_C',name:'TEST Diğer'}])await d.put('customers',r);await d.put('vehicles',{id:'TEST_V',name:'TEST Araç',type:'Kamyon'});await d.put('personnel',{id:'TEST_P',name:'TEST Sürücü'});await d.put('work_records',{id:'TEST_W',date:'2026-12-14',customer_id:'TEST_A',vehicle_id:'TEST_V',personnel_id:'TEST_P',site_id:null,work_type:'Hafriyat Nakliye',quantity:2,unit:'Sefer',material:'Kum',price_snapshot:{unit_price:13000,kdv_rate:20,kdv_included:false,amount:26000},description:'TEST kaynak → TEST varış'});await d.draftSave('TEST preserved',{value:'unchanged'});await d.addAttachment('work','TEST_W',new File(['%PDF-1.4\\nstartxref\\n0\\n%%EOF'],'TEST.pdf',{type:'application/pdf'}));}''')
 snap="""async()=>{const d=await import('./js/db.js'),s=await d.readSnapshot({meta:true,drafts:true,attachments:true});delete s.captured_at;return JSON.stringify(s)}"""
 p.goto(url+'#/isler/TEST_W');p.wait_for_selector('[data-work-billing]');before=p.evaluate(snap)
 p.locator('[data-billing-new] summary').click();f=p.locator('[data-billing-form]')
 f.locator('[name=customer]').select_option('TEST_B');f.locator('[name=price]').fill('5000');f.locator('[name=rate]').fill('20');f.locator('[name=mode]').select_option('excluded');f.locator('[data-preview]').click()
 p.wait_for_function("()=>document.querySelector('[data-preview-result]').textContent.includes('12.000')")
 assert p.evaluate(snap)==before,'preview wrote data'
 assert f.locator('[type=submit]').is_disabled();f.locator('[name=confirmed]').check();f.locator('[name=price]').fill('5100');assert f.locator('[type=submit]').is_disabled()
 f.locator('[name=price]').fill('5000');f.locator('[data-preview]').click();f.locator('[name=confirmed]').check();f.locator('[type=submit]').click();p.wait_for_function("()=>document.querySelector('[data-work-billing]')?.textContent?.includes('TEST Varış · 12.000')")
 result=p.evaluate('''async()=>{const db=await import('./js/db.js'),d=await db.dumpAll(),r=d.work_records.find(r=>r.billing_only),core=await import('./js/core.js');return {r,d,summary:core.daySummary('2026-12-14',d)};}''')
 assert result['summary']['total_sefer']==2 and result['summary']['work_count']==1
 child=result['r'];assert child['physical_work_id']=='TEST_W' and child['price_snapshot']['total']==12000;assert len(result['d']['work_records'])==2
 orig=json.loads(before)['data'];assert len(result['d']['audit_log'])==len(orig['audit_log'])+1
 assert next(r for r in result['d']['work_records'] if r['id']=='TEST_W')==orig['work_records'][0]
 for s in orig:
  if s not in ['work_records','audit_log']:assert result['d'][s]==orig[s],s
 p.goto(url+'#/isler');p.wait_for_selector('[data-work-summary]');summary=p.locator('[data-work-summary]').inner_text();assert '1\nfiziksel iş' in summary and '1\nek müşteri bedeli' in summary and '2\nSefer' in summary,summary
 p.goto(url+'#/isler/'+child['id']);p.wait_for_selector('a[href="#/isler/TEST_W"]');assert p.locator('[data-go$="/imza"]').count()==0
 p.get_by_role('link',name='Bedeli düzenle',exact=True).click();p.wait_for_selector('[data-billing-price]');assert p.locator('[name=quantity]').count()==0
 # Transactional rejection: no permission, stale source, generic edit/delete, foreign marker, concurrent double save.
 proof=p.evaluate('''async()=>{const db=await import('./js/db.js'),api=await import('./js/work-billing-db.js'),core=await import('./js/work-billing-core.js'),r=await db.get('work_records','TEST_W'),fields={physical_work_id:r.id,source_stamp:core.billingStamp(r),customer_id:'TEST_C',unit_price:1000,kdv_rate:20,kdv_included:false};let denied=0;for(const op of [()=>api.saveWorkBilling(fields),()=>api.saveWorkBilling(fields,{localApproval:true,canWrite:()=>false}),()=>db.put('work_records',{...r,quantity:3}),()=>db.saveExisting('work_records',r,{quantity:3},'TEST'),()=>db.softDelete('work_records',r.id,'TEST'),()=>db.saveNew('work_records',{...r,id:undefined,billing_only:true,physical_work_id:r.id},'TEST')])try{await op()}catch(e){denied++}const a=await Promise.all([api.saveWorkBilling(fields,{localApproval:true,canWrite:()=>true}),api.saveWorkBilling(fields,{localApproval:true,canWrite:()=>true})]);return {denied,same:a[0].id===a[1].id,rows:await db.getAll('work_records'),drafts:await db.getAll('drafts'),attachments:(await db.getAll('attachments')).length};}''')
 assert proof['denied']==6 and proof['same'] and len(proof['rows'])==3,proof
 # Legacy opt-in linking preserves id/price and removes only duplicate physical quantity.
 p.evaluate('''async()=>{const d=await import('./js/db.js'),r=await d.get('work_records','TEST_W');await d.put('work_records',{...r,id:'TEST_OLD_SOURCE',date:'2026-12-13'});await d.put('work_records',{...r,id:'TEST_OLD_FEE',date:'2026-12-13',customer_id:'TEST_B',price_snapshot:{unit_price:5000,amount:10000,kdv:2000,total:12000,kdv_rate:20,kdv_included:false}});}''')
 p.goto(url+'#/isler/TEST_OLD_SOURCE');p.wait_for_selector('[data-work-billing]');old_before=p.evaluate("async()=>await(await import('./js/db.js')).get('work_records','TEST_OLD_FEE')")
 p.locator('[data-billing-existing] summary').click();f=p.locator('[data-existing-form]');f.locator('[name=existing]').select_option('TEST_OLD_FEE');f.locator('[data-preview]').click();f.locator('[name=confirmed]').check();f.locator('[type=submit]').click();p.wait_for_function("()=>document.querySelector('[data-work-billing]')?.textContent?.includes('TEST Varış · 12.000')")
 old_after=p.evaluate("async()=>await(await import('./js/db.js')).get('work_records','TEST_OLD_FEE')")
 for k,v in old_before.items():
  if k!='updated_at':assert old_after[k]==v,k
 # Real create/finalize path: two independent customer claims; source already claimed permits later secondary fee.
 claims=p.evaluate('''async()=>{const d=await import('./js/db.js'),{calcHakedisTotals}=await import('./js/core.js');const rows=(await d.getAll('work_records')).filter(r=>r.date==='2026-12-14'),out=[];for(const r of rows){const t=calcHakedisTotals([{work_record_id:r.id,date:r.date,quantity:r.quantity,unit:r.unit,...r.price_snapshot}]);const h=await d.createHakedis({customer_id:r.customer_id,date_from:r.date,date_to:r.date,created_date:r.date,status:'Taslak',items:t.lines,subtotal:t.subtotal,kdv_total:t.kdv,grand_total:t.grand});await d.finalizeHakedis(h.id);out.push(await d.get('hakedis',h.id));}return {out,cari:await d.getAll('cari_movements'),works:await d.getAll('work_records')};}''')
 assert len(claims['out'])==3 and all(h['status']=='Kesinleşti' for h in claims['out']);assert sum(h['subtotal'] for h in claims['out'])==38000
 for width in [320,390,768]:
  p.set_viewport_size({'width':width,'height':850});p.goto(url+'#/isler/TEST_W');p.wait_for_selector('[data-work-billing]');assert p.evaluate('document.documentElement.scrollWidth<=innerWidth'),width
 Path('/tmp/billing168').mkdir(exist_ok=True);p.screenshot(path='/tmp/billing168/mobile.png',full_page=True)
 assert not errors and not external,{'errors':errors,'external':external};print('PASS billing168: preview no writes; explicit approval; atomic duplicate save; source guards; existing conversion; distinct real claims/cari; legacy/drafts/attachments retained; responsive; zero external API');b.close()
