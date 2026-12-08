"""Actual downloaded PDFs: customer identity, freshness, distinct names and no financial writes. TEST only."""
import argparse,json,uuid
from pathlib import Path
from urllib.parse import urlparse
from playwright.sync_api import sync_playwright
from pypdf import PdfReader
ap=argparse.ArgumentParser();ap.add_argument('url',nargs='?',default='http://localhost:8864/');ap.add_argument('--artifacts',default='/tmp/solo-unpriced164');a=ap.parse_args();base=a.url.rstrip('/')+'/';assert urlparse(base).hostname in ('localhost','127.0.0.1');out=Path(a.artifacts);out.mkdir(exist_ok=True,parents=True)
with sync_playwright() as w:
 b=w.chromium.launch(executable_path='/usr/bin/chromium',args=['--no-sandbox']);c=b.new_context(viewport={'width':360,'height':850},accept_downloads=True,service_workers='block');c.add_init_script("localStorage.setItem('sp_role','boss')");c.route('**/*',lambda r:r.continue_() if urlparse(r.request.url).hostname in ('localhost','127.0.0.1') else r.abort());p=c.new_page();errors=[];p.on('pageerror',lambda e:errors.append(str(e)));app=base+'index.html?db=TEST_mut164_'+uuid.uuid4().hex[:12];downloads=[];p.on('download',lambda d:downloads.append(d.suggested_filename))
 def view(route):p.goto(app+route);p.wait_for_selector('#screen[data-view-ready="1"]')
 def snap(page=p):return page.evaluate("async()=>{const s=await(await import('./js/db.js')).readSnapshot({meta:true,drafts:true,attachments:true});delete s.captured_at;return JSON.stringify(s);}")
 view('#/daha');assert p.evaluate("async()=>(await(await import('./js/db.js')).openDB()).name").startswith('sahapro_cep_db_TEST_mut164_')
 ids=p.evaluate("""async()=>{const d=await import('./js/db.js'),ca=await d.saveNew('customers',{name:'TEST Cedar Project'},'TEST'),cb=await d.saveNew('customers',{name:'TEST Design Office'},'TEST'),sa=await d.saveNew('sites',{name:'TEST Building B4',customer_id:ca.id},'TEST'),sb=await d.saveNew('sites',{name:'TEST Office Site',customer_id:cb.id},'TEST'),v1=await d.saveNew('vehicles',{name:'TEST Truck One',type:'Kamyon'},'TEST'),v2=await d.saveNew('vehicles',{name:'TEST Machine Two',type:'Ekskavatör'},'TEST');let work=[];for(const [i,q,unit,v]of [[1,1.125,'Sefer',v1],[2,2,'Sefer',v2],[3,3,'Saat',v2]])work.push((await d.saveNew('work_records',{date:'2026-12-04',customer_id:ca.id,site_id:sa.id,vehicle_id:v.id,work_type:'TEST Transport '+i,material:'TEST Gravel',quantity:q,unit,description:'TEST_PRIVATE'},'TEST')).id);const legacy=await d.get('work_records',work[2]);delete legacy.work_type;legacy.work_text='TEST Transport 3';await d.put('work_records',legacy);const dw=await d.saveNew('work_records',{date:'2026-11-20',customer_id:cb.id,site_id:sb.id,vehicle_id:v2.id,work_type:'TEST Machine',quantity:8,unit:'Saat',price_snapshot:{unit_price:1000,amount:8000,kdv_rate:0,kdv_included:false}},'TEST');return {ca:ca.id,cb:cb.id,sa:sa.id,sb:sb.id,v1:v1.id,v2:v2.id,work,dw:dw.id};}""")
 def fetch(customer,site,start,end,page=p):
  page.select_option('[name=customer_id]',customer);page.select_option('[name=site_id]',site);page.fill('[name=date_from]',start);page.fill('[name=date_to]',end);page.click('[data-fetch]');page.wait_for_selector('[data-chk]')
  for box in page.locator('[data-chk]').all():box.check()
 def pdf(label):
  before=snap()
  with p.expect_download() as dl:p.click('[data-unpriced]')
  download=dl.value;path=out/(label+'.pdf');download.save_as(path);text=' '.join(' '.join(page.extract_text() or '' for page in PdfReader(path).pages).split());assert snap()==before,'unpriced PDF must not change ANY records/meta/drafts/attachments'
  assert not any(value in text for value in ['TEST_PRIVATE','8.000','1.000','Toplam borç','Birim fiyat']),text
  return download.suggested_filename,text
 view('#/hakedis/new');fetch(ids['cb'],ids['sb'],'2026-11-01','2026-11-30');oldname,oldtext=pdf('TEST_office_november');assert 'TEST Design Office' in oldtext and 'TEST Cedar Project' not in oldtext
 # Saved-claim entry point must export its own frozen customer/items and remain read-only.
 p.click('[data-create]');p.locator('.sheet [data-x="1"]').click();p.wait_for_selector('[data-final]');detailname,detailtext=pdf('TEST_saved_office');assert 'TEST Design Office' in detailtext and 'TEST Cedar Project' not in detailtext
 view('#/hakedis/new');fetch(ids['ca'],ids['sa'],'2026-12-01','2026-12-08');assert p.locator('[data-create]').is_disabled() and p.locator('[data-unpriced]').is_enabled();newname,text=pdf('TEST_building_december')
 assert oldname!=newname!=detailname and 'Cedar_Project' in newname and 'Building_B4' in newname and '2026-12-01_2026-12-08' in newname
 assert all(x in text for x in ['TEST Cedar Project','TEST Building B4','1,125','TEST Truck One','TEST Machine Two','TEST Transport 1','TEST Transport 2','TEST Transport 3']) and 'TEST Design Office' not in text,text
 # Autofill/programmatic value change without a change event cannot mismatch the header.
 count=len(downloads);p.locator('[name=customer_id]').evaluate('(el,id)=>el.value=id',ids['cb']);p.click('[data-unpriced]');p.wait_for_function("()=>document.querySelector('[data-unpriced-result]').textContent.includes('Seçim değişti')");assert len(downloads)==count
 p.locator('[name=customer_id]').evaluate('(el,id)=>el.value=id',ids['ca'])
 # A source job changed after loading the list: no obsolete report is downloaded.
 p.evaluate("async id=>{const d=await import('./js/db.js'),r=await d.get('work_records',id);await d.saveExisting('work_records',r,{quantity:1.625},'TEST manual source revision');}",ids['work'][0]);before=snap();p.click('[data-unpriced]');p.wait_for_function("()=>document.querySelector('[data-unpriced-result]').textContent.includes('iş değişti')");assert len(downloads)==count and snap()==before
 # Fresh page delays font loading while selection changes: no completed old PDF escapes.
 q=c.new_page();q.on('pageerror',lambda e:errors.append(str(e)));qdownloads=[];q.on('download',lambda d:qdownloads.append(d.suggested_filename));q.goto(app+'#/hakedis/new');q.wait_for_selector('[data-fetch]');fetch(ids['ca'],ids['sa'],'2026-12-01','2026-12-08',q);held=[];q.route('**/vendor/*.ttf',lambda r:held.append(r))
 with q.expect_request('**/vendor/DejaVuSans.ttf'):q.click('[data-unpriced]')
 q.select_option('[name=customer_id]',ids['cb'])
 for r in held:r.continue_()
 q.unroute('**/vendor/*.ttf');q.wait_for_function("()=>document.querySelector('[data-unpriced-result]').textContent.includes('PDF indirilmedi')");assert not qdownloads
 # Refetch fixes the stale selection; repeated exports are distinct and still read-only.
 fetch(ids['ca'],ids['sa'],'2026-12-01','2026-12-08');repeat,repeattext=pdf('TEST_refreshed_building');assert repeat!=newname and '1,625' in repeattext
 for width in [320,360,390,768]:p.set_viewport_size({'width':width,'height':850});assert p.evaluate('document.documentElement.scrollWidth<=innerWidth+1')
 assert not errors,errors
 result={'distinctFileNames':[oldname,detailname,newname,repeat],'correctCustomerAndSite':True,'preciseQuantity':True,'savedSnapshotExport':True,'wrongScopeBlocked':True,'sourceDriftBlocked':True,'duringBuildSelectionChangeBlocked':True,'noFinancialOrOtherWrites':True,'errors':errors};(out/'result.json').write_text(json.dumps(result,ensure_ascii=False,indent=2));print('unpriced reconciliation164 browser PASS: actual PDFs/customer-site/date, unique filenames, precision, fresh source/saved snapshot guards, font-await selection race, no writes, 320/360/390/768');b.close()
