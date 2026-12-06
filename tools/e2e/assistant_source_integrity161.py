"""Synthetic phone flow, mocked Gemini only; no Save and no actual API credentials."""
import json,sys,uuid,time
from datetime import datetime,timezone
from playwright.sync_api import sync_playwright
U=(sys.argv[1] if len(sys.argv)>1 else 'http://127.0.0.1:8893/').rstrip('/')+'/'
with sync_playwright() as w:
 b=w.chromium.launch(executable_path='/usr/bin/chromium',args=['--no-sandbox'])
 c=b.new_context(viewport={'width':390,'height':844});c.add_init_script("localStorage.setItem('sp_role','boss');localStorage.setItem('sp_assistant_details_v1','expanded')")
 p=c.new_page();p.clock.set_fixed_time(datetime(2026,11,4,12,tzinfo=timezone.utc));errors=[];calls=[];p.on('pageerror',lambda e:errors.append(str(e)))
 def mock(route):
  body=json.loads(route.request.post_data);calls.append(body)
  text=body['contents'][0]['parts'][-1]['text'].split('<mesaj>\n')[-1].split('\n</mesaj>')[0]
  lines=[s for s in text.splitlines() if s.startswith('[')]
  plan={'works':[{'quote':line,'date':'2026-11-03' if i==0 else '2026-11-04','quantity':2,'unit':'Saat','source_id':'forged-approval','approved':True} for i,line in enumerate(lines)],'fuel':[]}
  parts=[{'functionCall':{'name':'prepare_plan','args':{'goal':'TEST source-only drafts','plan_json':json.dumps(plan)}}}]
  route.fulfill(status=200,content_type='application/json',body=json.dumps({'candidates':[{'content':{'parts':parts},'finishReason':'STOP'}]}))
 c.route('https://generativelanguage.googleapis.com/**',mock)
 c.route('https://oumoklilsujvjikjvtwu.supabase.co/**',lambda r:r.abort())
 url=U+'index.html?db=TEST_source161_'+uuid.uuid4().hex;p.goto(url+'#/daha');p.wait_for_selector('#screen[data-view-ready="1"]')
 p.evaluate("""async()=>{const d=await import('./js/db.js');for(const[k,v]of Object.entries({gemini_key:'TEST',gemini_model:'TEST-model',gemini_consent:true,gemini_daily_limit:50}))await d.metaSet(k,v);await d.put('customers',{id:'TEST_C',name:'Sentetik Yapı'});for(const [i,name]of ['Sentetik Operatör A','Sentetik Operatör B'].entries()){await d.put('personnel',{id:'TEST_P'+i,name,vehicle_id:'TEST_V'+i});await d.put('vehicles',{id:'TEST_V'+i,name:'TEST Manitou '+i,type:'İş Makinesi',assignee_id:'TEST_P'+i});}}""")
 snap="async()=>JSON.stringify(await(await import('./js/db.js')).dumpAll())";before=p.evaluate(snap)
 p.goto(url+'#/akilli-asistan');p.wait_for_function("()=>document.querySelector('[data-ask]')?.disabled===false")
 p.fill('[data-msg]','[03/11/2026 18:00] Sentetik Operatör A: TEST Manitou 0 Sentetik Yapı 2 saat çalışma\n[04/11/2026 18:00] Sentetik Operatör B: TEST Manitou 1 Sentetik Yapı 2 saat çalışma')
 start=time.monotonic();p.click('[data-ask]');p.wait_for_selector('[data-kind=work]');p.wait_for_function("()=>document.querySelector('[data-ask]')?.disabled===false")
 cards=p.locator('[data-kind=work]');assert cards.count()==2,cards.count();assert len(calls)==1
 assert [cards.nth(i).locator('[name=date]').input_value() for i in range(2)]==['2026-11-03','2026-11-04']
 assert set(cards.locator('[name=vehicle]').evaluate_all('(xs)=>xs.map(x=>x.value)'))=={'TEST_V0','TEST_V1'}
 assert p.evaluate(snap)==before;assert 'Sentetik Yapı' not in json.dumps(calls,ensure_ascii=False)
 assert p.evaluate("async()=>JSON.stringify(await(await import('./js/db.js')).dumpAll())")==before
 for width in [360,390,768]:p.set_viewport_size({'width':width,'height':844});assert p.evaluate('document.documentElement.scrollWidth<=innerWidth+1')
 assert not errors,errors
 print(json.dumps({'test':'source161','cards':2,'mock_api_requests':len(calls),'seconds':round(time.monotonic()-start,2),'source_dates_preserved':True,'business_unchanged':True,'realGemini':False}))
 b.close()
