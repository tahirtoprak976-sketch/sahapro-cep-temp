"""Synthetic-only, actual IDB/UI transactions, PDF bytes and receipt-source races."""
import argparse,base64,io,json,uuid
from pathlib import Path
from urllib.parse import urlparse
from playwright.sync_api import sync_playwright
from pypdf import PdfReader
ap=argparse.ArgumentParser();ap.add_argument('url',nargs='?',default='http://localhost:8862/');ap.add_argument('--artifacts',default='/tmp/solo-fuel-statement162');a=ap.parse_args();base=a.url.rstrip('/')+'/';assert urlparse(base).hostname in ('localhost','127.0.0.1');out=Path(a.artifacts);out.mkdir(parents=True,exist_ok=True)
with sync_playwright() as pw:
 b=pw.chromium.launch(executable_path='/usr/bin/chromium',args=['--no-sandbox']);c=b.new_context(viewport={'width':360,'height':800},service_workers='block');c.add_init_script("localStorage.setItem('sp_role','boss')");errors=[];external=[]
 def route(r):
  if urlparse(r.request.url).hostname in ('localhost','127.0.0.1'):r.continue_()
  else:external.append(r.request.url);r.abort()
 c.route('**/*',route);p=c.new_page();p.on('pageerror',lambda e:errors.append(str(e)));app=base+'index.html?db=TEST_fuel_statement162_'+uuid.uuid4().hex
 def view(h):
  if p.url==app+h:p.reload()
  else:p.goto(app+h)
  p.wait_for_selector('#screen[data-view-ready="1"]')
 def business():return p.evaluate("async()=>{const d=await(await import('./js/db.js')).dumpAll(),C=await import('./js/core.js');return JSON.stringify(Object.fromEntries(C.ENTITY_STORES.filter(s=>s!=='audit_log').map(s=>[s,d[s]])))}")
 view('#/daha')
 ids=p.evaluate("""async()=>{const d=await import('./js/db.js');const c=await d.saveNew('customers',{name:'TEST Litre Client',fuel_rules:[{id:'TEST_RULE',per:75,unit:'Sefer',match:'',only_pay:true}]},'TEST'),v=await d.saveNew('vehicles',{name:'TEST Litre Truck',type:'Kamyon'},'TEST'),person=await d.saveNew('personnel',{name:'TEST Litre Driver'},'TEST');
 for(const quantity of [4,4,1])await d.saveNew('work_records',{date:'2026-12-01',customer_id:c.id,vehicle_id:v.id,personnel_id:person.id,work_type:'Hafriyat Nakliye',unit:'Sefer',quantity,customer_fuel_allowance_l:quantity*75,fuel_rule_id:'TEST_RULE',price_snapshot:{unit_price:0,amount:0,kdv_rate:0,kdv_included:false,price_source:'Mazot karşılığı',fuel_liters_per_unit:75}},'TEST');
 const channel=crypto.randomUUID();await d.metaSet('remote_approved_authority',{enabled:true,channel});return {c:c.id,v:v.id,person:person.id,channel};}""")
 before=business();packet={'format':'SAHAPRO_FUEL_DELIVERY_V1','id':str(uuid.uuid4()),'approved':{'confirmed':True,'at':p.evaluate('new Date().toISOString()'),'summary':'TEST real525L next-day receipt; local review mandatory'},'customer':'TEST Litre Client','receipts':[{'source_key':'TEST_RECEIPT_525','date':'2026-12-02','liters':525,'allocations':[{'target':'vehicle','vehicle':'TEST Litre Truck','personnel':'TEST Litre Driver','liters':525}],'description':'TEST delivery only'}]}
 staged=p.evaluate("async({packet,channel})=>await(await import('./js/remote-approved-db.js')).commitApprovedPacket(packet,channel,{canWrite:()=>true})",{'packet':packet,'channel':ids['channel']});assert staged['status']=='review' and business()==before
 view('#/gecmis');card=p.locator('[data-fuel-delivery="'+packet['id']+'"]');card.wait_for();assert not card.locator('[name=selected]').is_checked() and card.locator('button').is_disabled();assert '675 L' in card.inner_text() and '150 L' in card.inner_text()
 card.locator('[name=selected]').check();card.locator('button').click();card.wait_for(state='detached')
 proof=p.evaluate("""async id=>{const d=await(await import('./js/db.js')).dumpAll(),F=await import('./js/customer-fuel-statement.js'),R=await import('./js/customer-report.js'),A=await import('./js/assistant-rules.js'),D=await import('./js/document-engine.js');const opts={from:'2026-12-02',to:'2026-12-02',today:'2026-12-03'},s=F.customerFuelStatement(d,id,opts),r=R.customerReportData(d,id,opts),spec=R.customerReportSpec(r),blob=await D.buildDocument(spec),bytes=new Uint8Array(await blob.arrayBuffer());let str='';for(let i=0;i<bytes.length;i+=32768)str+=String.fromCharCode(...bytes.subarray(i,i+32768));return {statement:s,summary:F.fuelStatementSummary(s),text:A.fuelStatementText(d,id,opts),pdf:btoa(str),first:F.customerFuelStatement(d,id,{...opts,from:'2026-12-01',to:'2026-12-01'}).closing_balance_l,work:d.work_records.length,fuel:d.fuel_records.length,cash:d.cash_records,cari:d.cari_movements};}""",ids['c'])
 s=proof['statement'];assert [s['opening_balance_l'],s['period_earned_l'],s['period_received_l'],s['closing_balance_l'],s['current_balance_l']]==[675,0,525,150,150] and proof['first']==675
 assert proof['work']==3 and proof['fuel']==1 and not proof['cash'] and not proof['cari']
 pdf=base64.b64decode(proof.pop('pdf'));(out/'TEST_litre_statement.pdf').write_bytes(pdf);pdftext=' '.join(' '.join(page.extract_text() or '' for page in PdfReader(io.BytesIO(pdf)).pages).split());(out/'TEST_litre_statement.txt').write_text(pdftext)
 for label,value in proof['summary']:assert label in pdftext and value in pdftext and label+': '+value in proof['text'],(label,value,pdftext)
 assert packet['id'] not in pdftext and ids['c'] not in pdftext
 # Same permanent source, changed UUID and tank/vehicle allocation: never writes.
 snapshot=business();duplicate=json.loads(json.dumps(packet));duplicate['id']=str(uuid.uuid4());duplicate['receipts'][0]['allocations']=[{'target':'tank','vehicle':None,'personnel':'TEST Litre Driver','liters':300},{'target':'vehicle','vehicle':'TEST Litre Truck','personnel':'TEST Litre Driver','liters':225}]
 blocked=p.evaluate("""async({packet,channel})=>{const X=await import('./js/fuel-delivery-core.js'),d=await(await import('./js/db.js')).dumpAll();try{X.fuelDeliveryPlan(packet,d);return false}catch(e){return e.code==='FUEL_SOURCE_CONFLICT'}}""",{'packet':duplicate,'channel':ids['channel']});assert blocked and business()==snapshot
 # Two pending packets for the same new external receipt race in real IDB.
 race=json.loads(json.dumps(packet));race['id']=str(uuid.uuid4());race['receipts'][0].update(source_key='TEST_RACE_20',date='2026-12-03',liters=20);race['receipts'][0]['allocations'][0]['liters']=20
 raced=p.evaluate("""async({packet,channel})=>{const D=await import('./js/db.js'),F=await import('./js/fuel-delivery-core.js'),B=await import('./js/fuel-delivery-db.js');const other=structuredClone(packet);other.id=crypto.randomUUID();await B.stageFuelDelivery(packet,channel,{canWrite:()=>true});await B.stageFuelDelivery(other,channel,{canWrite:()=>true});const d=await D.dumpAll(),choices=[packet,other].map(p=>({selected:true,signature:F.fuelDeliveryPlan(p,d).signature}));const results=await Promise.allSettled([packet,other].map((p,i)=>B.saveFuelDeliveryReview(p.id,choices[i],{localApproval:true,canWrite:()=>true})));return {saved:results.filter(r=>r.status==='fulfilled').length,rejected:results.filter(r=>r.status==='rejected').length,fuel:(await D.getAll('fuel_records')).length};}""",{'packet':race,'channel':ids['channel']});assert raced=={'saved':1,'rejected':1,'fuel':2},raced
 excess=json.loads(json.dumps(packet));excess['id']=str(uuid.uuid4());excess['receipts'][0].update(source_key='TEST_EXCESS_1000',date='2026-12-04',liters=1000);excess['receipts'][0]['allocations'][0]['liters']=1000
 p.evaluate("async({packet,channel})=>await(await import('./js/fuel-delivery-db.js')).stageFuelDelivery(packet,channel,{canWrite:()=>true})",{'packet':excess,'channel':ids['channel']});view('#/gecmis');card=p.locator('[data-fuel-delivery="'+excess['id']+'"]');assert 'Fazla alınan mazot' in card.inner_text() and '870 L' in card.inner_text();assert not card.locator('[name=selected]').is_checked() and not card.locator('[name=excess]').is_checked();card.locator('[name=selected]').check();assert card.locator('button').is_disabled();snapshot=business()
 denied=p.evaluate("""async packet=>{const d=await(await import('./js/db.js')).dumpAll(),F=await import('./js/fuel-delivery-core.js'),B=await import('./js/fuel-delivery-db.js');try{await B.saveFuelDeliveryReview(packet.id,{selected:true,signature:F.fuelDeliveryPlan(packet,d).signature},{localApproval:true,canWrite:()=>true});return false}catch(e){return /Fazla alınan/.test(e.message)}}""",excess);assert denied and business()==snapshot
 card.locator('[name=excess]').check();card.locator('button').click();card.wait_for(state='detached')
 balance=p.evaluate("async id=>(await import('./js/customer-fuel-statement.js')).customerFuelStatement(await(await import('./js/db.js')).dumpAll(),id).current_balance_l",ids['c']);assert balance==-870
 for width in [320,360,390,768]:p.set_viewport_size({'width':width,'height':800});assert p.evaluate('document.documentElement.scrollWidth<=innerWidth+1')
 assert not errors and not external,(errors,external)
 (out/'result.json').write_text(json.dumps({'requiredScenario':[675,675,0,525,150],'firstDayUnchanged':675,'pdfTextParity':True,'race':raced,'negativeBalance':balance,'errors':errors},ensure_ascii=False,indent=2))
 print('fuel_statement162 PASS: real IDB staged-only/unchecked approval,675->150 with next-day no-work receipt, actual PDF/text parity, source allocation duplicate blocked, atomic race1saved1rejected, explicit negative-balance approval, mobile widths')
 b.close()
