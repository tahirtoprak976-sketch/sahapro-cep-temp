"""Assistant command center: local answers/search and customer-scoped drafts; no real model or business writes."""
import sys,json,uuid
from io import BytesIO
from pathlib import Path
from PIL import Image
from urllib.parse import urlparse
from urllib.request import urlopen
from playwright.sync_api import sync_playwright
U=(sys.argv[1]if len(sys.argv)>1 else 'http://localhost:8841/').rstrip('/')+'/';assert urlparse(U).hostname in ('localhost','127.0.0.1')
with sync_playwright()as w:
 b=w.chromium.launch(executable_path='/usr/bin/chromium',args=['--no-sandbox']);c=b.new_context(viewport={'width':390,'height':850},service_workers='block');c.add_init_script("localStorage.setItem('sp_role','boss')");p=c.new_page();errors=[];calls=[];p.on('pageerror',lambda e:errors.append(str(e)));p.route('https://generativelanguage.googleapis.com/**',lambda r:(calls.append(r.request.url),r.abort()))
 # Inject the served tree, not candidate imports into an unchanged baseline.
 with urlopen(U+'js/db.js',timeout=10) as response:source=response.read().decode('utf-8')
 needle='  return wrap(tx(db, store, "readonly").get(id));';assert source.count(needle)==1
 source=source.replace(needle,"  const result=await wrap(tx(db,store,'readonly').get(id));if(store==='customers'&&id==='C'&&globalThis.TEST_customer_gate&&!document.querySelector('[data-ask]')?.disabled){globalThis.TEST_customer_waiting=true;await TEST_customer_gate;}return result;")
 c.route('**/js/db.js',lambda r:r.fulfill(status=200,content_type='text/javascript',body=source))
 p.goto(U+'index.html?db=TEST_hub110_'+uuid.uuid4().hex+'#/akilli-asistan');p.wait_for_selector('#screen[data-view-ready="1"]')
 assert p.locator('[data-assistant-hub]').count()==1,'Assistant must have an executable command center and independent result panel'
 for width in [320,390]:
  p.set_viewport_size({'width':width,'height':850});p.evaluate('scrollTo(0,0)');p.wait_for_function("()=>document.querySelector('[data-composer]').classList.contains('fixed')&&Math.abs(document.querySelector('[data-composer]').getBoundingClientRect().width-document.querySelector('[data-assistant-page]').getBoundingClientRect().width)<1")
  assert p.evaluate("()=>document.querySelector('[data-hub-task=work] b').getBoundingClientRect().bottom<=document.querySelector('[data-composer]').getBoundingClientRect().top"),'First task title must be visible above the message box on a phone'
 p.evaluate("""async()=>{const d=await import('./js/db.js'),C=await import('./js/core.js');for(const[store,rows]of Object.entries({customers:[{id:'P',name:'Akarsu TEST'},{id:'C',name:'Çatı TEST',parent_customer_id:'P',phone:'05320000000'}],sites:[{id:'S',name:'Doğu TEST',customer_id:'C',address:'TEST sokak 17'}],vehicles:[{id:'V',name:'Makine TEST',plate:'34TT999',type:'JCB'}],aliases:[{id:'A',alias:'Kısa TEST',target_type:'customer',target_id:'C'}],work_records:[{id:'W',date:C.todayStr(),customer_id:'C',site_id:'S',vehicle_id:'V',work_type:'JCB Çalışması',quantity:3,unit:'Saat',description:'TEST <img src=x onerror=window.TEST_xss=1> kaynak'}]}))for(const row of rows)await d.put(store,row);}""")
 business=lambda:p.evaluate("async()=>await(await import('./js/db.js')).dumpAll()")
 snapshot=lambda:p.evaluate("async()=>{const s=await(await import('./js/db.js')).readSnapshot({attachments:true,meta:true,drafts:true});delete s.captured_at;return s;}")
 before=business();full=snapshot()
 p.click('[data-hub-task=today]');p.wait_for_selector('.assistant-hub-answer');assert '1 iş' in p.locator('[data-hub-output]').inner_text() and '3 Saat' in p.locator('[data-hub-output]').inner_text();assert snapshot()==full
 assert not p.evaluate("(async()=>{const r=await import('./js/update-safety.js');return r.updateRisk(document.querySelector('#screen')).unsaved})()")
 p.fill('[data-msg]','TEST korunacak mesaj')
 p.evaluate("""async()=>{
  const db=await import('./js/db.js'), deadline=performance.now()+5000;
  while(performance.now()<deadline){
   if(await db.metaGet('assistant_draft')==='TEST korunacak mesaj')return;
   await new Promise(resolve=>setTimeout(resolve,25));
  }
  throw Error('Assistant draft was not committed before the read-only check');
 }""")
 full=snapshot()
 p.click('[data-hub-task=payments]');p.wait_for_selector('.assistant-hub-answer');assert 'Kayıtlı' in p.locator('[data-hub-title]').inner_text() or 'ödeme' in p.locator('[data-hub-title]').inner_text().lower();assert p.input_value('[data-msg]')=='TEST korunacak mesaj' and snapshot()==full
 p.click('[data-hub-close]');p.fill('[data-msg]','');p.click('[data-hub-group=records]');p.click('[data-hub-task=sites]');p.wait_for_selector('[data-hub-record-list]');p.fill('[data-hub-record-query]','Doğu TEST');p.locator('[data-hub-record]').wait_for();assert p.locator('[data-hub-record]').count()==1;p.click('[data-hub-record]');p.wait_for_selector('[data-hub-customer-work]');assert 'Çatı TEST (Akarsu TEST)' in p.locator('[data-hub-output]').inner_text();p.evaluate('()=>{TEST_customer_gate=new Promise(r=>globalThis.TEST_customer_release=r);}');p.click('[data-hub-customer-work]');p.wait_for_function('()=>globalThis.TEST_customer_waiting===true');p.wait_for_selector('[data-review-overview]');p.locator('[data-kind=work] [data-record-details]').evaluate('e=>e.open=true');p.select_option('[data-kind=work] [name=customer]','P');p.evaluate('TEST_customer_release()');p.wait_for_function("()=>document.querySelector('[data-hub-customer-work]')&&!document.querySelector('[data-assistant-hub]').hasAttribute('aria-busy')&&!document.querySelector('[data-ask]').disabled");assert p.input_value('[data-kind=work] [name=customer]')=='P','Delayed source read must not overwrite a manual customer selection'
 p.click('[data-hub-customer-work]');p.wait_for_selector('.sheet');p.click('.sheet [data-x="1"]');p.wait_for_selector('[data-review-overview]');p.wait_for_function("()=>document.querySelector('[data-kind=work] [name=customer]')?.value==='C'&&!document.querySelector('[data-ask]').disabled")
 work=p.locator('[data-kind=work]');work.locator('[data-record-details]').evaluate('e=>e.open=true');assert work.locator('[name=customer]').input_value()=='C','Selected subcontractor must remain the debtor';assert work.locator('[name=site]').input_value()=='S';assert work.locator('[name=date]').input_value()=='' and not work.locator('[data-pick]').is_checked();work.locator('[name=description]').fill('TEST elle korunacak');work.locator('[name=description]').blur()
 p.click('[data-hub-toggle]');p.click('[data-hub-group=all]');p.click('[data-hub-task=today]');p.wait_for_selector('.assistant-hub-answer');assert work.locator('[name=description]').input_value()=='TEST elle korunacak' and not work.locator('[data-pick]').is_checked();assert business()==before
 p.fill('[data-hub-search]','tahsilat');p.click('[data-hub-task=collection]');p.wait_for_selector('.sheet');p.click('.sheet [data-x="0"]');assert work.locator('[name=description]').input_value()=='TEST elle korunacak' and business()==before
 p.click('[data-hub-task=collection]');p.wait_for_selector('.sheet');p.click('.sheet [data-x="1"]');p.wait_for_selector('[data-kind=collection]');p.wait_for_function("()=>!document.querySelector('[data-ask]').disabled");cash=p.locator('[data-kind=collection]');cash.locator('[data-record-details]').evaluate('e=>e.open=true');cash.locator('[name=amount]').fill('125');cash.locator('[name=amount]').blur();assert not cash.locator('[data-pick]').is_checked() and business()==before
 if p.locator('[data-hub-toggle]').get_attribute('aria-expanded')=='false':p.click('[data-hub-toggle]')
 p.fill('[data-hub-search]','');p.click('[data-hub-task=search]');p.wait_for_selector('[data-hub-store]');p.select_option('[data-hub-store]','customers');p.fill('[data-hub-record-query]','Kısa TEST');p.locator('[data-hub-record]').wait_for();assert p.locator('[data-hub-record]').count()==1 and 'Çatı TEST' in p.locator('[data-hub-record]').inner_text();assert cash.locator('[name=amount]').input_value()=='125'
 image=BytesIO();Image.new('RGB',(32,32),'green').save(image,format='PNG');p.locator('[data-addphotos]').set_input_files({'name':'TEST_hub.png','mimeType':'image/png','buffer':image.getvalue()});p.wait_for_selector('[data-thumbs] img');p.click('[data-hub-task=today]');p.wait_for_selector('.assistant-hub-answer');assert p.locator('[data-thumbs] img').count()==1 and cash.locator('[name=amount]').input_value()=='125';p.click('[data-hub-task=work]');p.wait_for_function("()=>document.querySelector('[data-hub-output]').textContent.includes('Ekleriniz korunuyor')");assert cash.locator('[name=amount]').input_value()=='125' and not cash.locator('[data-pick]').is_checked() and p.locator('[data-thumbs] img').count()==1 and business()==before
 p.fill('[data-msg]','TEST anlamsız bağımsız istek');p.click('[data-ask]');p.wait_for_selector('[data-assistant-request-error]');p.wait_for_function("()=>!document.querySelector('[data-ask]').disabled");assert cash.locator('[name=amount]').input_value()=='125' and not cash.locator('[data-pick]').is_checked() and p.locator('[data-thumbs] img').count()==1 and business()==before
 p.fill('[data-msg]','');p.fill('[data-hub-search]','');p.click('[data-hub-group=money]');p.click('[data-hub-task=bank]');p.wait_for_selector('.sheet');p.click('.sheet [data-x="0"]');assert '#/akilli-asistan' in p.url and cash.locator('[name=amount]').input_value()=='125' and not cash.locator('[data-pick]').is_checked() and p.locator('[data-thumbs] img').count()==1 and business()==before
 for width in [320,390,768,1280]:
  p.set_viewport_size({'width':width,'height':850});assert p.evaluate('document.documentElement.scrollWidth<=innerWidth+1'),width
 assert not p.evaluate('window.TEST_xss||false') and not calls and not errors,(calls,errors);p.set_viewport_size({'width':390,'height':850});p.screenshot(path='/tmp/assistant-hub110.png',full_page=True)
 print(json.dumps({'nativeQueriesReadOnlyIncludingMetadata':True,'sourceSearchWithAliases':True,'subcontractorAndSitePrefilledExplicitly':True,'unknownDateAndCollectionUnchecked':True,'manualFieldsAndMessagePreserved':True,'delayedPrefillRespectsManualCustomer':True,'cancelKeepsPreviousDraft':True,'leavingRequiresDraftConfirmation':True,'noKeyErrorKeepsDraft':True,'attachmentsNotSentOrRemoved':True,'businessWrites':0,'modelCalls':0,'pageErrors':errors}),flush=True);b.close()
