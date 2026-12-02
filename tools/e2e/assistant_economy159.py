"""Physical mocked transport, reversible quotes, scoped media context, no business writes."""
import sys,json,uuid
from playwright.sync_api import sync_playwright
U=sys.argv[1] if len(sys.argv)>1 else 'http://127.0.0.1:8879/'
with sync_playwright() as w:
 b=w.chromium.launch(executable_path='/usr/bin/chromium',args=['--no-sandbox']);c=b.new_context(viewport={'width':360,'height':800});c.add_init_script("localStorage.setItem('sp_role','boss')");p=c.new_page();errors=[];p.on('pageerror',lambda e:errors.append(str(e)));calls=[];mode='agent';ids={}
 def mock(r):
  body=json.loads(r.request.post_data);calls.append(body);text=body['contents'][0]['parts'][-1]['text'];quote=text.split('<mesaj>\n')[-1].split('\n</mesaj>')[0]
  if mode=='agent':parts=[{'functionCall':{'name':'prepare_plan','args':{'goal':'TEST iş hazırla','plan_json':json.dumps({'works':[{'customer_id':ids['customer'],'vehicle_id':ids['vehicle'],'quantity':2,'unit':'Saat','work_type':'Makine Çalışması','quote':quote}]})}}}]
  else:parts=[{'text':json.dumps({'collections':[{'customer_id':ids['customer'],'amount':2000,'date':ids['today'],'quote':quote}],'photo_texts':['34 TT 9999 40 litre motorin'],'fuel':[{'date':ids['today'],'vehicle_id':None,'photo':0,'liters':40,'total':None,'source':'Akaryakıt İstasyonu'}]})}]
  r.fulfill(status=200,content_type='application/json',body=json.dumps({'candidates':[{'content':{'parts':parts},'finishReason':'STOP'}]}))
 c.route('https://generativelanguage.googleapis.com/**',mock)
 url=U+'index.html?db=TEST_assistant159_'+uuid.uuid4().hex;p.goto(url+'#/daha');p.wait_for_selector('#screen[data-view-ready="1"]')
 ids=p.evaluate("""async()=>{const d=await import('./js/db.js'),C=await import('./js/core.js');for(const[k,v]of Object.entries({gemini_key:'TEST',gemini_model:'TEST-model',gemini_consent:true,gemini_daily_limit:50}))await d.metaSet(k,v);await d.put('customers',{id:'TEST_C',name:'Atlas İnşaat',phone:'05321234567'});await d.put('customers',{id:'TEST_OTHER',name:'Ayrık Yapı'});await d.put('vehicles',{id:'TEST_V',name:'Sentetik Vinç',plate:'34 TT 9999'});return {customer:'TEST_C',vehicle:'TEST_V',today:C.todayStr()}}""")
 snap="async()=>JSON.stringify(await(await import('./js/db.js')).dumpAll())";before=p.evaluate(snap);p.goto(url+'#/akilli-asistan');p.wait_for_function("()=>document.querySelector('[data-ask]')?.disabled===false")
 p.fill('[data-msg]','Atlas İnşaat Sentetik Vinç 2 saat çalıştı');p.click('[data-ask]');p.wait_for_selector('[data-kind=work]');p.wait_for_function("()=>document.querySelector('[data-ask]')?.disabled===false")
 assert len(calls)==1;encoded=json.dumps(calls[0],ensure_ascii=False);assert 'Atlas İnşaat' not in encoded and 'Sentetik Vinç' not in encoded and '34 TT 9999' not in encoded and 'Ayrık Yapı' not in encoded
 assert p.locator('[data-kind=work] [name=customer]').input_value()=='TEST_C';assert p.locator('[data-kind=work] [name=quantity]').input_value()=='2';assert '1 API isteği' in p.locator('[data-request-usage]').inner_text() and '1 araç turu' in p.locator('[data-request-usage]').inner_text();assert p.evaluate(snap)==before
 p.fill('[data-msg]','Merhaba');p.click('[data-ask]');p.wait_for_function("()=>document.querySelector('[data-ask]')?.disabled===false");assert '0 API isteği' in p.locator('[data-request-usage]').inner_text() and len(calls)==1
 # Fresh isolated media turn: full unrelated directory must never reappear in JSON mode.
 p.reload();p.wait_for_function("()=>document.querySelector('[data-ask]')?.disabled===false");mode='media';p.fill('[data-msg]','Atlas İnşaat bugün 2000 TL nakit ödedi');p.set_input_files('[data-addphotos]',{'name':'TEST_receipt.pdf','mimeType':'application/pdf','buffer':b'%PDF-1.4\nTEST synthetic only\nstartxref\n0\n%%EOF'});p.wait_for_selector('[data-thumbs] [data-rm]');p.wait_for_function("()=>document.querySelector('[data-ask]')?.disabled===false")
 p.click('[data-ask]');p.wait_for_selector('[data-kind=collection]');p.wait_for_function("()=>document.querySelector('[data-ask]')?.disabled===false");encoded=json.dumps(calls[-1],ensure_ascii=False);assert 'Atlas İnşaat' not in encoded and 'Ayrık Yapı' not in encoded;assert any('inlineData' in x for x in calls[-1]['contents'][0]['parts']);assert 'maskelenmez' in p.locator('[data-media-privacy]').inner_text();assert not p.locator('[data-kind=collection] input[type=checkbox]').first.is_checked();assert p.locator('[data-kind=fuel] [name=vehicle]').input_value()=='TEST_V';assert p.evaluate(snap)==before
 # Attachment-heavy composer must not intercept the existing options controls.
 p.locator('[data-assistant-tools] > summary').click();p.locator('[data-chat-context]').uncheck();p.locator('[data-chat-context]').check()
 for width in [320,360,390,768]:p.set_viewport_size({'width':width,'height':800});assert p.evaluate('document.documentElement.scrollWidth<=innerWidth+1')
 assert not errors,errors;print('assistant economy159 PASS: masked real transport and restored exact source; agent1/local0/media1; sensitive collection unchecked; unrelated directory absent; raw PDF warning; no business writes; responsive');b.close()
