"""20-message TEST pilot; intercepted Gemini only, never Save, no real credentials."""
import json,subprocess,sys,uuid
from datetime import datetime,timezone
from playwright.sync_api import sync_playwright
from pathlib import Path
U=(sys.argv[1] if len(sys.argv)>1 else 'http://127.0.0.1:8895/').rstrip('/')+'/'
root=Path(__file__).resolve().parents[2]
f=json.loads(subprocess.check_output(['node','--input-type=module','-e',"import{source,fixture,fixtureSettings,message}from'./tests/assistant-gold/real-messages/fixture.mjs';console.log(JSON.stringify({d:fixture(),rules:fixtureSettings().assistant_rules,text:message(source.cases.find(c=>c.id==='r00_tumu'))}));"],cwd=root,text=True))
with sync_playwright() as w:
 b=w.chromium.launch(executable_path='/usr/bin/chromium',args=['--no-sandbox'])
 for scenario in ['correct','wrong_date_and_forged','empty','reused','api_error','cancel']:
  c=b.new_context(viewport={'width':390,'height':844});c.add_init_script("localStorage.setItem('sp_role','boss');localStorage.setItem('sp_assistant_details_v1','expanded')")
  p=c.new_page();p.clock.set_fixed_time(datetime(2026,11,4,12,tzinfo=timezone.utc));calls=[];wire=[];pending=[];errors=[];p.on('pageerror',lambda e:errors.append(str(e)))
  def mock(route):
   body=json.loads(route.request.post_data);calls.append(body);wire.append(len(route.request.post_data.encode()))
   if scenario=='cancel':pending.append(route);return
   if scenario=='api_error':route.fulfill(status=403,content_type='application/json',body=json.dumps({'error':{'message':'TEST denied'}}));return
   text=body['contents'][0]['parts'][0]['text'];entries=json.loads(text[text.index('[{'):]);plan={'works':[],'fuel':[]}
   if scenario!='empty':
    for e in entries:
     if not e['kind']:continue
     row={k:e.get(k) for k in ['source_id','source_range','quote','reporter','date','work_type']};plan['works' if e['kind']=='work' else 'fuel'].append(row)
    if scenario=='wrong_date_and_forged':plan['works'][0]['date']='2020-01-01';plan['works'][1]['source_id']='forged'
    if scenario=='reused':plan['works'].append(dict(plan['works'][0]))
   route.fulfill(status=200,content_type='application/json',body=json.dumps({'candidates':[{'content':{'parts':[{'text':json.dumps(plan)}]},'finishReason':'STOP'}]}))
  c.route('https://generativelanguage.googleapis.com/**',mock);c.route('https://oumoklilsujvjikjvtwu.supabase.co/**',lambda r:r.abort())
  url=U+'index.html?db=TEST_hybrid162_'+uuid.uuid4().hex;p.goto(url+'#/daha');p.wait_for_selector('#screen[data-view-ready="1"]')
  p.evaluate('''async f=>{const db=await import('./js/db.js');for(const[k,rows]of Object.entries(f.d))for(const row of rows)await db.put(k,row);for(const[k,v]of Object.entries({assistant_rules:f.rules,gemini_key:'TEST',gemini_model:'TEST-model',gemini_consent:true,gemini_daily_limit:20}))await db.metaSet(k,v);}''',f)
  snap="async()=>JSON.stringify(await(await import('./js/db.js')).dumpAll())";before=p.evaluate(snap)
  p.goto(url+'#/akilli-asistan');p.wait_for_function("()=>document.querySelector('[data-ask]')?.disabled===false");p.fill('[data-msg]',f['text']);p.click('[data-ask]')
  if scenario=='cancel':
   p.wait_for_timeout(400);p.click('[data-stop-reading]');p.wait_for_function("()=>document.querySelector('[data-ask]')?.disabled===false");assert p.locator('[data-kind]').count()==0
   for route in pending:
    try:route.abort()
    except Exception:pass
   assert p.locator('[data-msg]').input_value()==f['text']
  else:
   p.wait_for_selector('[data-hybrid-coverage]');p.wait_for_function("()=>document.querySelector('[data-ask]')?.disabled===false")
   assert p.locator('[data-kind=work]').count()==33;assert p.locator('[data-kind=fuel]').count()==5
   assert p.locator('[data-coverage-state]').count()==34
   assert p.locator('[data-coverage-state=unresolved]').count()==0
   assert p.locator('[data-coverage-state=context]').count()==3
   cards=p.locator('[data-kind=work]')
   assert cards.nth(9).locator('[data-row-issues]').text_content().count('İş tarihini doğrulayın.')==1
   for i in [16,30]:
    assert 'Sözleşmeye dahil yükleme. Süre belirtilmedi, miktar boş.' in cards.nth(i).locator('[data-row-issues]').text_content()
    assert cards.nth(i).locator('[name=quantity]').input_value()==''
   if scenario=='wrong_date_and_forged':
    assert not p.locator('[data-kind=work] [data-pick]').nth(2).is_checked()
    diagnostics=p.locator('[data-hybrid-proposal-diagnostics]').text_content()
    assert 'Yerel kanıtla çelişen alanlar: tarih' in diagnostics and 'kaynak kimliği eşleşmedi' in diagnostics
   task=p.evaluate("async()=>await(await import('./js/db.js')).metaGet('assistant_active_task')")
   assert 'source_id' not in json.dumps(task) and 'source_range' not in json.dumps(task)
  assert len(calls)==1,(scenario,len(calls));assert p.evaluate(snap)==before;assert not errors,errors
  assert 'Lena' not in json.dumps(calls,ensure_ascii=False)
  print(json.dumps({'scenario':scenario,'messages':20,'coverageComplete':True,'businessWrites':0,'mockRequests':len(calls),'wireBytes':wire,'agentRounds':0,'realGemini':False}),flush=True);c.close()
 b.close()
