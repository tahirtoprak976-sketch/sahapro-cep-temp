"""Synthetic two-read date conflict: unchecked, forced selection blocked, explicit correction saved. No real Gemini/data."""
import sys,json,uuid,io,time
from pathlib import Path
from PIL import Image
from playwright.sync_api import sync_playwright
U=sys.argv[1] if len(sys.argv)>1 else 'http://localhost:8864/'
root=Path(__file__).resolve().parents[2];cards=json.loads((root/'tests/assistant-gold/cards.json').read_text());out=Path('/tmp/assistant-integrity149');out.mkdir(exist_ok=True)
with sync_playwright() as pw:
 b=pw.chromium.launch(executable_path='/usr/bin/chromium',args=['--no-sandbox'])
 for scenario in ['date','new-conflict','approval']:
  c=b.new_context(viewport={'width':360,'height':800});c.add_init_script("localStorage.setItem('sp_role','boss')");p=c.new_page();p.set_default_timeout(45000);errors=[];p.on('pageerror',lambda e:errors.append(str(e)));app=U+'index.html?db=TEST_integrity149_'+uuid.uuid4().hex;p.goto(app+'#/daha');p.wait_for_selector('#screen[data-view-ready="1"]')
  p.evaluate("""async cards=>{const db=await import('./js/db.js');for(const[store,rows]of Object.entries(cards))for(const r of rows)await db.put(store,r);await db.put('personnel',{id:'TEST_P',name:'TEST Operatör',active:true});for(const[k,v]of Object.entries({gemini_key:'TEST_NOT_REAL_KEY',gemini_model:'gemini-test-a',gemini_consent:true,gemini_daily_limit:20}))await db.metaSet(k,v);}""",cards)
  message='07.09.2026 Alfa İnşaat JCB 3CX 2 saat çalıştı, saat fiyatı 2500 TL.' if scenario!='approval' else '29.11.2026 TEST Operatör 500 TL avans verdim'
  plans=[{'works':[{'date':('2026-09-07' if scenario=='new-conflict' else '2026-11-29'),'customer_id':'TEST_C','vehicle_id':'TEST_V','work_type':'Makine Çalışması','quantity':2,'unit':'Saat','unit_price':2500,'quote':message}]},{'slips':[{'photo':0,'text':'TEST-149 08.10.2026 NET 20000 kg','slip_no':'TEST-149','date':'2026-10-08','net_ton':20}]}] if scenario!='approval' else [{'personnel':[{'date':'2026-11-29','personnel_id':'TEST_P','event_type':'Avans','amount':500}]}]
  calls=[]
  def mock(r):
   calls.append(r.request.url);result=plans.pop(0) if plans else {};r.fulfill(status=200,content_type='application/json',body=json.dumps({'candidates':[{'content':{'parts':[{'text':json.dumps(result)}]},'finishReason':'STOP'}]}))
  p.route('https://generativelanguage.googleapis.com/**',mock);p.goto(app+'#/akilli-asistan');p.wait_for_selector('#screen[data-view-ready="1"]');buf=io.BytesIO();Image.new('RGB',(100,100),'white').save(buf,format='PNG');p.set_input_files('[data-photos]',{'name':'TEST-slip.png','mimeType':'image/png','buffer':buf.getvalue()});p.wait_for_selector('[data-thumbs] img');p.wait_for_function("async()=>((await(await import('./js/assistant-task-files.js')).loadPendingFiles(await import('./js/db.js'))).length===1)")
  snap="async()=>{const d=await(await import('./js/db.js')).readSnapshot({meta:true,drafts:true,attachments:true});delete d.captured_at;return JSON.stringify(d)}";business="async()=>JSON.stringify(await(await import('./js/db.js')).dumpAll())";before=p.evaluate(business);p.fill('[data-msg]',message);p.click('[data-ask]');p.wait_for_function("()=>!document.querySelector('[data-ask]').disabled",timeout=60000);card=p.locator('[data-kind='+('work' if scenario!='approval' else 'personnel')+'][data-i="0"]');card.wait_for();assert p.evaluate(business)==before
  assert not card.locator('[data-pick]').is_checked(),'ASSISTANT_REREAD_HOLD_LOST'
  if scenario!='approval':
   assert len(calls)==2;assert card.locator('[name=date]').input_value()!='2026-10-08','Receipt must not overwrite the earlier date while conflict remains';p.wait_for_function("async()=>((await(await import('./js/assistant-task-files.js')).loadPendingFiles(await import('./js/db.js'))).length===1)");# Wait for the existing 250 ms file and 500 ms message autosaves, then retain the full snapshot assertion.
   stable_since=time.monotonic();last=p.evaluate(snap);deadline=time.monotonic()+10
   while time.monotonic()-stable_since<0.65:
    assert time.monotonic()<deadline,'Draft autosave did not settle'
    p.wait_for_timeout(100);current=p.evaluate(snap)
    if current!=last:last=current;stable_since=time.monotonic()
   unchanged=p.evaluate(snap);card.locator('[data-pick]').check();p.click('[data-save]');p.wait_for_function("()=>[...document.querySelectorAll('.toast')].some(e=>e.textContent.includes('Tarih alanını veya tarih sorusunu'))");after=p.evaluate(snap);(out/(scenario+'-before.json')).write_text(unchanged);(out/(scenario+'-after.json')).write_text(after);assert after==unchanged,scenario+': '+str({k:[json.loads(unchanged)[k],json.loads(after)[k]] for k in json.loads(unchanged) if json.loads(unchanged)[k]!=json.loads(after)[k]})+' Forced checkbox must not bypass date confirmation or write any card';assert p.locator('.assistant-receipt').count()==0
   card.screenshot(path=str(out/'date-hold.png'));card.locator('[name=date]').fill('2026-09-06');card.locator('[name=date]').fill('2026-09-07');card.locator('[name=date]').press('Tab');p.click('[data-save]');p.wait_for_selector('.assistant-receipt');rows=p.evaluate("async()=>(await(await import('./js/db.js')).getAll('work_records')).filter(w=>w.customer_id==='TEST_C')");assert len(rows)==1 and rows[0]['date']=='2026-09-07' and rows[0]['quantity']==2;assert rows[0]['price_snapshot']['unit_price']==2500 and rows[0]['price_snapshot']['amount']==5000
  else:
   assert '1 kontrol bekliyor' in p.locator('[data-review-counts]').inner_text();assert 'Kontrol / onay 1'==p.locator('[data-review-filter=review]').inner_text();assert p.evaluate(business)==before
  for width in [320,360,390,768]:
   p.set_viewport_size({'width':width,'height':800});assert p.evaluate('document.documentElement.scrollWidth<=innerWidth')
  assert not errors,errors;c.close()
 print('assistant integrity149 PASS: two OCR responses cannot reselect/overwrite conflicting date; forced selection writes nothing; explicit user date saves correct known price once; advance unchecked and consistent onay counts; mobile/no errors');b.close()
