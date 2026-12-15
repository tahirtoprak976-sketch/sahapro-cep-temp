"""Actual customer PDF downloads; synthetic TEST DB only, frozen money and no writes."""
import sys,json,uuid,subprocess,os
from pathlib import Path
from playwright.sync_api import sync_playwright
U=sys.argv[1] if len(sys.argv)>1 else 'http://127.0.0.1:8869/'
assert U.startswith(('http://localhost:','http://127.0.0.1:'))
out=Path('/tmp/pdf169-browser');out.mkdir(exist_ok=True)
with sync_playwright() as pw:
 b=pw.chromium.launch(executable_path='/usr/bin/chromium',args=['--no-sandbox']);c=b.new_context(viewport={'width':390,'height':850},service_workers='block',accept_downloads=True);c.add_init_script("localStorage.setItem('sp_role','boss')")
 external=[];errors=[];c.route('**/*',lambda r:r.continue_() if r.request.url.startswith(U) else (external.append(r.request.url),r.abort())[-1]);p=c.new_page();p.on('pageerror',lambda e:errors.append(str(e)))
 url=U+'index.html?db=TEST_pdf169_'+uuid.uuid4().hex[:10]
 p.goto(url+'#/daha');p.wait_for_selector('#screen[data-view-ready="1"]')
 hid=p.evaluate('''async()=>{const db=await import('./js/db.js'),C=await import('./js/core.js');await db.put('customers',{id:'TEST_C',name:'ÖRNEK MÜŞTERİ — TEST'});await db.put('sites',{id:'TEST_S',customer_id:'TEST_C',name:'ÖRNEK ŞANTİYE'});await db.put('vehicles',{id:'TEST_V',name:'ÖRNEK KAMYON',type:'Kamyon'});const rows=[{id:'TEST_A',quantity:11,tonnage:266.4,tonnage_scope:'total'},{id:'TEST_B',quantity:1,tonnage:26.7,tonnage_scope:'total'},{id:'TEST_E',quantity:1,tonnage:26,tonnage_scope:'total',tonnage_estimated:true},{id:'TEST_H',quantity:9,unit:'Saat',work_type:'Makine Çalışması'},{id:'TEST_Y',quantity:14,unit:'Yevmiye',work_type:'Mini Kato Çalışması'}];const items=[];for(const r of rows){const w={date:'2026-12-14',customer_id:'TEST_C',site_id:'TEST_S',vehicle_id:'TEST_V',unit:'Sefer',work_type:'Mıcır Nakliye',material:'Mıcır',description:'SECRET whole WhatsApp private cost',internal_note:'SECRET PRIVATE',quarry:'TEST ocak',dump_area:'TEST varış',customer_note:'TEST müşteriye kısa açıklama',slip_no:'TEST-FIS-'+r.id,price_snapshot:{unit_price:5000,kdv_rate:20,kdv_included:false,amount:r.quantity*5000},...r,material:r.unit&&r.unit!=='Sefer'?'':'Mıcır'};await db.put('work_records',w);items.push({work_record_id:w.id,date:w.date,customer_id:w.customer_id,site_id:w.site_id,site_name:'ÖRNEK ŞANTİYE',vehicle_id:w.vehicle_id,vehicle_name:'ÖRNEK ARAÇ',work_type:w.work_type,material:w.material,unit:w.unit,quantity:w.quantity,...w.price_snapshot});}const t=C.calcHakedisTotals(items);const h=await db.createHakedis({hakedis_no:169,status:'Taslak',customer_id:'TEST_C',site_id:'TEST_S',date_from:'2026-12-01',date_to:'2026-12-14',created_date:'2026-12-14',items:t.lines,subtotal:t.subtotal,kdv_total:t.kdv,grand_total:t.grand});return h.id;}''')
 p.goto(url+'#/hakedis/'+hid);p.wait_for_selector('[data-pdf]')
 snap="""async()=>{const s=await(await import('./js/db.js')).readSnapshot({meta:true,drafts:true,attachments:true});delete s.captured_at;return JSON.stringify(s)}""";before=p.evaluate(snap)
 with p.expect_download() as dl:p.click('[data-pdf]')
 f=out/'priced.pdf';dl.value.save_as(f);subprocess.run(['pdftotext','-layout',str(f),str(out/'priced.txt')],check=True);txt=(out/'priced.txt').read_text()
 for label in ['Toplam sefer','13 Sefer','9 Saat','14 Yevmiye','293,1 ton','26 ton','Fiş, Güzergâh','TEST-FIS-TEST_A','TEST ocak','TEST müşteriye kısa açıklama','Ara toplam','KDV','Genel toplam']:assert label in txt,label
 assert 'SECRET' not in txt;assert p.evaluate(snap)==before
 with p.expect_download() as dl:p.click('[data-unpriced]')
 f2=out/'unpriced.pdf';dl.value.save_as(f2);subprocess.run(['pdftotext','-layout',str(f2),str(out/'unpriced.txt')],check=True);no=(out/'unpriced.txt').read_text();assert all('Yalnız yapılan iş ve miktar mutabakatıdır' in page for page in no.split('\f') if 'Ad Soyad / İmza' in page);assert '293,1 ton' in no and 'parasal toplam hesaplanmadı' in no and 'SECRET' not in no and '5.000,00' not in no;assert p.evaluate(snap)==before
 # Long multi-page export retains the last source row and frozen totals.
 with p.expect_download() as dl:
  p.evaluate("""async()=>{const {hakedisSpec}=await import('./js/pdf.js'),{buildDocument}=await import('./js/document-engine.js'),{downloadBlob}=await import('./js/ui.js'),{calcHakedisTotals}=await import('./js/core.js');const items=Array.from({length:35},(_,n)=>({work_record_id:'TEST-'+n,date:'2026-12-14',customer_id:'TEST_C',site_id:'TEST_S',vehicle_id:'TEST_V',vehicle_name:'TEST truck',work_type:'Mıcır Nakliye',material:'Mıcır',unit:'Sefer',quantity:1,unit_price:123.45,kdv_rate:20,kdv_included:false,slip_no:'TEST-LAST-'+n,tonnage:20,tonnage_scope:'total',quarry:'TEST origin',dump_area:'TEST destination',customer_note:'TEST long approved customer note '.repeat(20)}));const t=calcHakedisTotals(items),h={hakedis_no:170,customer_id:'TEST_C',site_id:'TEST_S',date_from:'2026-12-14',date_to:'2026-12-14',status:'Taslak',items:t.lines,subtotal:t.subtotal,kdv_total:t.kdv,grand_total:t.grand};downloadBlob(await buildDocument(hakedisSpec(h,{customers:{TEST_C:'TEST client'},sites:{TEST_S:'TEST site'}})),'TEST-long169.pdf');}""")
 f3=out/'long.pdf';dl.value.save_as(f3);subprocess.run(['pdftotext','-layout',str(f3),str(out/'long.txt')],check=True);large=(out/'long.txt').read_text();assert 'TEST-LAST-34' in large and 'Genel toplam' in large and '4.320,75' in large;assert p.evaluate(snap)==before
 for width in [320,390,768]:p.set_viewport_size({'width':width,'height':850});assert p.evaluate('document.documentElement.scrollWidth<=innerWidth')
 assert not external and not errors,{'external':external,'errors':errors}
 shared=Path(os.environ.get('SAHAPRO_TEST_DOWNLOADS',str(out)));shared.mkdir(parents=True,exist_ok=True)
 import shutil
 shutil.copy(out/'priced.pdf',shared/'SAHAPRO_Gelistirilmis_Hakedis_Ornek.pdf');shutil.copy(out/'unpriced.pdf',shared/'SAHAPRO_Gelistirilmis_Fiyatsiz_Mutabakat_Ornek.pdf')
 print(json.dumps({'priced_and_unpriced_real_pdf_download':True,'summary':'13 trips;293.1 verified t;26 estimated t;9 hours;14 daily units','stored_snapshot_unchanged':True,'zero_external_requests':True,'errors':errors}));b.close()
