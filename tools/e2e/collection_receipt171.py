"""Synthetic mocked-reader + actual IDB receipt draft/payment; no real API requests."""
import base64,io,json,sys,uuid
from PIL import Image
from urllib.parse import urlsplit
from playwright.sync_api import sync_playwright
url=sys.argv[1] if len(sys.argv)>1 else 'http://127.0.0.1:8873/'
assert urlsplit(url).hostname in ('localhost','127.0.0.1')
buf=io.BytesIO();Image.new('RGB',(20,20),'purple').save(buf,format='PNG');raw=buf.getvalue()
text='TEST Dekont\n16.12.2026\nTutar 1200 TL\nHavale işlemi başarılı'
plan={'photo_texts':[text],'collections':[{'date':'2026-12-16','customer_id':'TEST_C','amount':1200,'method':'Havale','photo':0}]}
with sync_playwright() as pw:
 b=pw.chromium.launch(executable_path='/usr/bin/chromium',args=['--no-sandbox']);c=b.new_context(service_workers='block',viewport={'width':390,'height':850});c.add_init_script("localStorage.setItem('sp_role','boss')");calls=[];external=[]
 def route(r):
  if r.request.url.startswith('https://generativelanguage.googleapis.com/'):
   calls.append(r.request.url);r.fulfill(status=200,content_type='application/json',body=json.dumps({'candidates':[{'content':{'parts':[{'text':json.dumps(plan)}]},'finishReason':'STOP'}]}))
  elif r.request.url.startswith(url):r.continue_()
  else:external.append(r.request.url);r.abort()
 c.route('**/*',route);p=c.new_page();errors=[];p.on('pageerror',lambda e:errors.append(str(e)));app=url+'index.html?db=TEST_receipt171_'+uuid.uuid4().hex
 p.goto(app+'#/daha');p.wait_for_selector('#screen[data-view-ready="1"]')
 p.evaluate("""async()=>{const d=await import('./js/db.js');await d.put('customers',{id:'TEST_C',name:'TEST buyer'});for(const[k,v]of Object.entries({gemini_key:'TEST_NOT_REAL',gemini_model:'TEST_MODEL',gemini_consent:true,gemini_daily_limit:20}))await d.metaSet(k,v)}""")
 p.goto(app+'#/akilli-asistan');p.wait_for_selector('#screen[data-view-ready="1"]');p.fill('[data-msg]','TEST buyer havale dekontunu kontrol et');p.set_input_files('[data-photos]',{'name':'TEST-original.png','mimeType':'image/png','buffer':raw});p.click('[data-ask]');p.wait_for_selector('[data-collection-receipt]');p.wait_for_function("()=>document.querySelector('[data-receipt-state]')?.textContent.includes('saklandı')",timeout=30000)
 assert not p.locator('[data-kind=collection] [data-pick]').is_checked()
 assert p.locator('[data-receipt-preview] img').count()==1
 assert p.evaluate("async()=>(await(await import('./js/db.js')).getAll('cash_records')).length")==0
 # Inline bank creation never saves the payment and never loses its original.
 p.click('[data-bank-add]');p.fill('[data-bname]','TEST receiving bank');p.fill('[data-bbalance]','0');p.click('[data-bsave]');p.wait_for_function("()=>document.querySelector('[name=bank]')?.value.length>0")
 assert p.evaluate("async()=>(await(await import('./js/db.js')).getAll('cash_records')).length")==0
 p.wait_for_function("async()=>{const d=await import('./js/db.js');return (await d.getAll('drafts')).some(r=>r.form.startsWith('assistant-collection-receipt171:')&&r.values.fields.bank)}")
 # Reload without any model request; resume original and fields, always unchecked.
 prior=len(calls);p.reload();p.wait_for_selector('[data-receipt-resumes] button');p.click('[data-receipt-resumes] button');p.wait_for_selector('[data-receipt-preview] img');assert len(calls)==prior
 assert not p.locator('[data-kind=collection] [data-pick]').is_checked();assert p.input_value('[name=amount]')=='1200';assert p.input_value('[name=bank]')
 p.locator('[data-kind=collection] [data-pick]').check();p.click('[data-save]');p.wait_for_selector('.assistant-receipt',timeout=15000);assert p.locator('[data-receipt-resumes]').count()==0
 result=p.evaluate(r'''async base64=>{
 const db=await import('./js/db.js'),{customerBankReceipt}=await import('./js/enterprise-db.js');const check=(v,m)=>{if(!v)throw Error(m)},reject=async f=>{try{await f();}catch{return;}throw Error('Expected rejection')};
 const snap=await db.dumpAll();snap.attachments=await db.getAll('attachments');const cash=snap.cash_records[0],a=snap.attachments[0];for(const s of ['cash_records','bank_movements','cari_movements','attachments'])check(snap[s].length===1,'wrong count '+s);
 check(btoa(String.fromCharCode(...new Uint8Array(await a.blob.arrayBuffer())))===base64,'original changed');
 const file=new File([a.blob],'renamed.png',{type:'image/png'}),f={date:cash.date,customer_id:cash.customer_id,bank_account_id:cash.bank_account_id,amount:cash.amount,receipt_file:file};
 const repeat=await customerBankReceipt(f,'TEST-other-message');check(repeat._existing,'same file duplicated');await reject(()=>customerBankReceipt({...f,amount:1201},'TEST-other-amount'));
 const distinct=new File([new TextEncoder().encode('%PDF-1.4\nTEST\nstartxref\n0\n%%EOF')],'TEST.pdf',{type:'application/pdf'});
 let injected=false;const original=IDBObjectStore.prototype.add;IDBObjectStore.prototype.add=function(...args){if(this.name==='attachments'){injected=true;throw Error('TEST attachment failure');}return original.apply(this,args)};
 try{await reject(()=>customerBankReceipt({...f,receipt_file:distinct},'TEST-rollback'));}finally{IDBObjectStore.prototype.add=original;}
 check(injected,'attachment failure path not reached');
 const after=await db.dumpAll();after.attachments=await db.getAll('attachments');for(const s of ['cash_records','bank_movements','cari_movements','attachments'])check(after[s].length===1,'rollback failed '+s);
 const attached=await customerBankReceipt({...f,receipt_file:distinct,existing_cash_id:cash.id},'TEST-existing-binding');check(attached._attachment_added,'existing attachment missing');check((await db.getAll('cash_records')).length===1,'binding wrote money');check((await db.getAll('attachments')).length===2,'binding attachment count');
 const parallel=await Promise.all([customerBankReceipt({...f,receipt_file:distinct},'TEST-race-a'),customerBankReceipt({...f,receipt_file:distinct},'TEST-race-b')]);check(parallel.every(x=>x._existing),'same file race');check((await db.getAll('cash_records')).length===1,'race wrote money');
 const backup=await(await import('./js/backup.js')).fullBackup(db);check(backup.attachments.find(x=>x.id===a.id)?.base64===base64,'backup original missing');
 return {cash_id:cash.id,original:true,atomic_rollback:true,same_file_retry:true,changed_amount_rejected:true,backup_original:true,existing_payment_attachment_without_money:true,concurrent_duplicate:true};
 }''',base64.b64encode(raw).decode())
 p.goto(app+'#/kasa/'+result['cash_id']);p.wait_for_selector('[data-safe-attachment]');assert p.locator('[data-safe-attachment] img').count()==1
 assert not errors,errors;assert not external,external
 print(json.dumps({**result,'mock_calls':len(calls),'reload_without_model':True,'detail_original':True,'no_payment_before_approval':True}));b.close()
