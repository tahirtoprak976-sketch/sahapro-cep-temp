"""Personnel centre. Disposable local TEST database, never contact a real service."""
import sys, uuid, os, base64, json, hashlib
from pathlib import Path
from urllib.parse import urlparse
from playwright.sync_api import sync_playwright
from pypdf import PdfReader
base=(sys.argv[1] if len(sys.argv)>1 else 'http://localhost:8815/').rstrip('/')+'/'
assert urlparse(base).hostname in ('localhost','127.0.0.1')
out=Path(os.getenv('HR_TEST_OUT','/tmp/personnel165'))
out.mkdir(exist_ok=True,parents=True)
with sync_playwright() as playwright:
 b=playwright.chromium.launch(executable_path='/usr/bin/chromium',args=['--no-sandbox'])
 c=b.new_context(viewport={'width':360,'height':800},timezone_id='Europe/Istanbul')
 c.add_init_script("localStorage.setItem('sp_role','boss')")
 p=c.new_page()
 p.set_default_timeout(8000)
 errors=[]
 p.on('pageerror',lambda e:errors.append(str(e)))
 url=base+'index.html?db=TEST_hr_'+uuid.uuid4().hex[:10]
 def go(path):
  p.goto(url+'#/'+path)
  p.wait_for_selector('#screen[data-view-ready="1"]')
 def tab(n):
  p.locator('[data-hr-tab="'+str(n)+'"]').click()
  p.wait_for_selector('[data-hr-tab="'+str(n)+'"][aria-pressed=true]')
  assert p.evaluate('document.documentElement.scrollWidth<=innerWidth'),n
 def unlock():
  p.fill('[data-pw]','917425')
  p.click('[data-go-un]')
  p.wait_for_selector('[data-pw]',state='detached')
 go('personel/new')
 for k,v in [('name','TEST Şule Işık'),('employee_number','TEST-165'),('role','Şoför'),('birth_date','1975-01-01'),('employment_date','2024-01-01'),('contract_week','40')]:
  p.fill('[data-form] [name="'+k+'"]',v)
 p.click('[data-save]')
 p.wait_for_selector('[data-hr-tab]')
 pid=p.url.split('/')[-1]
 print('create',flush=True)
 go('personel/'+pid+'/edit')
 p.fill('[name=phone]','TEST TEL')
 p.click('[data-save]')
 p.wait_for_selector('[data-hr-tab]')
 result=p.evaluate("""async pid=>{
 const D=await import('./js/db.js'),E=await import('./js/enterprise-db.js'),A=await import('./js/personnel-legal/api.js'),W=await import('./js/personnel-legal/workflow.js'),C=await import('./js/personnel-legal/centre.js'),L=await import('./js/personnel-legal/core.js'),S=await import('./js/solo-db.js'),P=await import('./js/payroll-core.js');
 const assert=(v,m)=>{if(!v)throw Error(m)},reject=async(fn,m)=>{try{await fn()}catch(e){if(e.message.includes(m)||e.code===m)return;throw e}throw Error('accepted '+m)};
 const p=await D.get('personnel',pid);
 assert(p.employee_number==='TEST-165'&&p.phone==='TEST TEL','edit');
 await reject(()=>D.saveNew('personnel',{name:'TEST Duplicate',employee_number:'TEST-165'}),'zaten');
 const older=await D.saveNew('personnel',{name:'TEST Eski',start_date:'2025-01-01',birth_date:'1990-01-01',note:'TEST koru'});
 assert(L.annualEntitlement(older,'2026-01-01').days===14,'year');
 const profile={iseGirisTarihi:p.employment_date,dogumTarihi:p.birth_date,izinHesapAcilisi:{asOf:'2025-12-31',confirmedOn:'2026-01-01',years:[{yearKey:'2025-01-01',days:4,pieces:[16]}]}};
 await A.saveProfile(p,profile);
 const who=await D.get('personnel',pid);
 const available=async()=>W.leaveLedger(await D.dumpAll(),who,'2026-12-01').map(x=>x.availableDays).join();
 assert(L.annualEntitlement(who,'2026-01-01').days===20&&await available()==='4,20','age carry');
 const fields={personelId:pid,izinTuru:'yillik',baslangicTarihi:'2026-04-20',bitisTarihi:'2026-04-26',isbasiTarihi:'2026-04-27',izinHakYili:'2026-01-01'};
 const draft=await A.saveLeave(fields);
 assert(await available()==='4,20','draft');
 const plan=await A.saveLeave(draft,{mode:'approval',current:draft});
 assert(plan.dusulenIsGunu===5&&await available()==='4,15','Sunday & holiday');
 await A.decideLeave(plan,'iptal','TEST iptal');
 assert(await available()==='4,20','cancel');
 const declined=await A.saveLeave(fields);
 await A.decideLeave(declined,'ret','TEST ret');
 const closed=(await D.getAll('izin_kayitlari')).filter(r=>['ret','iptal'].includes(r.planDurumu));
 assert(closed.length===2&&closed.every(r=>r.active===false&&!r.deleted_at&&W.leaveHistory(r)),'legacy read / decision history');
 const annual=await A.saveLeave(fields,{mode:'actual'});
 await A.decideLeave(annual,'donus','TEST döndü');
 const leave=(kind,from,to,back,extra={})=>A.saveLeave({personelId:pid,izinTuru:kind,baslangicTarihi:from,bitisTarihi:to,isbasiTarihi:back,...extra},{mode:'actual'});
 await leave('mazeret','2026-06-01','2026-06-03','2026-06-04',{mazeretNedeni:'evlilik',olayTarihi:'2026-06-01'});
 await leave('rapor','2026-06-08','2026-06-08','2026-06-09');
 await leave('ucretsiz','2026-06-10','2026-06-10','2026-06-11');
 assert(await available()==='4,15'&&P.payrollFor(await D.dumpAll(),who,'2026-06').cnt.U===1,'excuse and unpaid');
 const v=await D.saveNew('vehicles',{name:'TEST Makine',type:'Makine'}),other=await D.saveNew('vehicles',{name:'TEST Kamyon'}),customer=await D.saveNew('customers',{name:'TEST Alıcı'}),site=await D.saveNew('sites',{name:'TEST Şantiye',customer_id:customer.id});
 const shift={personnel_id:pid,customer_id:customer.id,site_id:site.id,vehicle_id:v.id,date:'2026-06-10',start:'08:00',end:'17:00',break_minutes:60,task:'TEST görev'};
 await reject(()=>S.saveShift(shift),'izinli');
 shift.date='2026-07-01';await S.saveShift(shift);
 await reject(()=>leave('ucretsiz','2026-07-01','2026-07-01','2026-07-02'),'SHIFT');
 await reject(()=>S.saveShift({...shift,vehicle_id:other.id}),'çakışıyor');
 for(let i=3;i<=7;i++)await A.saveAttendance({personelId:pid,tarih:'2026-08-0'+i,baslangicSaati:'08:00',bitisSaati:'19:00',araDinlenmeDakika:60,molaDogrulandi:true,gunTipi:'normal',makinePlakaId:v.id});
 const custody={personnel_id:pid,date:'2026-07-01',owner_type:'vehicle',owner_id:v.id,machine_hours:1283,km:2500,keys_given:'TEST anahtar'};
 const asset=await S.saveCustody(custody);
 assert((await D.get('vehicles',v.id)).assignee_id===pid,'vehicle');
 await S.returnCustody(asset.id,'2026-07-02','TEST sağlam');
 assert(!(await D.get('vehicles',v.id)).assignee_id,'return');
 await S.saveCustody({...custody,owner_id:other.id});
 for(const ppe of [true,false])await S.saveCustody({personnel_id:pid,date:custody.date,owner_type:'equipment',asset_name:ppe?'Baret TEST 001':'TEST Radyo 2',ppe});
 const bank=await E.saveBank({name:'TEST Banka',opening_date:'2025-01-01',opening_balance:10000});
 const pay={personnel_id:pid,date:'2026-08-10',period:'2026-08',amount:3000,kind:'Ücret Tahakkuku'};
 await E.savePayroll(pay);
 const advance={...pay,kind:'Avans',amount:500,method:'Nakit'},salary={...pay,kind:'Ücret Ödemesi',amount:2500,method:'Banka',bank_account_id:bank.id};
 for(const x of [advance,salary]){
 const [a,b]=await Promise.all([E.savePayroll(x,x.kind),E.savePayroll(x,x.kind)]);assert(a.id===b.id,'idempotent');await reject(()=>E.savePayroll(x,'different-'+x.kind),'aynı gün');
 }
 for(const category of ['İSG eğitimi','Ehliyet'])await D.saveNew('documents',{category,owner_type:'personnel',owner_id:pid,personnel_id:pid,doc_no:'TEST-'+category,date:'2025-01-01',expiry_date:'2025-12-31'});
 const d=await D.dumpAll(),week=C.weeks(d,who,'2026-08')[0],book=(await import('./js/enterprise-core.js')).payrollBalance(d.payroll_entries,pid);
 assert(book===0&&P.payrollFor(d,who,'2026-08').advances===500&&d.payroll_entries.length===3&&d.cash_records.length===1&&d.bank_movements.length===1,'linked payroll');
 assert(week.slice(2).join()==='50,5,5','weekly '+week);
 assert(JSON.stringify(older)===JSON.stringify(await D.get('personnel',older.id)),'unchanged');
 assert(C.readiness(d,who).some(x=>x.category==='Ehliyet'&&x.state==='Süresi doldu'),'expiry');
 await D.metaSet('sec_lock',{...await (await import('./js/security-core.js')).hashSecret('917425'),idle_min:30});
 return {week,book,old:older.id,available:await available(),templates:Object.keys(C.types)};
 }""",pid)
 print(result,flush=True)
 go('personel')
 p.get_by_text('Personel merkezi',exact=True).first.wait_for()
 p.evaluate("window.scrollTo(0,145)")
 p.screenshot(path=out/'overview.png')
 go('personel/'+pid)
 for i in range(8):
  tab(i)
  if i in (4,5,7):p.screenshot(path=out/('tab%d.png'%i))
 # Local worker, real PDF generator, no external connection
 p.evaluate('navigator.serviceWorker.ready')
 assert p.evaluate('!!navigator.serviceWorker.controller')
 c.set_offline(True)
 p.select_option('[data-hr-body] [name=kind]','advance')
 p.fill('[data-hr-body] [name=month]','2026-08')
 p.select_option('[data-hr-body] [name=source]',index=1)
 p.select_option('[data-hr-body] [name=paper]','110')
 p.click('[data-hr=prepare]')
 unlock()
 p.locator('[data-hr=pdf], [data-hr-msg]:not(:empty)').first.wait_for()
 assert p.locator('[data-hr=pdf]').count(),p.inner_text('[data-hr-msg]')
 snap="""async()=>{const d=await(await import('./js/db.js')).dumpAll();return JSON.stringify([d.payroll_entries,d.bank_movements,d.cash_records,d.izin_kayitlari,d.work_records])}"""
 before=p.evaluate(snap)
 for n in [1,2]:
  with p.expect_download() as ev:p.click('[data-hr=pdf]')
  ev.value.save_as(out/('copy%d.pdf'%n))
 assert (out/'copy1.pdf').read_bytes()==(out/'copy2.pdf').read_bytes() and p.evaluate(snap)==before
 p.locator('[data-output] summary').click()
 p.fill('[data-output] [name=secret]','TEST-private-165')
 p.fill('[data-output] [name=review]','2099-01-01')
 p.click('[data-hr=archive]')
 unlock()
 p.locator('[data-hr-msg]:not(:empty)').wait_for()
 assert 'arşivlendi' in p.inner_text('[data-hr-msg]'),p.inner_text('[data-hr-msg]')
 tab(6)
 p.fill('[data-hr-body] [name=secret]','TEST-private-165')
 with p.expect_download() as ev:
  p.locator('[data-hr^=open]').first.click()
  unlock()
 ev.value.save_as(out/'archive.pdf')
 assert (out/'archive.pdf').read_bytes()==(out/'copy1.pdf').read_bytes()
 print('vault, offline repeat PDF PASS',flush=True)
 reports={}
 for k in result['templates']:
  for paper in (['A4','110'] if k in ['excuse','payment','advance'] else ['A4']):
   content=p.evaluate("""async ([pid,key,paper])=>{
    const C=await import('./js/personnel-legal/centre.js'),D=await import('./js/db.js'),d=await D.dumpAll(),p=d.personnel.find(x=>x.id===pid),period='2026-08',rows=C.sources(d,p,key,period);
    const extra={verified:true,...Object.fromEntries((C.extraFields[key]||[]).map((name,i)=>[name,key==='slip'?(i===0?'TEST BORDRO':i===1?'2026-08-10':i===2?'3000':i===12?'500':i===14?'2500':'0'):'TEST Şantiye İşyeri']))};
    const spec=C.makePersonnelSpec(d,{pid,key,paper,period,sourceId:rows?.[0]?.id,extra,company:{title:'TEST İşletme',phone:'TEST Tel'}});
    const blob=await(await import('./js/document-engine.js')).buildDocument(spec);
    return await new Promise(resolve=>{const r=new FileReader();r.onload=()=>resolve(r.result.split(',')[1]);r.readAsDataURL(blob)});
   }""",[pid,k,paper])
   f=out/(k+paper+'.pdf')
   f.write_bytes(base64.b64decode(content))
   pdf=PdfReader(f)
   if paper=='110':assert len(pdf.pages)==1,k
   text=' '.join(' '.join(page.extract_text() for page in pdf.pages).split())
   assert 'TEST Şule Işık' in text and 'İMZASIZ' in text and 'TASLAK' in text and 'TEST Eski' not in text,(k,text[:400])
   assert all(abs(float(page.mediabox.width)-(595.28 if paper=='A4' else 311.81))<.2 for page in pdf.pages),k
   if k=='register':assert all(s in text for s in ('Çalışılmayan günler','Askerlik','Fiilî dönüş','İşçi imzası'))
   if k=='training':assert 'dış kurum' in text
   reports[f.name]={'pages':len(pdf.pages),'sha256':hashlib.sha256(f.read_bytes()).hexdigest()}
 assert len(reports)==25 and p.evaluate(snap)==before
 (out/'pdf.json').write_text(json.dumps(reports,indent=2))
 print('25 PDF variants PASS',flush=True)
 customer_pdf=p.evaluate("""async()=>{
 const {unpricedReconciliationSpec}=await import('./js/unpriced-reconciliation.js');
 const spec=unpricedReconciliationSpec({customer_id:'TEST',date_from:'2026-08-01',date_to:'2026-08-31',items:[{date:'2026-08-03',unit:'Saat',quantity:4,work_type:'TEST Çalışma',personnel_name:'TEST Şule Işık',salary:38951,identity_number:'TEST-GİZLİ',fuel_cost:49217,internal_note:'TEST ÖZLÜK',health:'TEST SAĞLIK'}]},{customers:{TEST:'TEST Alıcı'},sites:{}});
 const blob=await(await import('./js/document-engine.js')).buildDocument(spec);
 return await new Promise(resolve=>{const r=new FileReader();r.onload=()=>resolve(r.result.split(',')[1]);r.readAsDataURL(blob)});
 }""")
 customer=out/'customer.pdf'
 customer.write_bytes(base64.b64decode(customer_pdf))
 text=' '.join(page.extract_text() for page in PdfReader(customer).pages)
 assert 'TEST Alıcı' in text and all(x not in text for x in ('Şule','38951','GİZLİ','49217','ÖZLÜK','SAĞLIK')),text
 assert p.evaluate("""async()=>{
 const D=await import('./js/db.js'),d=await D.dumpAll(),row=d.documents.find(x=>x.personnel_vault&&!x.voids);
 try{await D.saveExisting('documents',row,{doc_no:'TEST UPDATE'});return false}catch{}
 return (await D.get('documents',row.id)).doc_no===row.doc_no;
 }""")
 p.once('dialog',lambda dialog:dialog.accept('TEST iptal'))
 p.locator('[data-hr^=cancel]').first.click()
 unlock()
 p.get_by_text('İptal kaydedildi',exact=True).wait_for()
 assert p.evaluate("""async()=>{const rows=(await(await import('./js/db.js')).getAll('documents')).filter(x=>x.personnel_vault);return rows.length===2&&rows.some(x=>rows.some(r=>r.id===x.voids))}""")
 backup=p.evaluate("""async()=>{
 const D=await import('./js/db.js'),B=await import('./js/backup.js'),M=await import('./js/central-mirror-core.js');
 await D.metaSet('device_install_id','TEST_device165');
 const snapshot=await D.readSnapshot(),plan=await M.prepareMirror(snapshot);
 const row=snapshot.data.documents.find(x=>x.personnel_vault&&!x.voids);
 if(!plan.manifest.files.some(x=>x.sha256===row.vault_sha256))throw Error('mirror');
 const obj=await B.fullBackup(D);
 if(!obj.attachments.length||atob(obj.attachments[0].base64).slice(0,5)!=='SPBK1')throw Error('encrypted attachment');
 return obj;
 }""")
 c.set_offline(False)
 p.goto(base+'robots.txt?db=TEST_hr_restore_'+uuid.uuid4().hex[:10])
 restored=p.evaluate("""async obj=>{
 const D=await import('./js/db.js'),B=await import('./js/backup.js');
 const broken=structuredClone(obj),doc=broken.data.documents.find(r=>r.personnel_vault&&!r.voids);
 doc.linked={store:'payroll_entries',id:'TEST-missing'};
 const before=JSON.stringify(await D.dumpAll());
 let rejected=false;
 try{await B.restoreBackup(D,broken)}catch(e){rejected=e.code==='RESTORE_VAULT'}
 if(!rejected||before!==JSON.stringify(await D.dumpAll()))throw Error('Broken link altered destination');
 await B.restoreBackup(D,obj);
 const d=await D.dumpAll(),row=d.documents.find(x=>x.personnel_vault&&!x.voids),a=await D.get('attachments',row.vault_attachment);
 return [d.personnel.length,d.payroll_entries.length,d.izin_kayitlari.length,await a.blob.slice(0,5).text()];
 }""",backup)
 assert restored==[2,3,6,'SPBK1'],restored
 assert not errors,errors
 print('personnel165 PASS · private archive, mirror plan, backup & restore',flush=True)
 b.close()
